"""
split_ring_parts.py - a split ring gearbox as separate parts: one STL per part
for printing or CAD, and convex collision pieces for the physics test in
split_ring_physics.py.

ASCII only. Needs numpy and manifold3d (pip install numpy manifold3d).
Uses the tooth math in split_ring_model.py (same folder).

Parts (z up, ring 1 frame, mm):
  ring1          held member. Teeth z 0..h1, then a band (inside at the
                 tooth root, so planet tips clear it) under the bottom
                 carrier plate and a bottom lip that keeps the carrier in.
                 In the slot layout the band also forms the bottom carrier
                 slot: a pocket round the bottom plate's rim.
                 One ear per sleeve segment sticks out at the bottom, past
                 the sleeve, with a tapped hole along the axis for that
                 segment's screw, so ring 1's wall size doesn't matter and a
                 housing can line up with the same screws (they can run on
                 through the ear into it) to hold the gearbox against torque.
  ring2          output. Teeth, a band over the top carrier plate, a top lip
                 that keeps the carrier in, and a groove round the outside
                 for the sleeve lip. In the slot layout (default) the top is
                 thicker and holds the top carrier slot (a pocket the top
                 plate sits in), and its face has 6 blind tapped output holes
                 between its inner and outer radius for bolting on the load.
                 One piece: the carrier and planets go in from below, since
                 the top plate passes ring 2's tooth tips.
  sleeve0..K-1   the ring 2 holder: a tube cut into K equal pie segments.
                 Each has a foot that sits on a ring 1 ear, with one screw
                 down through the foot into the ear, and its top lip
                 sits in ring 2's groove, so ring 2 turns but cannot come off.
  carrier        one solid: bottom plate, top plate and the planet pins.
  planet0..N-1   P1 + axle + P2, one body, bored for the lining.
  lining0..N-1   metal tube pressed into each planet bore, runs on the pin.
  sun1           input. Blind hole for the sun 2 pin.
  sun2           free on the sun 2 pin.
  sun2_pin       pressed into sun 1.
  sun2_cap       pressed onto the pin over sun 2.
  screw0..       ear screws (STL only; the physics test treats each sleeve
                 segment as fixed to ring 1).

Screws (sun 1 in, ring 1 held, ring 2 out): sized for ring 2 stuck at --tout,
so the output screws carry the output torque and the ear screws ring 1's
reaction. Steel class 8.8 in printed plastic: the smallest metric size whose
screw shear and plastic bearing (--plastic-yield) both reach --sf. The wall is
raised when the sleeve groove needs more.

Carrier hold (--hold): "slot" (default) puts each carrier plate's rim in a
pocket, in ring 1's bottom and in the ring 2 top, with --slot-play radial
play each side, so the housing centers the carrier as well as keeping it in.
Only for sun 1 in, ring 1 held, ring 2 out (--mode s1-r1-r2): ring 1 is the
still housing and ring 2 turns slowly, so neither pocket rubs fast. For
other modes it falls back to "lips" (the carrier between ring 1's bottom lip
and ring 2's top lip, centered by the gears only).

Clearances: 0.5 mm between each carrier plate and the gears and between each
plate and the ring lip, 0.1 mm radial between pin and lining, 0.3 mm radial
between ring 2 and the sleeve, 0.3 mm radial and 0.2 mm axial between the
sleeve lip and the groove.

Example:
  python3 split_ring_parts.py --s1 12 --p1 8 --s2 22 --p2 14 --n 4 --m1 2 --out parts_12_8
"""

import argparse
import math
import os
import struct

import numpy as np

import split_ring_model as M

CL = 0.5        # gear to plate and plate to lip, mm
TP = 3.0        # carrier plate thickness, mm
TL = 2.0        # ring lip thickness, mm
PIN_CLR = 0.1   # pin to bore, radial, mm
BEVEL = 0.3     # land round a pin on a face that meets a gear end, height, mm
LAND = 1.0      # that land's width past the gear's bore, mm
SLV_T = 3.0     # sleeve wall, mm
SLV_CLR = 0.3   # ring 2 to sleeve, radial, mm
GRV_D = 1.5     # sleeve lip depth into the groove past ring 2's outside, mm
GRV_H = 2.4     # groove height, mm
LIP_AX = 0.2    # sleeve lip to groove, axial, each side, mm
GROOVE_ABOVE_TEETH = 0.8    # groove starts this far above ring 2's teeth, mm
SEGMENT_GAP = 0.3           # between sleeve segments, mm
EAR_HEAD_CLEARANCE = 0.5    # ear screw head past the sleeve, mm
AXLE_OF_PLANET_ROOT = 0.8   # planet axle radius as a share of the smaller planet root radius
N_OUT = 6       # output holes in ring 2's top face

# ISO metric coarse: tensile stress area As mm^2 (ISO 898-1), medium clearance hole
# (ISO 273), tap drill, pan head diameter dk and height k (ISO 7045, max). Same table
# as split_ring/split_ring_housing.js.
SCREWS = [
    ("M2", 2.0, 2.07, 2.4, 1.6, 4.0, 1.6),
    ("M2.5", 2.5, 3.39, 2.9, 2.05, 5.0, 2.1),
    ("M3", 3.0, 5.03, 3.4, 2.5, 5.6, 2.4),
    ("M4", 4.0, 8.78, 4.5, 3.3, 8.0, 3.1),
    ("M5", 5.0, 14.2, 5.5, 4.2, 9.5, 3.7),
    ("M6", 6.0, 20.1, 6.6, 5.0, 12.0, 4.6),
    ("M8", 8.0, 36.6, 9.0, 6.8, 16.0, 6.0),
    ("M10", 10.0, 58.0, 11.0, 8.5, 20.0, 7.5),
]
STEEL_YIELD = 640e6     # class 8.8, Pa
SHEAR_OF_YIELD = 0.577


