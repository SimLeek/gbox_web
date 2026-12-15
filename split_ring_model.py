"""
split_ring_model.py - build a 3D model of a split ring compound planetary
gearbox so the ratio and assembly math can be checked by eye.

ASCII only. Needs numpy. matplotlib is optional (only for --png).
Writes STL files that FreeCAD (File > Import, or the Mesh workbench),
PrusaSlicer, Blender or any STL viewer can open.

Layout (z up):
  stage 1: sun 1 (input), ring 1 (fixed), planet gear P1      z = 0 .. h1
  joint:   one axle per planet joining P1 to P2               z = h1 .. h1+gap
  stage 2: ring 2 (output), planet gear P2, optional sun 2    z = h1+gap .. +h2

Each planet gets its own rotation offset between its P1 and P2 gears (as on
gearboxes whose top and bottom planet gears are joined by a thick axle), so
stage 2 always meshes; the script prints each offset.

Both stages share the planet center distance, so module 2 is set by
  m2 = m1 * (S1 + P1) / (S2 + P2).

Profile shift (--xs1 --xp1 --xp2, in modules, as the web page's Best shift shows):
every mesh must run at the same working center distance, so the other shifts follow
  ring 1: x_r1 = x_s1 + 2 x_p1   sun 2: x_s2 = w (S2 + P2) - x_p2   ring 2: x_r2 = x_s2 + 2 x_p2
with w = (x_s1 + x_p1) / (S1 + P1), working angle inv aw = inv a + 2 tan a w, and the
center distance a cos a / cos aw. Sun and planet tips are cut back to keep 0.25 m root
clearance. A ring shift moves the ring teeth outward (ISO 21771 with its sign flipped).

Checks printed on every run:
  * ratio from the gear speed equations (sun in, ring 1 fixed, ring 2 out)
  * the same ratio measured from the posed model (--angle)
  * every mesh's tooth phase error in teeth (0 means teeth fall in spaces)
  * planet tip clearance for each stage

Example (the selector's 3 planet pick):
  python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --png
  python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --angle 90
"""

import argparse
import math
import os
import struct

import numpy as np


# ---------------------------------------------------------------- profiles

def inv(a):
    return math.tan(a) - a


def half_angle(r, rb, rp, alpha, s):
    """Half of the angular width, at radius r, of a tooth (external gear) or
    a space (internal gear) whose width at the pitch circle rp is s."""
    r = max(r, rb)
    ar = math.acos(min(1.0, rb / r))
    return s / (2.0 * rp) + inv(alpha) - inv(ar)


def inv_inv(v):
    """Angle whose involute is v (Newton)."""
    a = max(0.3, (3.0 * v) ** (1.0 / 3.0))
    for _ in range(40):
        t = math.tan(a)
        f = t - a - v
        a -= f / (t * t)
        if abs(f) < 1e-15:
            break
    return a


def shift_set(S1, P1, S2, P2, xs1, xp1, xp2, alpha, sun2):
    """Shifts of every gear, working angle, center distance factor and tip heights
    (same as shiftSet in split_ring/split_ring_calc.js)."""
    w = (xs1 + xp1) / float(S1 + P1)
    aw = inv_inv(inv(alpha) + 2.0 * math.tan(alpha) * w)
    cdr = math.cos(alpha) / math.cos(aw)
    x = {"s1": xs1, "p1": xp1, "r1": xs1 + 2.0 * xp1, "p2": xp2, "s2": w * (S2 + P2) - xp2}
    x["r2"] = x["s2"] + 2.0 * xp2
    k1 = max(0.0, (xs1 + xp1) - (S1 + P1) / 2.0 * (cdr - 1.0))
    k2 = max(0.0, (x["s2"] + xp2) - (S2 + P2) / 2.0 * (cdr - 1.0)) if sun2 else 0.0
    ha = {"s1": 1 - k1, "p1": 1 - k1, "s2": 1 - k2, "p2": 1 - k2, "r1": 1.0, "r2": 1.0}
    return x, aw, cdr, ha


