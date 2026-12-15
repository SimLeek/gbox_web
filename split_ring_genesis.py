"""
split_ring_genesis.py - the hold and flip tests of split_ring_physics.py, in
the Genesis physics engine, with see-through parts.

Same parts (split_ring_parts.py), same groups (pressed or screwed parts move
as one rigid body), same pass limits: a part fails if its center moves over
1.5 mm along the axis or 1.0 mm off its place, or it tilts over 5 deg.

Units: Genesis works in meters, so every size from split_ring_parts.py (mm)
is scaled by 0.001 and the viewer camera is set in meters around the
gearbox. Results are printed back in mm.

Ring 1 is fixed to the world. Instead of turning ring 1, gravity is turned
the opposite way through the same schedule (in ring 1's frame that is the
same thing, minus the small spin forces of a 4 s turn, under 2% of g).
Sun 1 (the driving gear) sits on a hinge in ring 1: on a motor shaft.

ASCII only. Needs Python 3.10+, numpy, manifold3d, torch and genesis-world:
  pip install numpy manifold3d torch genesis-world

Examples:
  python split_ring_genesis.py --test flip --mu 0 --view      # watch it
  python split_ring_genesis.py --test hold --mu 0.05
  python split_ring_genesis.py --test flip --mu 0 --old       # old layout: falls apart
  python split_ring_genesis.py --s1 25 --p1 37 --s2 20 --p2 34 --n 4 --x-s1 0.6 --x-p1 0.7 --x-p2 0.7 --test flip --mu 0
"""

import argparse
import math
import os
import tempfile
import time

import numpy as np

import split_ring_parts as SP
from split_ring_physics import COLOR, color_of, schedule, flip_schedule, quat_axis

M = 1e-3            # meters per mm
G = 9.81            # m / s^2


def gs_mod():
    try:
        import genesis as gs
    except ImportError:
        raise SystemExit("needs genesis: pip install torch genesis-world")
    return gs


def gpu_ok():
    """True if this torch build has kernels for the first CUDA GPU. Older
    cards (a GTX 1080 is sm_61) are dropped from recent CUDA builds of torch;
    the sim then falls back to the CPU instead of failing."""
    try:
        import torch
    except ImportError:
        return False
    if not torch.cuda.is_available():
        print("  --gpu: no CUDA GPU that torch can use, running on the CPU")
        return False
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        maj, mnr = torch.cuda.get_device_capability(0)
        arch = torch.cuda.get_arch_list()
    if "sm_%d%d" % (maj, mnr) not in arch:
        print("  --gpu: this torch build has no kernels for %s (sm_%d%d; it has %s),"
              % (torch.cuda.get_device_name(0), maj, mnr, " ".join(arch)))
        print("         running on the CPU. Install a torch build that lists sm_%d%d to use the GPU." % (maj, mnr))
        return False
    return True


def qrot(q, v):
    """Rotate v by quaternion q = (x, y, z, w)."""
    x, y, z, w = q
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    return R.dot(v)


def wxyz_to_R(q):
    w, x, y, z = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def write_hull_obj(path, pts):
    """One convex piece in meters, written as its real hull (outward faces),
    so Genesis collides with the hull and not with a made-up surface."""
    from scipy.spatial import ConvexHull
    pts = np.asarray(pts, dtype=float)
    h = ConvexHull(pts)
    c = pts[h.vertices].mean(0)
    with open(path, "w") as f:
        for x, y, z in pts:
            f.write("v %.7f %.7f %.7f\n" % (x, y, z))
        for (i, j, k), eq in zip(h.simplices, h.equations):
            n = np.cross(pts[j] - pts[i], pts[k] - pts[i])
            if n.dot(eq[:3]) < 0:
                j, k = k, j
            f.write("f %d %d %d\n" % (i + 1, j + 1, k + 1))


def write_tri_obj(path, meshes):
    with open(path, "w") as f:
        vi = 1
        for v, t in meshes:
            for x, y, z in v:
                f.write("v %.7f %.7f %.7f\n" % (x, y, z))
            for a, b, c in t:
                f.write("f %d %d %d\n" % (a + vi, b + vi, c + vi))
            vi += len(v)