class Screw(object):
    """One metric screw size and the ear it needs. screw_edge (mm): least material
    between its hole and an edge, set by the user (--screw-edge)."""
    def __init__(self, row, screw_edge):
        self.name, self.d, self.As, self.clr, self.tap, self.dk, self.k = row
        self.cb_d = self.dk + 0.5       # counterbore
        self.cb_h = self.k + 0.2
        self.ear_t = max(4.0, 1.5 * self.d)      # ear thickness = thread length
        self.foot_t = max(3.0, self.d)
        # ear and foot width: the head sits on it, the hole keeps screw_edge each side
        self.ear_w = max(10.0, 3.0 * self.d, self.dk, self.clr + 2.0 * screw_edge)
        self.ear_hole = max(4.0, self.dk / 2.0 + EAR_HEAD_CLEARANCE)   # center past the sleeve's outside
        self.ear_tip = max(self.dk / 2.0, self.clr / 2.0 + screw_edge)  # ear tip past the center
        self.thread = 1.5 * self.d               # output hole tapped depth

DENSITY = {"plastic": 1.27e-6, "brass": 8.5e-6, "steel": 7.85e-6}   # kg / mm^3 (PETG, C360)


def joint(sc, n, r, T, lb, plastic_yield):
    """n screws at radius r mm carry torque T N*m in shear; the plastic bears on lb mm.
    Returns (sf, sf_shear, sf_bear, force N)."""
    F = abs(T) / (n * r * 1e-3)
    tau = F / (sc.As * 1e-6)
    sf_shear = SHEAR_OF_YIELD * STEEL_YIELD / tau if tau > 0 else float("inf")
    if lb <= 0:
        sf_bear = 0.0 if F > 0 else float("inf")   # no thread holds nothing, unless there is no load
    else:
        bear = F / (sc.d * lb * 1e-6)
        sf_bear = plastic_yield / bear if bear > 0 else float("inf")
    return min(sf_shear, sf_bear), sf_shear, sf_bear, F


def min_wall(r2_root, root_max, smallest_wall):
    """Thinnest ring wall: the smallest wall, and the sleeve groove with the smallest
    wall of ring 2 under it. Same as split_ring/split_ring_housing.js."""
    return max(smallest_wall, r2_root + smallest_wall + GRV_D + 2 * SLV_CLR - root_max)


def output_fit(sc, r_o, ring_lip_inner_radius, R2_out, screw_edge):
    """What an output hole comes too close to (empty when it fits). The holes are
    blind and tapped in ring 2's top; the load's screw heads sit on the load."""
    why = []
    if r_o - sc.tap / 2.0 < ring_lip_inner_radius + screw_edge:
        why.append("inner edge")
    if r_o + sc.tap / 2.0 > R2_out - screw_edge:
        why.append("outer edge")
    if 2.0 * r_o * math.sin(math.pi / N_OUT) < sc.tap + screw_edge:
        why.append("the next hole")
    return why


def ear_fit(sc, s_out, segments, smallest_wall):
    """What is wrong with an ear and its foot (empty when it fits). Each foot sits on
    the middle of its sleeve segment, the screw through the foot into the ear."""
    why = []
    span = 2.0 * math.pi / segments - SEGMENT_GAP / s_out
    r_eh = s_out + sc.ear_hole
    if sc.ear_w + smallest_wall > 2.0 * s_out * math.sin(span / 2.0):
        why.append("ear wider than its sleeve segment")
    if r_eh - sc.clr / 2.0 < s_out + smallest_wall:
        why.append("hole cuts into the sleeve wall")
    if r_eh - sc.dk / 2.0 < s_out:
        why.append("head hits the sleeve")
    return why


def size_screws(T_r1, T_r2, r2_root, root_max, ring_lip_inner_radius, wall, target, plastic_yield,
                segments, smallest_wall, screw_edge):
    """Smallest ring 1 ear screws and output screws that fit and whose shear and
    plastic bearing reach target. Same rules as split_ring/split_ring_housing.js.
    Returns (ear, out, wall, report lines, problems)."""
    table = [Screw(r, screw_edge) for r in SCREWS]
    w = max(wall, min_wall(r2_root, root_max, smallest_wall))
    R_out = root_max + w
    R2_out = R_out - SLV_CLR
    s_out = R_out + SLV_T
    r_o = (ring_lip_inner_radius + R2_out) / 2.0

    def ear_j(sc):
        return joint(sc, segments, s_out + sc.ear_hole, T_r1, sc.ear_t, plastic_yield)

    def out_j(sc):
        return joint(sc, N_OUT, r_o, T_r2, sc.thread, plastic_yield)

    def ear_ok(sc):
        return not ear_fit(sc, s_out, segments, smallest_wall)

    def out_ok(sc):
        return not output_fit(sc, r_o, ring_lip_inner_radius, R2_out, screw_edge)

    problems = []
    ear = next((sc for sc in table if ear_ok(sc) and ear_j(sc)[0] >= target), None)
    out = next((sc for sc in table if out_ok(sc) and out_j(sc)[0] >= target), None)
    if ear is None:
        problems.append("ring 1 ear screws: no size up to M10 fits and reaches SF %.2f" % target)
        ear = table[-1]
    if out is None:
        problems.append("output screws: no size up to M10 fits and reaches SF %.2f" % target)
        out = table[-1]
    why = output_fit(out, r_o, ring_lip_inner_radius, R2_out, screw_edge)
    if why:
        problems.append("output holes (%s) come within %.2f mm (screw edge) of ring 2's top %s"
                        % (out.name, screw_edge, ", ".join(why)))
    why = ear_fit(ear, s_out, segments, smallest_wall)
    if why:
        problems.append("ring 1 ears (%s): %s" % (ear.name, ", ".join(why)))
    e, o = ear_j(ear), out_j(out)
    rep = ["screws, ring 2 stuck: ring 1 %.2f N*m, ring 2 %.2f N*m" % (abs(T_r1), abs(T_r2)),
           "  ring 1 ears:  %d x %s, SF %.2f (shear %.1f, plastic bearing %.2f), %.0f N each"
           % (segments, ear.name, e[0], e[1], e[2], e[3]),
           "  output holes: %d x %s in ring 2's top, SF %.2f (shear %.1f, plastic bearing %.2f), %.0f N each"
           % (N_OUT, out.name, o[0], o[1], o[2], o[3])]
    if w > wall + 1e-9:
        rep.append("  wall raised from %.2f to %.2f mm for the sleeve groove" % (wall, w))
    return ear, out, w, rep, problems