def gear_outline(z, m, alpha, backlash, internal, x=0.0, ha=1.0, n_inv=12, n_arc=4):
    """Closed outline as (angle, radius) pairs, angle increasing CCW.
    Tooth i (external) or space i (internal) is centered at 2*pi*i/z.
    External: outline of the gear itself.
    Internal: inner boundary of the ring (material lies outside it).
    x: profile shift in modules; ha: tip height in modules."""
    rp = m * z / 2.0
    rb = rp * math.cos(alpha)
    sh = 2.0 * x * m * math.tan(alpha)
    if internal:
        r_lo, r_hi = rp - (ha - x) * m, rp + (1.25 + x) * m   # ring tip .. ring root
        s = math.pi * m / 2.0 + sh + backlash / 2.0            # space width at pitch
    else:
        r_lo, r_hi = rp - (1.25 - x) * m, rp + (ha + x) * m   # root .. tip
        s = math.pi * m / 2.0 + sh - backlash / 2.0            # tooth width at pitch
    radii = np.linspace(r_lo, r_hi, n_inv)
    pts = []
    step = 2.0 * math.pi / z
    for i in range(z):
        c = i * step
        # rising flank (left side of tooth or space)
        for r in radii:
            pts.append((c - max(half_angle(r, rb, rp, alpha, s), 0.0), r))
        # arc across the top: tooth tip (external) or ring root (internal)
        b = max(half_angle(r_hi, rb, rp, alpha, s), 0.0)
        for t in np.linspace(-b, b, n_arc)[1:-1]:
            pts.append((c + t, r_hi))
        # falling flank
        for r in radii[::-1]:
            pts.append((c + max(half_angle(r, rb, rp, alpha, s), 0.0), r))
        # arc across the bottom to the next tooth or space
        b0 = max(half_angle(r_lo, rb, rp, alpha, s), 0.0)
        for t in np.linspace(c + b0, c + step - b0, n_arc + 2)[1:-1]:
            pts.append((t, r_lo))
    return pts


# ---------------------------------------------------------------- meshing

class Mesh:
    def __init__(self):
        self.tris = []

    def add(self, other):
        self.tris.extend(other.tris)

    def tri(self, a, b, c):
        self.tris.append((a, b, c))

    def quad(self, a, b, c, d):
        self.tri(a, b, c)
        self.tri(a, c, d)

    def write_stl(self, path, name):
        with open(path, "wb") as f:
            f.write(name.encode("ascii")[:80].ljust(80, b" "))
            f.write(struct.pack("<I", len(self.tris)))
            for a, b, c in self.tris:
                a, b, c = np.array(a), np.array(b), np.array(c)
                n = np.cross(b - a, c - a)
                ln = np.linalg.norm(n)
                n = n / ln if ln > 0 else n
                f.write(struct.pack("<12fH", *n, *a, *b, *c, 0))


def to_xy(outline, rot, cx, cy):
    return [(cx + r * math.cos(t + rot), cy + r * math.sin(t + rot))
            for t, r in outline]


def extrude_star(outline, rot, cx, cy, z0, z1):
    """Solid gear from an outline that is star shaped about its center."""
    m = Mesh()
    xy = to_xy(outline, rot, cx, cy)
    n = len(xy)
    c0, c1 = (cx, cy, z0), (cx, cy, z1)
    for i in range(n):
        x0, y0 = xy[i]
        x1, y1 = xy[(i + 1) % n]
        m.tri(c0, (x1, y1, z0), (x0, y0, z0))
        m.tri(c1, (x0, y0, z1), (x1, y1, z1))
        m.quad((x0, y0, z0), (x1, y1, z0), (x1, y1, z1), (x0, y0, z1))
    return m