class Model:
    """Groups, mass properties and MJCF files for one build."""

    def __init__(self, a, parts, joints, info):
        self.a, self.parts, self.info = a, parts, info
        self.tmp = tempfile.mkdtemp(prefix="srg_")
        self.mp = {n: SP.mass_props(p.solid, SP.DENSITY[p.material]) for n, p in parts.items()}
        parent = dict(joints)

        def root(n):
            while n in parent:
                n = parent[n]
            return n
        self.root = {n: root(n) for n in parts}
        self.members = {}
        for n in parts:
            self.members.setdefault(self.root[n], []).append(n)
        self.gp = {r: self.group_props(ms) for r, ms in self.members.items()}

    def group_props(self, ms):
        m = sum(self.mp[n][0] for n in ms)
        c = sum(self.mp[n][0] * self.mp[n][1] for n in ms) / m
        I = np.zeros((3, 3))
        for n in ms:
            mi, ci, Ii, _ = self.mp[n]
            d = ci - c
            I += Ii + mi * (d.dot(d) * np.eye(3) - np.outer(d, d))
        return m, c, I

    def body_xml(self, r, joint, indent):
        """<body> for group r, frame at its center of mass (meters)."""
        a = self.a
        m, c, I = self.gp[r]
        cm = c * M
        Im = np.diag(I) * 1e-6                      # kg mm^2 -> kg m^2
        sp = " " * indent
        out = ['%s<body name="%s" pos="%.7f %.7f %.7f">' % (sp, r, cm[0], cm[1], cm[2])]
        if joint == "free":
            out.append('%s  <freejoint name="%s_free"/>' % (sp, r))
        elif joint == "hinge":
            out.append('%s  <joint name="%s_hinge" type="hinge" axis="0 0 1" damping="0"/>' % (sp, r))
        out.append('%s  <inertial pos="0 0 0" mass="%.7g" diaginertia="%.7g %.7g %.7g"/>'
                   % (sp, m, Im[0], Im[1], Im[2]))
        rgba = color_of(r, a.opacity)
        k = 0
        for n in self.members[r]:
            for h in self.parts[n].hulls:
                mesh = "%s_h%d" % (r, k)
                write_hull_obj(os.path.join(self.tmp, mesh + ".obj"), (np.asarray(h) - c) * M)
                self.assets.append('    <mesh name="%s" file="%s.obj"/>' % (mesh, mesh))
                out.append('%s  <geom type="mesh" mesh="%s" friction="%g 0 0" rgba="%.2f %.2f %.2f 0" '
                           'group="3"/>' % (sp, mesh, a.mu, rgba[0], rgba[1], rgba[2]))
                k += 1
            for cy in self.parts[n].cyls:
                p = (np.array(cy["c"]) - c) * M
                out.append('%s  <geom type="cylinder" size="%.7f %.7f" pos="%.7f %.7f %.7f" friction="%g 0 0" '
                           'rgba="%.2f %.2f %.2f 0" group="3"/>'
                           % (sp, cy["r"] * M, cy["h"] * M / 2, p[0], p[1], p[2], a.mu, rgba[0], rgba[1], rgba[2]))
        # drawing only: the printable solids
        meshes = []
        for n in self.members[r]:
            v, f = SP.mesh_of(self.parts[n].solid)
            meshes.append(((v - c) * M, f))
        vis = "%s_vis" % r
        write_tri_obj(os.path.join(self.tmp, vis + ".obj"), meshes)
        self.assets.append('    <mesh name="%s" file="%s.obj"/>' % (vis, vis))
        out.append('%s  <geom type="mesh" mesh="%s" contype="0" conaffinity="0" rgba="%.2f %.2f %.2f %.2f"/>'
                   % (sp, vis, rgba[0], rgba[1], rgba[2], rgba[3]))
        return out

    def write(self, roots, name, joint):
        """MJCF with one or two bodies; returns its path."""
        self.assets = []
        lines = []
        if roots[0] == "ring1" and len(roots) == 2:
            body = self.body_xml("ring1", None, 4)
            sun = self.body_xml("sun1", "hinge", 6)
            # sun 1 is placed relative to ring 1's frame
            dc = (self.gp["sun1"][1] - self.gp["ring1"][1]) * M
            sun[0] = sun[0].split(" pos=")[0] + ' pos="%.7f %.7f %.7f">' % tuple(dc)
            lines = body + sun + ["      </body>", "    </body>"]
        else:
            lines = self.body_xml(roots[0], joint, 4) + ["    </body>"]
        xml = ['<mujoco model="%s">' % name,
               '  <compiler angle="radian" meshdir="%s"/>' % self.tmp,
               '  <asset>'] + self.assets + ['  </asset>', '  <worldbody>'] + lines + \
              ['  </worldbody>', '</mujoco>']
        path = os.path.join(self.tmp, name + ".xml")
        with open(path, "w") as f:
            f.write("\n".join(xml) + "\n")
        return path