def deps():
    try:
        import manifold3d  # noqa: F401
    except ImportError:
        raise SystemExit("needs manifold3d: pip install manifold3d")


# ------------------------------------------------------------ convex pieces

def polar(t, r, cx=0.0, cy=0.0):
    return (cx + r * math.cos(t), cy + r * math.sin(t))


def prism(pts2, z0, z1):
    """Convex 2D point set -> 3D hull point set."""
    p = np.array(pts2, dtype=float)
    return np.vstack([np.c_[p, np.full(len(p), z0)], np.c_[p, np.full(len(p), z1)]])


def sector_hulls(r_in, r_out, z0, z1, n, a0=0.0, span=2 * math.pi, cx=0.0, cy=0.0):
    """Annulus (or disc when r_in == 0) as n convex wedges. The inner corners
    sit at r_in / cos(da/2), so a wedge never reaches into the hole; the outer
    corners sit on r_out, so it never reaches past the outside."""
    if r_in <= 0 and span >= 2 * math.pi - 1e-9:
        return [prism([polar(2 * math.pi * j / n, r_out, cx, cy) for j in range(n)], z0, z1)]
    out = []
    da = span / n
    ri = r_in / math.cos(da / 2.0) if r_in > 0 else 0.0
    for j in range(n):
        a, b = a0 + j * da, a0 + (j + 1) * da
        pts = [polar(a, r_out, cx, cy), polar((a + b) / 2, r_out, cx, cy), polar(b, r_out, cx, cy)]
        pts += [polar(b, ri, cx, cy), polar(a, ri, cx, cy)] if ri > 0 else [(cx, cy)]
        out.append(prism(pts, z0, z1))
    return out


def ext_teeth_hulls(z, m, alpha, bl, x, ha, rot, cx, cy, z0, z1, n=10):
    """One convex piece per external tooth (same profile as gear_outline)."""
    rp = m * z / 2.0
    rb = rp * math.cos(alpha)
    s = math.pi * m / 2.0 + 2.0 * x * m * math.tan(alpha) - bl / 2.0
    r_lo, r_hi = rp - (1.25 - x) * m, rp + (ha + x) * m
    out = []
    for i in range(z):
        c = rot + 2.0 * math.pi * i / z
        pts = []
        for r in np.linspace(r_lo, r_hi, n):
            h = max(M.half_angle(r, rb, rp, alpha, s), 0.0)
            pts += [polar(c - h, r, cx, cy), polar(c + h, r, cx, cy)]
        pts.append(polar(c, r_hi, cx, cy))
        out.append(prism(pts, z0, z1))
    return out


def int_teeth_hulls(z, m, alpha, bl, x, rot, z0, z1, n=4, slices=3):
    """Ring teeth, each cut into radial slices so the concave flanks stay
    close to the true profile (convex hull of a slice)."""
    rp = m * z / 2.0
    rb = rp * math.cos(alpha)
    s = math.pi * m / 2.0 + 2.0 * x * m * math.tan(alpha) + bl / 2.0
    r_lo, r_hi = rp - (1.0 - x) * m, rp + (1.25 + x) * m
    step = 2.0 * math.pi / z
    edges = np.linspace(r_lo, r_hi, slices + 1)
    edges[-1] = r_hi + 0.2 * m      # overlap the backing ring
    out = []
    for i in range(z):
        c0 = rot + i * step
        c1 = c0 + step
        for k in range(slices):
            pts = []
            for r in np.linspace(edges[k], edges[k + 1], n):
                h = max(M.half_angle(min(r, r_hi), rb, rp, alpha, s), 0.0)
                pts += [polar(c0 + h, r), polar(c1 - h, r)]
            out.append(prism(pts, z0, z1))
    return out


def cyl(r, cx, cy, z0, z1):
    return {"r": r, "c": (cx, cy, (z0 + z1) / 2.0), "h": z1 - z0}


# ------------------------------------------------------------ solids (STL)

def solid_extrude(poly2, z0, z1):
    from manifold3d import CrossSection
    return CrossSection([poly2]).extrude(z1 - z0).translate([0, 0, z0])


def tab(t, r0, r1, w, z0, z1):
    """Block from radius r0 to r1 along angle t, w wide, z0..z1: solid and
    its convex hull points."""
    from manifold3d import Manifold
    c = Manifold.cube([r1 - r0, w, z1 - z0]).translate([r0, -w / 2.0, z0]).rotate([0, 0, math.degrees(t)])
    ct, st = math.cos(t), math.sin(t)
    pts = []
    for r in (r0, r1):
        for y in (-w / 2.0, w / 2.0):
            pts.append((r * ct - y * st, r * st + y * ct))
    return c, prism(pts, z0, z1)


def solid_tube(r_out, r_in, z0, z1, cx=0.0, cy=0.0, seg=96):
    from manifold3d import Manifold
    s = Manifold.cylinder(z1 - z0, r_out, r_out, seg)
    if r_in > 0:
        s = s - Manifold.cylinder(z1 - z0, r_in, r_in, seg)
    return s.translate([cx, cy, z0])


def solid_gear(z, m, alpha, bl, x, ha, rot, cx, cy, z0, z1):
    ol = M.gear_outline(z, m, alpha, bl, False, x, ha)
    return solid_extrude(M.to_xy(ol, rot, cx, cy), z0, z1)