def extrude_ring(outline, rot, r_out, z0, z1):
    """Ring gear: inner boundary from the outline, outer boundary a circle,
    joined point by point along the same angle."""
    m = Mesh()
    inner = to_xy(outline, rot, 0.0, 0.0)
    outer = [(r_out * math.cos(t + rot), r_out * math.sin(t + rot))
             for t, _ in outline]
    n = len(inner)
    for i in range(n):
        j = (i + 1) % n
        a0, a1 = inner[i], inner[j]
        b0, b1 = outer[i], outer[j]
        m.quad((a0[0], a0[1], z0), (b0[0], b0[1], z0),
               (b1[0], b1[1], z0), (a1[0], a1[1], z0))
        m.quad((a0[0], a0[1], z1), (a1[0], a1[1], z1),
               (b1[0], b1[1], z1), (b0[0], b0[1], z1))
        m.quad((a0[0], a0[1], z0), (a1[0], a1[1], z0),
               (a1[0], a1[1], z1), (a0[0], a0[1], z1))
        m.quad((b0[0], b0[1], z0), (b0[0], b0[1], z1),
               (b1[0], b1[1], z1), (b1[0], b1[1], z0))
    # the quads above wind inward; flip them so the normals face out
    m.tris = [(a, c, b) for a, b, c in m.tris]
    return m


def carrier_plate(pin_circle_radius, phis, hole_r, r_in, r_out, z0, z1, seg=720):
    """Flat ring from r_in to r_out with a round hole of hole_r at radius pin_circle_radius on
    each angle in phis. Built in columns of angle: each column holds the plate
    from r_in to a and from b to r_out, where a..b is the hole (a = b off it)."""
    m = Mesh()
    beta = math.asin(min(1.0, hole_r / pin_circle_radius))
    tau = 2.0 * math.pi
    angs = set(round((tau * i / seg) % tau, 12) for i in range(seg))
    for f in phis:
        for t in (f - beta, f, f + beta):
            angs.add(round(t % tau, 12))
    angs = sorted(angs)

    def col(t):
        for k, f in enumerate(phis):
            d = (t - f + math.pi) % tau - math.pi
            if abs(d) <= beta + 1e-9:
                sd = pin_circle_radius * math.sin(d)
                root = math.sqrt(max(0.0, hole_r * hole_r - sd * sd))
                if abs(d) >= beta - 1e-9:
                    root = 0.0
                c = pin_circle_radius * math.cos(d)
                return k, c - root, c + root
        rm = pin_circle_radius * math.cos(beta)
        return None, rm, rm

    def P(r, t, z):
        return (r * math.cos(t), r * math.sin(t), z)

    cols = [(t,) + col(t) for t in angs]
    for i in range(len(cols)):
        tc, kc, ac, bc = cols[i]
        tn, kn, an, bn = cols[(i + 1) % len(cols)]
        if tn <= tc:
            tn += tau
        for ra, rb, ra2, rb2 in ((r_in, ac, r_in, an), (bc, r_out, bn, r_out)):
            m.quad(P(ra, tc, z1), P(rb, tc, z1), P(rb2, tn, z1), P(ra2, tn, z1))
            m.quad(P(ra, tc, z0), P(ra2, tn, z0), P(rb2, tn, z0), P(rb, tc, z0))
        # outer wall faces out, inner wall faces in
        m.quad(P(r_out, tc, z0), P(r_out, tn, z0), P(r_out, tn, z1), P(r_out, tc, z1))
        if r_in > 0:
            m.quad(P(r_in, tc, z1), P(r_in, tn, z1), P(r_in, tn, z0), P(r_in, tc, z0))
        if kc is not None and kc == kn:
            # hole wall: plate inside a faces out (+r), plate outside b faces in
            m.quad(P(ac, tc, z0), P(an, tn, z0), P(an, tn, z1), P(ac, tc, z1))
            m.quad(P(bc, tc, z1), P(bn, tn, z1), P(bn, tn, z0), P(bc, tc, z0))
    m.tris = [t for t in m.tris if t[0] != t[1] and t[1] != t[2] and t[0] != t[2]]
    return m


def cylinder(r, cx, cy, z0, z1, seg=48):
    outline = [(2.0 * math.pi * i / seg, r) for i in range(seg)]
    return extrude_star(outline, 0.0, cx, cy, z0, z1)


