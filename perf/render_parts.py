"""Dev only: renders STL parts side by side (from the STEP library trial), each face coloured by its
distance to a reference surface (grey where no reference), as PNG.
python3 perf/render_parts.py <out png> <title> <view elev,azim> <stl>[:<reference stl>]=<label> ...
perf/cad_check.js writes each part's CAD and mesh STL to render."""
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import trimesh
from mpl_toolkits.mplot3d.art3d import Poly3DCollection

out_png, title, view = sys.argv[1], sys.argv[2], [float(v) for v in sys.argv[3].split(",")]
items = []
for arg in sys.argv[4:]:
    spec, label = arg.split("=", 1)
    path, reference = (spec.split(":", 1) + [None])[:2]
    items.append((path, reference, label))

LIMIT_MM = 0.1
cmap = plt.get_cmap("plasma")
fig = plt.figure(figsize=(4.2 * len(items), 4.8), dpi=110)
light = np.array([0.4, -0.5, 0.75]); light /= np.linalg.norm(light)
for index, (path, reference, label) in enumerate(items):
    mesh = trimesh.load_mesh(path)
    mesh.merge_vertices(digits_vertex=4)
    shade = 0.35 + 0.65 * np.clip(mesh.face_normals @ light, 0, 1)
    if reference:
        ref = trimesh.load_mesh(reference)
        # (in batches: trimesh refuses one query with too many candidate faces)
        centers = mesh.triangles_center
        distance = np.concatenate([trimesh.proximity.closest_point(ref, centers[i:i + 2000])[1] for i in range(0, len(centers), 2000)])
        colours = cmap(np.clip(distance / LIMIT_MM, 0, 1))[:, :3]
        worst = distance.max()
    else:
        colours = np.tile([0.72, 0.74, 0.78], (len(mesh.faces), 1))
        worst = None
    colours = colours * shade[:, None]
    ax = fig.add_subplot(1, len(items), index + 1, projection="3d")
    ax.add_collection3d(Poly3DCollection(mesh.triangles, facecolors=colours, edgecolors="none"))
    low, high = mesh.bounds
    centre, half = (low + high) / 2, (high - low).max() / 2
    for setter, c in zip((ax.set_xlim, ax.set_ylim, ax.set_zlim), centre):
        setter(c - half, c + half)
    ax.set_box_aspect((1, 1, 1))
    ax.view_init(elev=view[0], azim=view[1])
    ax.set_axis_off()
    ax.set_title(label + ("" if worst is None else f"\nfarthest {worst:.3f} mm"), fontsize=11)
if any(r for _, r, _ in items):
    bar = fig.add_axes([0.3, 0.06, 0.4, 0.025])
    plt.colorbar(plt.cm.ScalarMappable(cmap=cmap, norm=plt.Normalize(0, LIMIT_MM)), cax=bar, orientation="horizontal", label="distance to reference, mm (0.1 mm and over: yellow)")
fig.suptitle(title, fontsize=13)
fig.savefig(out_png, bbox_inches="tight")
print("wrote", out_png)