def solid_ring_teeth(z, m, alpha, bl, x, rot, r_out, z0, z1):
    from manifold3d import CrossSection
    ol = M.gear_outline(z, m, alpha, bl, True, x)
    cs = CrossSection.circle(r_out, 360) - CrossSection([M.to_xy(ol, rot, 0, 0)])
    return cs.extrude(z1 - z0).translate([0, 0, z0])


def radial_hole(r, t, z, r_from, r_to):
    """Cylinder along the radius at angle t, height z, from r_from to r_to."""
    from manifold3d import Manifold
    h = r_to - r_from
    c = Manifold.cylinder(h, r, r, 32)                     # along +z from 0
    c = c.rotate([0, 90, 0]).translate([r_from, 0, 0])     # now along +x
    return c.rotate([0, 0, math.degrees(t)]).translate([0, 0, z])


def mesh_of(solid):
    mm = solid.to_mesh()
    v = np.asarray(mm.vert_properties)[:, :3].astype(float)
    f = np.asarray(mm.tri_verts).astype(int)
    return v, f


def write_stl(path, name, solid):
    v, f = mesh_of(solid)
    with open(path, "wb") as fh:
        fh.write(name.encode("ascii")[:80].ljust(80, b" "))
        fh.write(struct.pack("<I", len(f)))
        for a, b, c in f:
            A, B, C = v[a], v[b], v[c]
            nrm = np.cross(B - A, C - A)
            ln = np.linalg.norm(nrm)
            nrm = nrm / ln if ln > 0 else nrm
            fh.write(struct.pack("<12fH", *nrm, *A, *B, *C, 0))


def mass_props(solid, density):
    """Mass (kg), center (mm) and inertia tensor about the center (kg mm^2)
    of a closed triangle mesh, by signed tetrahedra from the origin."""
    v, f = mesh_of(solid)
    A, B, C = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    dV = np.einsum("ij,ij->i", A, np.cross(B, C)) / 6.0
    V = dV.sum()
    com = ((A + B + C) * dV[:, None]).sum(0) / (4.0 * V)
    # second moments of each tetrahedron (0, A, B, C)
    S = np.zeros((3, 3))
    for i in range(3):
        for j in range(3):
            s = (2 * (A[:, i] * A[:, j] + B[:, i] * B[:, j] + C[:, i] * C[:, j])
                 + A[:, i] * B[:, j] + B[:, i] * A[:, j] + A[:, i] * C[:, j] + C[:, i] * A[:, j]
                 + B[:, i] * C[:, j] + C[:, i] * B[:, j])
            S[i, j] = (dV * s).sum() / 20.0
    S = S * density
    mass = V * density
    S = S - mass * np.outer(com, com)
    inertia = np.trace(S) * np.eye(3) - S
    return mass, com, inertia, V


# ------------------------------------------------------------ the design

class Part:
    def __init__(self, name, material, solid, hulls=None, cyls=None):
        self.name, self.material, self.solid = name, material, solid
        self.hulls = hulls or []
        self.cyls = cyls or []