def extrude_bored(outline, rot, cx, cy, z0, z1, bore_r):
    """Star shaped outline (gear or circle) with a round bore of bore_r at its
    center, joined point by point along the same angle."""
    m = Mesh()
    outer = to_xy(outline, rot, cx, cy)
    inner = [(cx + bore_r * math.cos(t + rot), cy + bore_r * math.sin(t + rot))
             for t, _ in outline]
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        a0, a1 = inner[i], inner[j]
        b0, b1 = outer[i], outer[j]
        m.quad((a0[0], a0[1], z0), (a1[0], a1[1], z0), (b1[0], b1[1], z0), (b0[0], b0[1], z0))
        m.quad((a0[0], a0[1], z1), (b0[0], b0[1], z1), (b1[0], b1[1], z1), (a1[0], a1[1], z1))
        m.quad((a0[0], a0[1], z0), (a0[0], a0[1], z1), (a1[0], a1[1], z1), (a1[0], a1[1], z0))
        m.quad((b0[0], b0[1], z0), (b1[0], b1[1], z0), (b1[0], b1[1], z1), (b0[0], b0[1], z1))
    return m


def tube(r_out, r_in, cx, cy, z0, z1, seg=48):
    outline = [(2.0 * math.pi * i / seg, r_out) for i in range(seg)]
    return extrude_bored(outline, 0.0, cx, cy, z0, z1, r_in)


# ---------------------------------------------------------------- phases

def wrap_half(x):
    """Wrap a phase (in teeth) to -0.5 .. 0.5."""
    return (x + 0.5) % 1.0 - 0.5


def ext_phase(rot, z, direction):
    """Tooth phase of an external gear at a world direction, in teeth:
    0 means a tooth is centered there, 0.5 a space."""
    return (direction - rot) * z / (2.0 * math.pi)


def int_phase(rot, z, direction):
    """Tooth phase of a ring (spaces centered at rot + 2 pi i / z), shifted
    so 0 means a ring tooth is centered at that direction."""
    return (direction - rot) * z / (2.0 * math.pi) - 0.5


def planet_rot_from_sun(sun_rot, s, p, phi):
    """Planet rotation that meshes with a sun at contact direction phi."""
    u_s = ext_phase(sun_rot, s, phi)
    # external pair: sun phase + planet phase = 1/2 at the pitch point
    return phi + math.pi - (0.5 - u_s) * 2.0 * math.pi / p


def planet_rot_from_ring(ring_rot, r, p, phi):
    """Planet rotation that meshes with a ring at contact direction phi."""
    u_r = int_phase(ring_rot, r, phi)
    # internal pair: planet phase = ring phase + 1/2 at the pitch point
    return phi - (u_r + 0.5) * 2.0 * math.pi / p


def sun_mesh_error(sun_rot, s, p_rot, p, phi):
    return wrap_half(ext_phase(sun_rot, s, phi)
                     + ext_phase(p_rot, p, phi + math.pi) - 0.5)