def run(a, parts, joints, info, sched, label):
    gs = gs_mod()
    if not getattr(gs, "_srg_init", False):
        use_gpu = a.gpu and gpu_ok()
        gs.init(backend=gs.gpu if use_gpu else gs.cpu, logging_level="warning")
        print("  backend: %s" % ("GPU" if use_gpu else "CPU"))
        gs._srg_init = True
    mdl = Model(a, parts, joints, info)
    od = 2.0 * (info["R_out"] + SP.SLV_T) * M
    pivot = np.array([0.0, 0.0, 0.5 * (info["z"][0] + info["z"][5])]) * M
    scene = gs.Scene(
        sim_options=gs.options.SimOptions(dt=a.dt, gravity=(0.0, 0.0, -G)),
        rigid_options=gs.options.RigidOptions(dt=a.dt, enable_self_collision=False,
                                              max_collision_pairs=a.pairs, iterations=a.iters,
                                              constraint_timeconst=a.timeconst),
        viewer_options=gs.options.ViewerOptions(camera_pos=tuple(pivot + np.array([1.2, -1.0, 0.8]) * od),
                                                camera_lookat=tuple(pivot), camera_fov=35),
        show_viewer=a.view,
    )
    ent = {}
    surf = {}
    for r in mdl.members:
        rgb = color_of(r, a.opacity)
        surf[r] = gs.surfaces.Smooth(color=tuple(rgb[:3]), opacity=a.opacity, roughness=0.2)
    path = mdl.write(["ring1", "sun1"], "ring1", None)
    ent["ring1"] = scene.add_entity(gs.morphs.MJCF(file=path, convexify=True), surface=surf["ring1"])
    for r in mdl.members:
        if r in ("ring1", "sun1"):
            continue
        path = mdl.write([r], r, "free")
        ent[r] = scene.add_entity(gs.morphs.MJCF(file=path, convexify=True), surface=surf[r])
    t_build = time.time()
    print("  building the scene (%s, about 30 s to a few minutes; the window opens at the end)"
          % ("with a window" if a.view else "no window"), flush=True)
    scene.build()
    print("  built in %.0f s" % (time.time() - t_build), flush=True)

    def link_of(r):
        e = ent["ring1"] if r in ("ring1", "sun1") else ent[r]
        return e.get_link(r)

    links = {r: link_of(r) for r in mdl.members}

    def where():
        """Each part's center (mm, ring 1's frame = world) and tilt (deg)."""
        out = {}
        for n in parts:
            r = mdl.root[n]
            L = links[r]
            x = L.get_pos().cpu().numpy().reshape(-1)[:3]
            q = L.get_quat().cpu().numpy().reshape(-1)[:4]
            R = wxyz_to_R(q)
            d = (mdl.mp[n][1] - mdl.gp[r][1]) * M
            xa = (x + R.dot(d)) / M
            out[n] = (xa, math.degrees(math.acos(max(-1.0, min(1.0, R[2, 2])))))
        return out

    nom = where()
    cd = info["cd"]
    worst = {n: [0.0, 0.0, 0.0] for n in parts}
    when = {n: "" for n in parts}
    first = {n: "" for n in parts}
    t0 = time.time()
    steps = 0
    down = np.array([0.0, 0.0, -G])
    for name, dur, f in sched:
        n_steps = int(round(dur / a.dt))
        for i in range(n_steps):
            qx, qy, qz, qw = f((i + 1) / float(n_steps))
            g = qrot([-qx, -qy, -qz, qw], down)        # world gravity seen from ring 1
            scene.sim.set_gravity(tuple(float(v) for v in g))
            scene.step()
            steps += 1
            if i % 20 == 0 or i == n_steps - 1:
                for n, (xa, tilt) in where().items():
                    x0 = nom[n][0]
                    dz = abs(xa[2] - x0[2])
                    if n.startswith("planet") or n.startswith("lining"):
                        dr = abs(math.hypot(xa[0], xa[1]) - cd)
                    elif n.startswith("sleeve"):
                        dr = math.hypot(xa[0] - x0[0], xa[1] - x0[1])
                    else:
                        dr = math.hypot(xa[0], xa[1])
                    tl = tilt if not n.startswith("sleeve") else 0.0
                    ww = worst[n]
                    if dz > ww[0] or dr > ww[1] or tl > ww[2]:
                        when[n] = name
                    ww[0], ww[1], ww[2] = max(ww[0], dz), max(ww[1], dr), max(ww[2], tl)
                    if not first[n] and (dz > 1.5 or dr > 1.0 or tl > 5.0):
                        first[n] = name
        print("  %-16s done (%.1f s sim, %.0f s wall)" % (name, steps * a.dt, time.time() - t0), flush=True)
    ok = True
    print("\nworst over the run (from where each part started):")
    print("  %-10s %8s %8s %8s  %-16s %-16s" % ("part", "dz mm", "dr mm", "tilt deg", "worst during", "first loose"))
    for n in parts:
        dz, dr, tl = worst[n]
        bad = dz > 1.5 or dr > 1.0 or tl > 5.0
        ok = ok and not bad
        print("  %-10s %8.3f %8.3f %8.2f  %-16s %-16s %s"
              % (n, dz, dr, tl, when[n], first[n] or "-", "FAIL" if bad else "ok"))
    print("\n%s test (Genesis): %s" % (label, "PASS" if ok else "FAIL"), flush=True)
    if a.view:
        try:
            input("  window stays open: press Enter to close it ")
        except EOFError:
            pass
    return ok


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    SP.add_args(ap)
    ap.add_argument("--test", choices=["hold", "flip", "both"], default="flip")
    ap.add_argument("--mu", type=float, default=0.05, help="friction at every contact")
    ap.add_argument("--turn", type=float, default=4.0, help="seconds per 360 deg turn of ring 1")
    ap.add_argument("--dwell", type=float, default=2.0, help="flip test: seconds upside down")
    ap.add_argument("--dt", type=float, default=1e-3, help="time step, s")
    ap.add_argument("--iters", type=int, default=50, help="solver iterations per step")
    ap.add_argument("--timeconst", type=float, default=None,
                    help="contact stiffness time, s (default: the stiffest, 2 x dt; mm gaps need stiff contacts)")
    ap.add_argument("--pairs", type=int, default=20000, help="max collision pairs")
    ap.add_argument("--view", action="store_true", help="show the Genesis viewer")
    ap.add_argument("--opacity", type=float, default=0.4, help="part opacity, 0..1")
    ap.add_argument("--gpu", action="store_true",
                    help="run on the GPU (default CPU); falls back to the CPU if torch has no kernels for it")
    a = ap.parse_args()
    parts, joints, _, info = SP.build(a)
    print("S1=%d P1=%d S2=%d P2=%d N=%d  m1 %.3f mm  OD %.1f mm  ratio 1/%.2f  mu %.3f  (Genesis, meters)"
          % (info["S1"], info["P1"], info["S2"], info["P2"], info["N"], info["m1"],
             2 * (info["R_out"] + SP.SLV_T), 1.0 / info["ratio"], a.mu))
    ok = True
    if a.test in ("hold", "both"):
        print("\nhold test: gravity turns 360 deg in %.1f s per move" % a.turn)
        ok = run(a, parts, joints, info, schedule(a.turn), "hold") and ok
    if a.test in ("flip", "both"):
        print("\nflip test: upside down in %.1f s, then %.1f s there" % (a.turn * 0.75, a.dwell))
        ok = run(a, parts, joints, info, flip_schedule(a), "flip") and ok
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()