def build(a):
    """Return (parts, joints, info). joints: (child, parent) pairs fixed
    together (press fits and screws)."""
    deps()
    from manifold3d import Manifold, CrossSection  # noqa: F401

    S1, P1, S2, P2, N = a.s1, a.p1, a.s2, a.p2, a.n
    R1, R2 = 2 * P1 + S1, 2 * P2 + S2
    m1 = a.m1
    m2 = m1 * (S1 + P1) / float(S2 + P2)
    alpha = math.radians(a.alpha)
    if (S1 + R1) % N or (S2 + R2) % N:
        raise SystemExit("does not assemble with %d planets and sun 2: (S+R) must divide by N in "
                         "both stages (%d, %d)" % (N, S1 + R1, S2 + R2))
    X, aw, cdr, HA = M.shift_set(S1, P1, S2, P2, a.xs1, a.xp1, a.xp2, alpha, True)
    pin_circle_radius = m1 * (S1 + P1) / 2.0 * cdr
    bl1, bl2 = a.backlash * m1, a.backlash * m2
    h1, h2, gap = a.h1, a.h2, a.gap
    z0, z1, z2, z3 = 0.0, h1, h1 + gap, h1 + gap + h2

    # reference pose (sun 1 at 0, ring 1 fixed), as split_ring_model.py
    phis = [2.0 * math.pi * i / N for i in range(N)]
    p1_rot = [M.planet_rot_from_sun(0.0, S1, P1, f) for f in phis]
    u_p0 = M.ext_phase(p1_rot[0], P1, phis[0])
    ring1_rot = phis[0] - u_p0 * 2.0 * math.pi / R1
    ring2_rot = 0.0
    p2_rot = [M.planet_rot_from_ring(ring2_rot, R2, P2, f) for f in phis]
    u_p = M.ext_phase(p2_rot[0], P2, phis[0] + math.pi)
    sun2_rot = phis[0] - (0.5 - u_p) * 2.0 * math.pi / S2
    worst = 0.0
    for i, f in enumerate(phis):
        worst = max(worst, abs(M.sun_mesh_error(0.0, S1, p1_rot[i], P1, f)),
                    abs(M.ring_mesh_error(ring1_rot, R1, p1_rot[i], P1, f)),
                    abs(M.ring_mesh_error(ring2_rot, R2, p2_rot[i], P2, f)),
                    abs(M.sun_mesh_error(sun2_rot, S2, p2_rot[i], P2, f)))
    if worst > 1e-6:
        raise SystemExit("teeth do not mesh (%.4f teeth off)" % worst)

    # radii
    def tip_ext(z, m, k):
        return m * z / 2.0 + (HA[k] + X[k]) * m

    def root_ext(z, m, k):
        return m * z / 2.0 - (1.25 - X[k]) * m

    r1_tip = m1 * R1 / 2.0 - (1.0 - X["r1"]) * m1
    r2_tip = m2 * R2 / 2.0 - (1.0 - X["r2"]) * m2
    r1_root = m1 * R1 / 2.0 + (1.25 + X["r1"]) * m1
    r2_root = m2 * R2 / 2.0 + (1.25 + X["r2"]) * m2
    ratio = (P2 / float(R2) - P1 / float(R1)) / (-P1 / float(S1) - P1 / float(R1))
    tin = -a.tout * ratio                       # ring 2 stuck: ideal torques
    T_r2 = -tin / ratio
    T_r1 = -tin - T_r2
    housed = (not a.old) and a.mode == "s1-r1-r2"
    wall = max(a.wall, a.smallest_wall)
    ear_sc = out_sc = Screw(SCREWS[2], a.screw_edge)
    screw_report, screw_problems = [], []
    if housed:
        ear_sc, out_sc, wall, screw_report, screw_problems = size_screws(
            T_r1, T_r2, r2_root, max(r1_root, r2_root), pin_circle_radius, a.wall, a.sf, a.plastic_yield * 1e6,
            a.segments, a.smallest_wall, a.screw_edge)
    R_out = max(r1_root, r2_root) + wall
    R2_out = R_out - SLV_CLR
    pr = a.pin / 2.0
    pin_bore = pr + PIN_CLR
    bore = pin_bore + a.lining
    axle_r = AXLE_OF_PLANET_ROOT * min(root_ext(P1, m1, "p1"), root_ext(P2, m2, "p2"))
    plate_in, plate_out = max(0.0, pin_circle_radius - pr - 2.0), pin_circle_radius + pr + 2.0
    ring_lip_inner_radius = pin_circle_radius                                  # lips cover the outer half of each plate
    sp = a.sun2_pin / 2.0
    sb = sp + PIN_CLR                           # sun 2 bore
    rs1, rs2 = root_ext(S1, m1, "s1"), root_ext(S2, m2, "s2")
    cap_r = max(sb + 0.5, min(rs2 - 0.5, sp + 3.0))
    hub_r = min(rs1, rs2) - 0.5                 # sun 1 hub across the stage gap, under sun 2

    problems = []
    if bore >= axle_r:
        problems.append("pin %.2f mm + lining does not fit the planet axle (%.2f mm)" % (a.pin, 2 * axle_r))
    if sb + 0.5 > min(rs1, rs2):
        problems.append("sun 2 pin %.2f mm does not fit the suns" % a.sun2_pin)
    if plate_out + 0.5 > min(r1_tip, r2_tip):
        problems.append("carrier plates (%.2f mm) reach the ring teeth (%.2f mm)" % (plate_out, min(r1_tip, r2_tip)))
    if hub_r > pin_circle_radius - axle_r - 0.5:
        problems.append("sun 1 hub (%.2f mm) reaches the planet axles (%.2f mm)" % (hub_r, pin_circle_radius - axle_r))
    if hub_r < sb + 0.5:
        problems.append("sun 1 hub (%.2f mm) is too small for sun 2 to sit on" % hub_r)
    if cap_r > plate_in - 0.5:
        problems.append("sun 2 cap (%.2f mm) reaches the top plate (%.2f mm)" % (cap_r, plate_in))
    grv_r = R2_out - GRV_D - SLV_CLR             # groove bottom radius
    if not a.old and grv_r < r2_root + a.smallest_wall - 1e-9:
        problems.append("ring 2 is too thin for the groove (%.2f mm left, smallest wall %.2f mm)"
                        % (grv_r - r2_root, a.smallest_wall))
    slot = (not a.old) and a.hold == "slot"
    if a.hold == "slot" and a.mode != "s1-r1-r2" and not a.old:
        print("note: the carrier slot needs sun 1 in, ring 1 held, ring 2 out; using lips for %s" % a.mode)
        slot = False
    r_slot = plate_out + a.slot_play             # pocket radius round each plate
    if slot:
        if r_slot + a.smallest_wall > min(r1_root, r2_root):
            problems.append("carrier pocket (%.2f mm) leaves under %.2f mm (smallest wall) to the ring roots"
                            % (r_slot, a.smallest_wall))
    # Upside down or on end, a planet can sit CL off its plate and the carrier CL off its lip,
    # so P1/P2 move 2*CL towards the other stage. Keep a margin so the planets hang on the
    # carrier and never on the tooth ends of ring 1, sun 1, sun 2 or ring 2.
    if not a.old and gap < 2.0 * CL + 0.5:
        problems.append("stage gap %.2f mm is under planet + carrier end play %.2f mm + 0.5 mm, "
                        "so the planets would rest on tooth ends" % (gap, 2.0 * CL))
    for tag, s, p, m, k in (("stage 1", S1, P1, m1, "p1"), ("stage 2", S2, P2, m2, "p2")):
        g = 2.0 * pin_circle_radius * math.sin(math.pi / N) - 2.0 * tip_ext(p, m, k)
        if g <= 0:
            problems.append("%s planets collide" % tag)
    problems += screw_problems
    if problems:
        raise SystemExit("; ".join(problems))

    parts = {}
    joints = []

    # ---- ring 1
    zb = -(CL + TP + CL)              # bottom of the band under the bottom plate
    zl = zb - TL                      # bottom of ring 1 (lip)
    hulls = int_teeth_hulls(R1, m1, alpha, bl1, X["r1"], ring1_rot, z0, z1)
    hulls += sector_hulls(r1_root, R_out, z0, z1, 2 * R1)
    solid = solid_ring_teeth(R1, m1, alpha, bl1, X["r1"], ring1_rot, R_out, z0, z1)
    if not a.old:
        hulls += sector_hulls(r1_root, R_out, zb, z0, 96)
        hulls += sector_hulls(ring_lip_inner_radius, R_out, zl, zb, 96)
        solid = solid + solid_tube(R_out, r1_root, zb, z0, seg=360) + solid_tube(R_out, ring_lip_inner_radius, zl, zb, seg=360)
        if slot:
            # pocket wall round the bottom plate, stopping 0.5 mm under where P1 can sink to
            zw1 = z0 - 2.0 * CL - 0.5
            hulls += sector_hulls(r_slot, r1_root, zb, zw1, 96)
            solid = solid + solid_tube(r1_root + 0.01, r_slot, zb, zw1, seg=360)
    K = 0 if a.old else a.segments
    s_in, s_out = R_out, R_out + SLV_T
    r_eh = s_out + ear_sc.ear_hole              # ear screw circle
    r_ear = r_eh + ear_sc.ear_tip               # ear tip
    ze1 = zl + ear_sc.ear_t                     # ear top = sleeve bottom
    ear_t = [2.0 * math.pi * (k + 0.5) / K for k in range(K)]
    for t in ear_t:
        es, eh = tab(t, R_out - 1.0, r_ear, ear_sc.ear_w, zl, ze1)
        hulls.append(eh)
        solid = solid + es
        solid = solid - solid_tube(ear_sc.tap / 2.0, 0.0, zl - 1.0, ze1 + 1.0, r_eh * math.cos(t), r_eh * math.sin(t), seg=32)
    parts["ring1"] = Part("ring1", "plastic", solid, hulls)

    # ---- ring 2, with the outside groove for the sleeve lip
    zt = z3 + CL + TP + CL            # top of the band over the top plate
    tc = max(5.0, out_sc.thread + 1.0)          # ring 2's top over the top plate
    ztop = zt + (tc if slot else TL)
    zg0 = z3 + GROOVE_ABOVE_TEETH
    zg1 = zg0 + GRV_H
    if zg1 > zt - 0.5:
        raise SystemExit("no room for the groove")
    hulls = int_teeth_hulls(R2, m2, alpha, bl2, X["r2"], ring2_rot, z2, z3)
    hulls += sector_hulls(r2_root, R2_out, z2, z3, 2 * R2)
    solid = solid_ring_teeth(R2, m2, alpha, bl2, X["r2"], ring2_rot, R2_out, z2, z3)
    if not a.old:
        hulls += sector_hulls(r2_root, R2_out, z3, zg0, 96)
        hulls += sector_hulls(r2_root, grv_r, zg0, zg1, 96)
        if slot:
            # band, then the top over the carrier, and the pocket wall round the top plate
            # stopping 0.5 mm over where P2 can rise to
            zw2 = z3 + 2.0 * CL + 0.5
            hulls += sector_hulls(r2_root, R2_out, zg1, zt, 96)
            hulls += sector_hulls(ring_lip_inner_radius, R2_out, zt, ztop, 96) + sector_hulls(r_slot, r2_root, zw2, zt, 96)
            solid = (solid + solid_tube(R2_out, r2_root, z3, zt, seg=360) + solid_tube(R2_out, ring_lip_inner_radius, zt - 0.01, ztop, seg=360)
                     + solid_tube(r2_root + 0.01, r_slot, zw2, zt, seg=360))
        else:
            hulls += sector_hulls(r2_root, R2_out, zg1, zt, 96)
            hulls += sector_hulls(ring_lip_inner_radius, R2_out, zt, ztop, 96)
            solid = solid + solid_tube(R2_out, r2_root, z3, zt, seg=360) + solid_tube(R2_out, ring_lip_inner_radius, zt, ztop, seg=360)
        solid = solid - (solid_tube(R_out + 1.0, grv_r, zg0, zg1, seg=360))
    else:
        zl, ztop = z0 - CL - TP, z3 + CL + TP
    out_t, r_o = [], 0.5 * (ring_lip_inner_radius + R2_out)
    if slot:
        # output holes: blind, tapped, in the top face between its inner and outer radius
        out_t = [2.0 * math.pi * (k + 0.5) / N_OUT for k in range(N_OUT)]
        for t in out_t:
            solid = solid - solid_tube(out_sc.tap / 2.0, 0.0, ztop - out_sc.thread, ztop + 1.0,
                                       r_o * math.cos(t), r_o * math.sin(t), seg=32)
    parts["ring2"] = Part("ring2", "plastic", solid, hulls)

    # ---- sleeve segments
    gap_a = SEGMENT_GAP / 2.0 / R_out     # half the gap between segments, as an angle
    sleeve_lip_inner_radius = grv_r + SLV_CLR
    for k in range(K):
        a0 = 2.0 * math.pi * k / K + gap_a
        span = 2.0 * math.pi / K - 2.0 * gap_a
        nseg = max(8, int(64 / K) * 2)
        hulls = sector_hulls(s_in, s_out, ze1, ztop, nseg, a0, span)
        hulls += sector_hulls(sleeve_lip_inner_radius, s_in, zg0 + LIP_AX, zg1 - LIP_AX, nseg, a0, span)
        tube = solid_tube(s_out, s_in, ze1, ztop, seg=360) + solid_tube(s_in + 0.01, sleeve_lip_inner_radius, zg0 + LIP_AX, zg1 - LIP_AX, seg=360)
        # keep only the wedge a0 .. a0 + span
        rw = s_out * 2.0
        wpts = [(0.0, 0.0)] + [polar(a0 + span * j / 32.0, rw) for j in range(33)]
        w = CrossSection([wpts]).extrude(ztop - zl + 2.0).translate([0, 0, zl - 1.0])
        seg_solid = tube ^ w
        t = ear_t[k]
        fs, fh = tab(t, s_out - 0.01, r_ear, ear_sc.ear_w, ze1, ze1 + ear_sc.foot_t)   # foot on the ear
        hulls.append(fh)
        seg_solid = seg_solid + fs
        seg_solid = seg_solid - solid_tube(ear_sc.clr / 2.0, 0.0, ze1 - 1.0, ze1 + ear_sc.foot_t + 1.0,
                                           r_eh * math.cos(t), r_eh * math.sin(t), seg=32)
        parts["sleeve%d" % k] = Part("sleeve%d" % k, "plastic", seg_solid, hulls)
        joints.append(("sleeve%d" % k, "ring1"))

    # ---- carrier: plates + pins, one solid
    zp0, zp1 = z0 - CL - TP, z0 - CL
    zq0, zq1 = z3 + CL, z3 + CL + TP
    centers = [(pin_circle_radius * math.cos(f), pin_circle_radius * math.sin(f)) for f in phis]
    hulls = sector_hulls(plate_in, plate_out, zp0, zp1, 96) + sector_hulls(plate_in, plate_out, zq0, zq1, 96)
    cyls = [cyl(pr, cx, cy, zp0, zq1) for cx, cy in centers]
    solid = solid_tube(plate_out, plate_in, zp0, zp1, seg=360) + solid_tube(plate_out, plate_in, zq0, zq1, seg=360)
    for cx, cy in centers:
        solid = solid + solid_tube(pr, 0.0, zp0, zq1, cx, cy, seg=48)
    parts["carrier"] = Part("carrier", "plastic", solid, hulls, cyls)
    # (the pins are brass in the calc; one material per body here, so the
    # carrier mass is a little low. Only matters for inertia.)

    # ---- planets and linings
    for i, (cx, cy) in enumerate(centers):
        hulls = ext_teeth_hulls(P1, m1, alpha, bl1, X["p1"], HA["p1"], p1_rot[i], cx, cy, z0, z1)
        hulls += sector_hulls(bore, root_ext(P1, m1, "p1"), z0, z1, 24, cx=cx, cy=cy)
        hulls += sector_hulls(bore, axle_r, z1, z2, 24, cx=cx, cy=cy)
        hulls += ext_teeth_hulls(P2, m2, alpha, bl2, X["p2"], HA["p2"], p2_rot[i], cx, cy, z2, z3)
        hulls += sector_hulls(bore, root_ext(P2, m2, "p2"), z2, z3, 24, cx=cx, cy=cy)
        solid = (solid_gear(P1, m1, alpha, bl1, X["p1"], HA["p1"], p1_rot[i], cx, cy, z0, z1)
                 + solid_tube(axle_r, 0.0, z1 - 0.01, z2 + 0.01, cx, cy)
                 + solid_gear(P2, m2, alpha, bl2, X["p2"], HA["p2"], p2_rot[i], cx, cy, z2, z3))
        solid = solid - solid_tube(bore, 0.0, z0 - 1.0, z3 + 1.0, cx, cy, seg=64)
        parts["planet%d" % i] = Part("planet%d" % i, "plastic", solid, hulls)
        if a.lining > 0:
            parts["lining%d" % i] = Part("lining%d" % i, "brass",
                                         solid_tube(bore, pin_bore, z0, z3, cx, cy, seg=64),
                                         sector_hulls(pin_bore, bore, z0, z3, 24, cx=cx, cy=cy))
            joints.append(("lining%d" % i, "planet%d" % i))

    # ---- suns, sun 2 pin and cap
    hulls = ext_teeth_hulls(S1, m1, alpha, bl1, X["s1"], HA["s1"], 0.0, 0, 0, z0, z1)
    hulls += sector_hulls(0.0, rs1, z0, z1, 48)
    # hub: top CL under sun 2, as the cap is over it, and a land round the pin
    # BEVEL high (its 45 degree bevel left out) that sun 2 rests on when it drops
    hub_top = max(z1, z2 - CL)
    land_r = max(sp, min(sb + LAND, hub_r - BEVEL - 0.5))
    hulls += sector_hulls(0.0, hub_r, z1 - 0.01, hub_top, 48)
    solid = (solid_gear(S1, m1, alpha, bl1, X["s1"], HA["s1"], 0.0, 0, 0, z0, z1)
             + solid_tube(hub_r, 0.0, z1 - 0.01, hub_top, seg=96))
    if land_r > sp and hub_top > z1:
        hulls += sector_hulls(0.0, land_r, hub_top - 0.01, hub_top + BEVEL, 24)
        solid = solid + solid_tube(land_r, 0.0, hub_top - 0.01, hub_top + BEVEL, seg=96)
    solid = solid - solid_tube(sp, 0.0, z1 / 2.0, z2 + 1.0, seg=48)     # press fit hole
    parts["sun1"] = Part("sun1", "plastic", solid, hulls)

    hulls = ext_teeth_hulls(S2, m2, alpha, bl2, X["s2"], HA["s2"], sun2_rot, 0, 0, z2, z3)
    hulls += sector_hulls(sb, rs2, z2, z3, 24)
    solid = solid_gear(S2, m2, alpha, bl2, X["s2"], HA["s2"], sun2_rot, 0, 0, z2, z3)
    solid = solid - solid_tube(sb, 0.0, z2 - 1.0, z3 + 1.0, seg=48)
    parts["sun2"] = Part("sun2", "plastic", solid, hulls)

    parts["sun2_pin"] = Part("sun2_pin", "brass", solid_tube(sp, 0.0, z1 / 2.0, zq1, seg=48),
                             cyls=[cyl(sp, 0, 0, z1 / 2.0, zq1)])
    joints.append(("sun2_pin", "sun1"))
    parts["sun2_cap"] = Part("sun2_cap", "plastic", solid_tube(cap_r, sp, zq0, zq1, seg=96),
                             sector_hulls(sp, cap_r, zq0, zq1, 24))
    joints.append(("sun2_cap", "sun2_pin"))

    # ---- screws (STL only), sized for ring 2 stuck: down through each sleeve foot into
    # its ring 1 ear (a longer one runs on through the ear into a housing). Pan heads.
    # The output holes take the load's own screws (same size), not drawn.
    screws = []
    zf = ze1 + ear_sc.foot_t
    for j, t in enumerate(ear_t):
        cx, cy = r_eh * math.cos(t), r_eh * math.sin(t)
        sh = solid_tube(ear_sc.d / 2.0, 0.0, zl, zf, cx, cy, seg=32)
        hd = solid_tube(ear_sc.dk / 2.0, 0.0, zf, zf + ear_sc.k, cx, cy, seg=32)
        screws.append(("screw%d" % j, sh + hd))

    info = {"S1": S1, "P1": P1, "S2": S2, "P2": P2, "N": N, "R1": R1, "R2": R2,
            "m1": m1, "m2": m2, "pin_circle_radius": pin_circle_radius, "R_out": R_out, "z": (zl, z0, z1, z2, z3, ztop),
            "ratio": ratio,
            "k": {"s1": -P1 / float(S1), "r1": P1 / float(R1), "s2": -P2 / float(S2), "r2": P2 / float(R2)},
            "pin": a.pin, "lining": a.lining, "sun2_pin": a.sun2_pin, "segments": K,
            "ears": (ear_t, r_eh, r_ear, zl, ze1), "groove": (zg0, zg1), "phis": phis,
            "hold": "slot" if slot else "lips", "r_slot": r_slot if slot else None,
            "wall": wall, "screws": (ear_sc.name, out_sc.name) if housed else None, "out_holes": (out_t, r_o), "screw_report": screw_report,
            "torque": {"r1": T_r1, "r2": T_r2}}
    return parts, joints, screws, info


