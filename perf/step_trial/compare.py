"""Dev only (STEP library trial): each library's STEP (read back and meshed by occt-import-js)
against today's manifold-3d mesh of the same part.

Scores, per pair:
  volume difference, % of the reference
  boolean IoU: |A and B| / |A or B| (exact, on the meshes, with manifold3d)
  voxel IoU at 1, 0.5 and 0.25 mm cells (an octree's levels: a cell is filled when its centre
  is inside), the check the TODO in docs/README.md names
  surface distance: points spread over each surface, the distance to the other surface,
  95th percentile and largest, both ways, mm

python3 compare.py <out dir>  -> compare.json
"""
import json
import sys
from pathlib import Path

import manifold3d
import numpy as np
import trimesh

OUT = Path(sys.argv[1])
LIBRARIES = ["occtwasm", "replicad", "bitbybit"]
# (job, reference STL)
PAIRS = [
    ("socket_tiein", "sleeveTieIn_socket_manifold.stl"),
    ("socket_cords", "cords_socket_manifold.stl"),
    ("sleeve_tiein", "sleeveTieIn_sleeve_manifold.stl"),
    ("sleeve_tiein_smooth", "sleeveTieIn_sleeve_manifold.stl"),
    ("sleevebody_rest", "sleeveTieIn_sleevebody-rest_manifold.stl"),
    ("sleevebody_flex40", "sleeveTieIn_sleevebody-flex40_manifold.stl"),
    ("sleevebody_mixed", "sleeveTieIn_sleevebody-mixed_manifold.stl"),
    ("sleevebody_smooth_rest", "sleeveTieIn_sleevebody-rest_manifold.stl"),
    ("sleevebody_smooth_flex40", "sleeveTieIn_sleevebody-flex40_manifold.stl"),
    ("sleevebody_smooth_mixed", "sleeveTieIn_sleevebody-mixed_manifold.stl"),
]


def load(path):
    mesh = trimesh.load_mesh(path, process=True)
    mesh.merge_vertices(digits_vertex=5)
    return mesh


def to_manifold(mesh):
    return manifold3d.Manifold(manifold3d.Mesh(vert_properties=np.asarray(mesh.vertices, dtype=np.float32), tri_verts=np.asarray(mesh.faces, dtype=np.uint32)))


def voxel_iou(a, b, cell):
    low = np.minimum(a.bounds[0], b.bounds[0]) - cell
    high = np.maximum(a.bounds[1], b.bounds[1]) + cell
    axes = [np.arange(low[k] + cell / 2, high[k], cell) for k in range(3)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1).reshape(-1, 3)
    inside_a = winding_inside(a, grid)
    inside_b = winding_inside(b, grid)
    union = np.count_nonzero(inside_a | inside_b)
    return float(np.count_nonzero(inside_a & inside_b) / union) if union else 1.0


def winding_inside(mesh, points):
    """inside test by ray parity along +z, column by column (points share x, y in columns)"""
    keys, inverse = np.unique(np.round(points[:, :2], 6), axis=0, return_inverse=True)
    origins = np.column_stack([keys, np.full(len(keys), mesh.bounds[0][2] - 1.0)])
    directions = np.tile([0.0, 0.0, 1.0], (len(keys), 1))
    locations, ray_index, _ = mesh.ray.intersects_location(origins, directions, multiple_hits=True)
    hits = [[] for _ in range(len(keys))]
    for z, r in zip(locations[:, 2], ray_index):
        hits[r].append(z)
    hits = [np.unique(np.round(np.sort(h), 7)) for h in hits]
    inside = np.zeros(len(points), dtype=bool)
    for i, (z, col) in enumerate(zip(points[:, 2], inverse.ravel())):
        h = hits[col]
        inside[i] = (np.searchsorted(h, z) % 2) == 1
    return inside


def surface_distance(a, b, count=15000):
    """distance from points spread over each surface to the other surface itself (closest point
    on its triangles), both ways: 95th percentile and largest, mm"""
    pa, _ = trimesh.sample.sample_surface_even(a, count, seed=1)
    pb, _ = trimesh.sample.sample_surface_even(b, count, seed=2)
    d_ab = trimesh.proximity.closest_point(b, pa)[1]
    d_ba = trimesh.proximity.closest_point(a, pb)[1]
    both = np.concatenate([d_ab, d_ba])
    return float(np.percentile(both, 95)), float(both.max())


results = {}
for job, reference_name in PAIRS:
    reference_path = OUT / reference_name
    reference = load(reference_path)
    reference_solid = to_manifold(reference)
    for library in LIBRARIES:
        path = OUT / f"{job}_{library}.fromstep.stl"
        if not path.exists():
            continue
        mesh = load(path)
        entry = {"watertight": bool(mesh.is_watertight)}
        try:
            solid = to_manifold(mesh)
            inter = manifold3d.Manifold.batch_boolean([solid, reference_solid], manifold3d.OpType.Intersect).volume()
            uni = manifold3d.Manifold.batch_boolean([solid, reference_solid], manifold3d.OpType.Add).volume()
            entry["booleanIoU"] = inter / uni if uni else None
            entry["volume_mm3"] = solid.volume()
        except Exception as error:  # a mesh manifold3d won't take
            entry["booleanIoU"] = None
            entry["volume_mm3"] = float(abs(mesh.volume))
            entry["booleanError"] = str(error)
        entry["reference_volume_mm3"] = reference_solid.volume()
        entry["volume_diff_percent"] = 100 * (entry["volume_mm3"] - entry["reference_volume_mm3"]) / entry["reference_volume_mm3"]
        for cell in (1.0, 0.5, 0.25):
            entry[f"voxelIoU_{cell}mm"] = voxel_iou(mesh, reference, cell)
        entry["distance95_mm"], entry["distanceMax_mm"] = surface_distance(mesh, reference)
        results[f"{job}_{library}"] = entry
        print(job, library, json.dumps({k: (round(v, 4) if isinstance(v, float) else v) for k, v in entry.items()}), flush=True)
(OUT / "compare.json").write_text(json.dumps(results, indent=1))