def ring_mesh_error(ring_rot, r, p_rot, p, phi):
    return wrap_half(ext_phase(p_rot, p, phi)
                     - int_phase(ring_rot, r, phi) - 0.5)


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--s1", type=int, required=True, help="sun 1 teeth")
    ap.add_argument("--p1", type=int, required=True, help="planet gear 1 teeth")
    ap.add_argument("--s2", type=int, required=True,
                    help="sun 2 teeth (sets ring 2 = 2*P2 + S2, real or virtual)")
    ap.add_argument("--p2", type=int, required=True, help="planet gear 2 teeth")
    ap.add_argument("--n", type=int, default=3, help="number of planets")
    ap.add_argument("--m1", type=float, default=1.0, help="stage 1 module, mm")
    ap.add_argument("--h1", type=float, default=8.0, help="stage 1 face width, mm")
    ap.add_argument("--h2", type=float, default=8.0, help="stage 2 face width, mm")
    ap.add_argument("--gap", type=float, default=None,
                    help="axle length between gears, mm (default 1, or 4 with --carrier mid)")
    ap.add_argument("--carrier", choices=["none", "mid", "pin"], default="none",
                    help="mid: a 3 mm plate in the gap with a bearing hole on each joined "
                         "planet's axle (split the planet at the axle or print in place). "
                         "pin: a 3 mm plate under stage 1 and one over stage 2, 0.5 mm clear, "
                         "a pin through a bore in each joined planet")
    ap.add_argument("--pin", type=float, default=2.0,
                    help="pin diameter for --carrier pin, mm (bore is 0.2 mm over it)")
    ap.add_argument("--lining", type=float, default=0.0,
                    help="metal lining wall for --carrier pin, mm (0 = none): a tube in each "
                         "planet bore, pin bore inside, plastic hole 2x this wider "
                         "(the web page's Lining, mm); writes linings.stl")
    ap.add_argument("--sun2-pin", type=float, default=0.0,
                    help="sun 2 holder pin, mm (0 = none): fixed in sun 1, through a bore in "
                         "sun 2, to a cap 0.5 mm over sun 2 (the web page's Sun 2 pin row)")
    ap.add_argument("--wall", type=float, default=3.0, help="ring wall past the root, mm")
    ap.add_argument("--alpha", type=float, default=20.0, help="pressure angle, deg")
    ap.add_argument("--backlash", type=float, default=0.1,
                    help="backlash at the pitch circle, in modules")
    ap.add_argument("--no-sun2", action="store_true", help="leave out sun 2")
    ap.add_argument("--xs1", type=float, default=0.0, help="sun 1 profile shift, modules")
    ap.add_argument("--xp1", type=float, default=0.0, help="planet gear 1 profile shift, modules")
    ap.add_argument("--xp2", type=float, default=0.0, help="planet gear 2 profile shift, modules")
    ap.add_argument("--angle", type=float, default=0.0,
                    help="rotate the input sun by this many degrees and pose "
                         "every part from the gear speed equations")
    ap.add_argument("--out", default="split_ring_out", help="output folder")
    ap.add_argument("--png", action="store_true", help="also save a top view PNG")
    a = ap.parse_args()

    S1, P1, S2, P2, N = a.s1, a.p1, a.s2, a.p2, a.n
    R1, R2 = 2 * P1 + S1, 2 * P2 + S2
    m1 = a.m1
    m2 = m1 * (S1 + P1) / float(S2 + P2)
    alpha = math.radians(a.alpha)
    sun2 = not a.no_sun2
    X, aw, cdr, HA = shift_set(S1, P1, S2, P2, a.xs1, a.xp1, a.xp2, alpha, sun2)
    pin_circle_radius = m1 * (S1 + P1) / 2.0 * cdr

    print("teeth: S1=%d P1=%d R1=%d | S2=%d P2=%d R2=%d | planets=%d"
          % (S1, P1, R1, S2, P2, R2, N))
    print("module: m1=%.4f mm  m2=%.4f mm  (m2/m1=%.4f)  center distance=%.4f mm"
          % (m1, m2, m2 / m1, pin_circle_radius))
    print("shift (modules): sun1 %.3f P1 %.3f ring1 %.3f | sun2 %.3f P2 %.3f ring2 %.3f | "
          "working angle %.3f deg, tips sun/P1 %.3f, P2/sun2 %.3f"
          % (X["s1"], X["p1"], X["r1"], X["s2"], X["p2"], X["r2"], math.degrees(aw), HA["p1"], HA["p2"]))

    # gear speed equations: w = wc + k*q (sun -P/S, ring P/R, carrier 0)
    k = {"s1": -P1 / float(S1), "r1": P1 / float(R1),
         "s2": -P2 / float(S2), "r2": P2 / float(R2)}
    ratio = (k["r2"] - k["r1"]) / (k["s1"] - k["r1"])
    print("ratio ring2/sun1 = %.8f  (1/%.2f)" % (ratio, 1.0 / ratio if ratio else float("inf")))

    # planet tip clearance (positive is clear), each stage
    for tag, s, p, m, key in (("stage 1", S1, P1, m1, "p1"), ("stage 2", S2, P2, m2, "p2")):
        gap = 2.0 * pin_circle_radius * math.sin(math.pi / N) - m * (p + 2.0 * (HA[key] + X[key]))
        print("%s planet tip gap: %.3f mm%s" % (tag, gap, "" if gap > 0 else "  <-- PLANETS COLLIDE"))

    # pose: sun 1 turned by theta, ring 1 held at 0
    th = math.radians(a.angle)
    q = th / (k["s1"] - k["r1"])          # planet spin relative to carrier
    wc = -k["r1"] * q                      # carrier angle
    sun1_rot = th
    sun2_rot_kin = wc + k["s2"] * q
    ring2_rot_kin = wc + k["r2"] * q

    # reference phases at angle 0: sun 1 tooth at 0, ring 1 and ring 2 set so
    # planet 0 meshes; sun 2 (if any) set from planet 0 as well
    phis = [2.0 * math.pi * i / N for i in range(N)]
    p1_ref = [planet_rot_from_sun(0.0, S1, P1, f) for f in phis]
    # ring 1 rotation that meshes with planet 0 (planet phase = ring phase + 1/2)
    u_p0 = ext_phase(p1_ref[0], P1, phis[0])
    ring1_ref = phis[0] - u_p0 * 2.0 * math.pi / R1
    # each P2 is set by ring 2, so every planet gets its own P1 to P2 offset
    ring2_ref = 0.0
    p2_ref = [planet_rot_from_ring(ring2_ref, R2, P2, f) for f in phis]
    sun2_ref = 0.0
    if sun2:
        # sun 2 tooth phase that meshes with planet 0
        u_p = ext_phase(p2_ref[0], P2, phis[0] + math.pi)
        sun2_ref = phis[0] - (0.5 - u_p) * 2.0 * math.pi / S2

    print("per-planet offset of gear P2 vs gear P1 (deg, at angle 0):")
    for i in range(N):
        off = math.degrees(p2_ref[i] - p1_ref[i]) % 360.0
        print("  planet %d: %.4f" % (i, off))

    # posed rotations
    ring1_rot = ring1_ref
    ring2_rot = ring2_ref + ring2_rot_kin
    sun2_rot = sun2_ref + sun2_rot_kin
    p_pos = [f + wc for f in phis]
    p1_rot = [p1_ref[i] + wc + q for i in range(N)]
    p2_rot = [p2_ref[i] + wc + q for i in range(N)]

    # mesh check on the posed model
    worst = 0.0
    for i in range(N):
        f = p_pos[i]
        errs = [sun_mesh_error(sun1_rot, S1, p1_rot[i], P1, f),
                ring_mesh_error(ring1_rot, R1, p1_rot[i], P1, f),
                ring_mesh_error(ring2_rot, R2, p2_rot[i], P2, f)]
        if sun2:
            errs.append(sun_mesh_error(sun2_rot, S2, p2_rot[i], P2, f))
        worst = max(worst, max(abs(e) for e in errs))
        print("  planet %d mesh error (teeth): sun1 %+.4f ring1 %+.4f ring2 %+.4f%s"
              % (i, errs[0], errs[1], errs[2],
                 (" sun2 %+.4f" % errs[3]) if sun2 else ""))
    print("worst mesh error: %.4f teeth %s"
          % (worst, "(OK)" if worst < 1e-6 else "<-- does not assemble or does not turn"))
    if a.angle:
        print("posed at sun %.3f deg: carrier %.6f deg, ring 2 %.6f deg, measured ratio %.8f"
              % (a.angle, math.degrees(wc), math.degrees(ring2_rot_kin), ring2_rot_kin / th))

    # geometry
    bl1, bl2 = a.backlash * m1, a.backlash * m2
    if a.gap is None:
        a.gap = 4.0 if a.carrier == "mid" else 1.0
    z0, z1 = 0.0, a.h1
    z2, z3 = a.h1 + a.gap, a.h1 + a.gap + a.h2
    parts = {}
    sb = a.sun2_pin / 2.0 + 0.1 if (sun2 and a.sun2_pin > 0) else 0.0
    root_s1 = m1 * (S1 / 2.0 - 1.25 + X["s1"])
    root_s2 = m2 * (S2 / 2.0 - 1.25 + X["s2"]) if sun2 else 0.0
    if sb > 0 and sb + 0.5 >= min(root_s1, root_s2):
        raise SystemExit("sun 2 pin %.2f mm does not fit: sun roots are %.2f and %.2f mm across"
                         % (a.sun2_pin, 2 * root_s1, 2 * root_s2))
    g_s1 = gear_outline(S1, m1, alpha, bl1, False, X["s1"], HA["s1"])
    parts["sun1"] = (extrude_bored(g_s1, sun1_rot, 0, 0, z0, z1, sb) if sb > 0
                     else extrude_star(g_s1, sun1_rot, 0, 0, z0, z1))
    r1_root = m1 * R1 / 2.0 + (1.25 + X["r1"]) * m1
    r2_root = m2 * R2 / 2.0 + (1.25 + X["r2"]) * m2
    parts["ring1"] = extrude_ring(gear_outline(R1, m1, alpha, bl1, True, X["r1"]), ring1_rot,
                                  r1_root + a.wall, z0, z1)
    parts["ring2"] = extrude_ring(gear_outline(R2, m2, alpha, bl2, True, X["r2"]), ring2_rot,
                                  r2_root + a.wall, z2, z3)
    if sun2:
        g_s2 = gear_outline(S2, m2, alpha, bl2, False, X["s2"], HA["s2"])
        parts["sun2"] = (extrude_bored(g_s2, sun2_rot, 0, 0, z2, z3, sb) if sb > 0
                         else extrude_star(g_s2, sun2_rot, 0, 0, z2, z3))
    if sb > 0:
        # sun 2 holder, as split_ring_calc.js sunHold: the pin is pressed into sun 1 (half
        # its face) and the cap, sun 1's end face stops sun 2 from below, the cap from above
        cl, t = 0.5, 3.0
        cap_r = max(sb + 0.5, min(root_s2 - 0.5, a.sun2_pin / 2.0 + 3.0))
        parts["sun2_pin"] = cylinder(a.sun2_pin / 2.0, 0, 0, z1 / 2.0, z3 + cl + t)
        parts["sun2_cap"] = tube(cap_r, a.sun2_pin / 2.0, 0, 0, z3 + cl, z3 + cl + t)
        print("sun 2 holder: %.2f mm pin, bore %.2f mm, cap %.2f mm across" % (a.sun2_pin, 2 * sb, 2 * cap_r))
    axle_r = 0.8 * min(m1 * P1 / 2.0 - (1.25 - X["p1"]) * m1, m2 * P2 / 2.0 - (1.25 - X["p2"]) * m2)
    pin_bore = a.pin / 2.0 + 0.1 if a.carrier == "pin" else 0.0
    lin_t = a.lining if (a.carrier == "pin" and a.lining > 0) else 0.0
    bore = pin_bore + lin_t                  # hole in the plastic
    if bore >= axle_r:
        raise SystemExit("pin %.2f mm%s does not fit: the planet axle is %.2f mm across"
                         % (a.pin, " with a %.2f mm lining" % lin_t if lin_t else "", 2 * axle_r))
    if lin_t > 0:
        linings = Mesh()
        for i in range(N):
            linings.add(tube(bore, pin_bore, pin_circle_radius * math.cos(p_pos[i]), pin_circle_radius * math.sin(p_pos[i]), z0, z3))
        parts["linings"] = linings
        print("linings: %.2f mm bore, %.2f mm outside, %.2f mm long" % (2 * pin_bore, 2 * bore, z3 - z0))
    for i in range(N):
        cx, cy = pin_circle_radius * math.cos(p_pos[i]), pin_circle_radius * math.sin(p_pos[i])
        pm = Mesh()
        g1 = gear_outline(P1, m1, alpha, bl1, False, X["p1"], HA["p1"])
        g2 = gear_outline(P2, m2, alpha, bl2, False, X["p2"], HA["p2"])
        if bore > 0:
            pm.add(extrude_bored(g1, p1_rot[i], cx, cy, z0, z1, bore))
            pm.add(tube(axle_r, bore, cx, cy, z1, z2))
            pm.add(extrude_bored(g2, p2_rot[i], cx, cy, z2, z3, bore))
        else:
            pm.add(extrude_star(g1, p1_rot[i], cx, cy, z0, z1))
            if axle_r > 0 and a.gap > 0:
                pm.add(cylinder(axle_r, cx, cy, z1, z2))
            pm.add(extrude_star(g2, p2_rot[i], cx, cy, z2, z3))
        parts["planet%d" % i] = pm
    if a.carrier == "pin":
        # same sizes as split_ring_calc.js carrierPlate with a pin: the plate hole
        # holds the pin, 2 mm of plate round it, 3 mm thick, 0.5 mm off the gears
        pr, t, cl = a.pin / 2.0, 3.0, 0.5
        for nm, za in (("carrier_bottom", z0 - cl - t), ("carrier_top", z3 + cl)):
            parts[nm] = carrier_plate(pin_circle_radius, p_pos, pr, max(0.0, pin_circle_radius - pr - 2.0), pin_circle_radius + pr + 2.0, za, za + t)
        pins = Mesh()
        for i in range(N):
            pins.add(cylinder(pr, pin_circle_radius * math.cos(p_pos[i]), pin_circle_radius * math.sin(p_pos[i]),
                              z0 - cl - t, z3 + cl + t))
        parts["pins"] = pins
    if a.carrier == "mid":
        # same sizes as split_ring_calc.js carrierPlate: 0.25 mm over the axle,
        # 2 mm of plate round each hole, 3 mm thick, centered in the gap
        hole = axle_r + 0.25
        t = min(3.0, a.gap)
        zc = z1 + (a.gap - t) / 2.0
        parts["carrier"] = carrier_plate(pin_circle_radius, p_pos, hole, max(0.0, pin_circle_radius - hole - 2.0),
                                         pin_circle_radius + hole + 2.0, zc, zc + t)

    os.makedirs(a.out, exist_ok=True)
    allm = Mesh()
    for name, pm in parts.items():
        pm.write_stl(os.path.join(a.out, name + ".stl"), name)
        allm.add(pm)
    allm.write_stl(os.path.join(a.out, "assembly.stl"), "split ring assembly")
    print("wrote %d parts and assembly.stl to %s" % (len(parts), a.out))

    if a.png:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, axs = plt.subplots(1, 2, figsize=(12, 6))
        for ax, title, items in (
            (axs[0], "stage 1 (sun 1, P1, ring 1)",
             [(gear_outline(S1, m1, alpha, bl1, False, X["s1"], HA["s1"]), sun1_rot, 0, 0)]
             + [(gear_outline(P1, m1, alpha, bl1, False, X["p1"], HA["p1"]), p1_rot[i],
                 pin_circle_radius * math.cos(p_pos[i]), pin_circle_radius * math.sin(p_pos[i])) for i in range(N)]
             + [(gear_outline(R1, m1, alpha, bl1, True, X["r1"]), ring1_rot, 0, 0)]),
            (axs[1], "stage 2 (%sP2, ring 2)" % ("sun 2, " if sun2 else ""),
             ([(gear_outline(S2, m2, alpha, bl2, False, X["s2"], HA["s2"]), sun2_rot, 0, 0)] if sun2 else [])
             + [(gear_outline(P2, m2, alpha, bl2, False, X["p2"], HA["p2"]), p2_rot[i],
                 pin_circle_radius * math.cos(p_pos[i]), pin_circle_radius * math.sin(p_pos[i])) for i in range(N)]
             + [(gear_outline(R2, m2, alpha, bl2, True, X["r2"]), ring2_rot, 0, 0)])):
            for ol, rot, cx, cy in items:
                xy = np.array(to_xy(ol, rot, cx, cy) + to_xy(ol[:1], rot, cx, cy))
                ax.plot(xy[:, 0], xy[:, 1], lw=0.7)
            ax.set_aspect("equal")
            ax.set_title(title)
        fig.suptitle("S1=%d P1=%d S2=%d P2=%d N=%d  ratio 1/%.1f  sun at %.1f deg"
                     % (S1, P1, S2, P2, N, 1.0 / ratio, a.angle))
        fig.savefig(os.path.join(a.out, "top_view.png"), dpi=150)
        print("wrote top_view.png")


if __name__ == "__main__":
    main()