def add_args(ap):
    ap.add_argument("--s1", type=int, default=12, help="sun 1 teeth")
    ap.add_argument("--p1", type=int, default=8, help="planet gear 1 teeth")
    ap.add_argument("--s2", type=int, default=22, help="sun 2 teeth")
    ap.add_argument("--p2", type=int, default=14, help="planet gear 2 teeth")
    ap.add_argument("--n", type=int, default=4, help="planets")
    ap.add_argument("--m1", type=float, default=2.0, help="stage 1 module, mm")
    ap.add_argument("--h1", type=float, default=8.0, help="stage 1 face width, mm")
    ap.add_argument("--h2", type=float, default=8.0, help="stage 2 face width, mm")
    ap.add_argument("--gap", type=float, default=2.0,
                    help="axle between P1 and P2, mm (over planet + carrier end play, 1 mm, "
                         "so planet tooth ends never rest on the other stage's teeth)")
    ap.add_argument("--pin", type=float, default=2.0, help="carrier pin, mm")
    ap.add_argument("--lining", type=float, default=0.5, help="lining wall, mm (0 = none)")
    ap.add_argument("--sun2-pin", type=float, default=2.0, help="sun 2 pin, mm")
    ap.add_argument("--wall", type=float, default=3.0,
                    help="ring wall past the root, mm (raised if the groove or top screws need more)")
    ap.add_argument("--tout", type=float, default=5.0,
                    help="output torque, N*m: ring 2 stuck at it sizes the screws")
    ap.add_argument("--smallest-wall", type=float, default=0.8,
                    help="thinnest wall your printer or CNC makes reliably, mm (0.4 mm nozzle: 2 lines)")
    ap.add_argument("--screw-edge", type=float, default=2.0,
                    help="least material between a screw hole and an edge or the next hole, mm")
    ap.add_argument("--sf", type=float, default=1.5, help="target safety factor for the screws")
    ap.add_argument("--plastic-yield", type=float, default=46.2,
                    help="printed part yield, MPa (PETG), for the screws' bearing")
    ap.add_argument("--segments", type=int, default=4, help="sleeve segments")
    ap.add_argument("--alpha", type=float, default=20.0, help="pressure angle, deg")
    ap.add_argument("--backlash", type=float, default=0.25,
                    help="backlash, modules (0.25: printable, and tighter jams spur meshes in Bullet)")
    ap.add_argument("--old", action="store_true",
                    help="layout as on main before this change: no sleeve, no ring lips or bands "
                         "(for checking that the test catches parts coming loose)")
    ap.add_argument("--mode", choices=["s1-r1-r2", "r1-r2-s2", "other"], default="s1-r1-r2",
                    help="in-held-out members: s1-r1-r2 = sun 1 in, ring 1 held, ring 2 out")
    ap.add_argument("--hold", choices=["slot", "lips"], default="slot",
                    help="carrier hold: slot = each plate rim in a pocket (ring 1 bottom, ring 2 top; "
                         "s1-r1-r2 only), lips = between ring 1's lip and ring 2's lip")
    ap.add_argument("--slot-play", type=float, default=0.3,
                    help="carrier pocket, radial play each side, mm (raise for looser prints)")
    ap.add_argument("--xs1", type=float, default=0.0)
    ap.add_argument("--xp1", type=float, default=0.0)
    ap.add_argument("--xp2", type=float, default=0.0)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    add_args(ap)
    ap.add_argument("--out", default="split_ring_parts_out", help="output folder")
    a = ap.parse_args()
    parts, joints, screws, info = build(a)
    os.makedirs(a.out, exist_ok=True)
    print("S1=%d P1=%d S2=%d P2=%d N=%d  m1 %.3f mm m2 %.3f mm  OD %.2f mm  ratio 1/%.2f"
          % (info["S1"], info["P1"], info["S2"], info["P2"], info["N"], info["m1"], info["m2"],
             2 * info["R_out"] + 2 * SLV_T, 1.0 / info["ratio"]))
    for name, p in parts.items():
        mass, com, _, vol = mass_props(p.solid, DENSITY[p.material])
        write_stl(os.path.join(a.out, name + ".stl"), name, p.solid)
        print("  %-10s %-7s %8.1f mm^3 %7.2f g  %4d collision pieces"
              % (name, p.material, vol, mass * 1000, len(p.hulls) + len(p.cyls)))
    for name, s in screws:
        write_stl(os.path.join(a.out, name + ".stl"), name, s)
    for line in info["screw_report"]:
        print(line)
    print("fixed together:", ", ".join("%s in %s" % j for j in joints))
    print("wrote %d parts and %d screws to %s" % (len(parts), len(screws), a.out))


if __name__ == "__main__":
    main()
