# TODO: the spin (friction) test is the only reason this Bullet script is kept;
# the hold and flip tests run in split_ring_genesis.py, about 2x faster. Genesis
# has friction too, so if this test needs a rewrite or a big change, port it to
# Genesis instead and drop Bullet.
"""
split_ring_physics.py - drop the split ring gearbox parts (split_ring_parts.py)
into Bullet and check two things:

  hold: ring 1 is held and turned through roll, pitch and yaw (and a tumble),
        everything else is free with low friction and gravity on. Pass = no
        part leaves its place: center within 1.5 mm axially and 1.0 mm
        radially of where it belongs (planets may orbit and every gear may
        spin), and tilted under 5 deg.
  spin: ring 1 held still, sun 1 turned by a motor at a set speed, ring 2
        free (no load), with the axis up, sideways, upside down and with no
        gravity. Adds up friction power (friction force . slip speed) at every
        contact, by part pair, so the drag of the sleeve and lip faces can be
        told apart from the gear meshes and pins. Also prints the motor torque
        and the ratio measured from ring 2's turn.

Sun 1 is the driving gear. --sun shaft (default) puts it on a motor shaft:
it can only turn about the axis, like on a motor. --sun free lets it go too;
it then drops out of the bottom when pointed down, taking sun 2 with it
(expected: nothing but the motor holds it).

ASCII only. Needs numpy, manifold3d and pybullet:
  pip install numpy manifold3d pybullet
Units inside the sim: mm, kg, s (gravity 9810 mm/s^2).

Examples:
  python3 split_ring_physics.py                       # default design, both tests
  python3 split_ring_physics.py --gui --test hold     # watch it
  python3 split_ring_physics.py --s1 12 --p1 8 --s2 22 --p2 14 --n 4 --m1 2 --mu 0.05
"""

import argparse
import math
import os
import tempfile
import time

import numpy as np

import split_ring_parts as SP

G = 9810.0           # mm / s^2
NMM = 1e3            # kg mm^2 / s^2 per N mm


def pb():
    try:
        import pybullet
    except ImportError:
        raise SystemExit("needs pybullet: pip install pybullet")
    return pybullet


def write_obj(path, hulls):
    """One object per convex piece. Bullet makes a compound of convex hulls,
    one per object (faces are only there so the loader keeps the points)."""
    with open(path, "w") as f:
        vi = 1
        for k, h in enumerate(hulls):
            f.write("o h%d\n" % k)
            for x, y, z in h:
                f.write("v %.6f %.6f %.6f\n" % (x, y, z))
            for i in range(len(h) - 2):
                f.write("f %d %d %d\n" % (vi, vi + i + 1, vi + i + 2))
            vi += len(h)


COLOR = {"ring1": (0.6, 0.6, 0.65), "ring2_top": (0.2, 0.75, 0.85), "ring2": (0.3, 0.5, 0.9), "carrier": (0.95, 0.6, 0.2),
         "planet": (0.3, 0.8, 0.4), "sun1": (0.9, 0.3, 0.3), "sun2": (0.7, 0.4, 0.9)}


def color_of(n, alpha):
    for k, c in COLOR.items():
        if n.startswith(k):
            return list(c) + [alpha]
    return [0.7, 0.7, 0.9, alpha]


def write_mesh_obj(path, meshes):
    """Plain triangle mesh OBJ (for drawing only)."""
    with open(path, "w") as f:
        vi = 1
        for v, t in meshes:
            for x, y, z in v:
                f.write("v %.5f %.5f %.5f\n" % (x, y, z))
            for a, b, c in t:
                f.write("f %d %d %d\n" % (a + vi, b + vi, c + vi))
            vi += len(v)


class Sim:
    def __init__(self, a, parts, joints, info):
        self.p = P = pb()
        self.a, self.parts, self.info = a, parts, info
        self.cid = P.connect(P.GUI if a.gui else P.DIRECT)
        P.setGravity(0, 0, -G)
        P.setPhysicsEngineParameter(fixedTimeStep=a.dt, numSolverIterations=a.iters,
                                    deterministicOverlappingPairs=1)
        self.tmp = tempfile.mkdtemp(prefix="srp_")
        self.mp = {}
        for n, part in parts.items():
            self.mp[n] = SP.mass_props(part.solid, SP.DENSITY[part.material])
        # Parts pressed or screwed together move as one rigid body. (Bullet's
        # fixed joints are soft: under a quick turn a screwed sleeve lagged
        # ring 1 by several mm and let ring 2 out, which a real screw won't.)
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
        self.shape = {r: self.make_shape(ms, self.gp[r][1]) for r, ms in self.members.items()}
        self.cloud = {r: self.make_cloud(ms, self.gp[r][1]) for r, ms in self.members.items() if len(ms) > 1}
        self.vis = {r: (self.make_visual(ms, self.gp[r][1]) if a.gui else -1) for r, ms in self.members.items()}
        self.rb = {}                      # group root -> (body, link)
        # ring 1 is the base; on a shaft sun 1 is its link 0 (revolute about z)
        m_r, c_r, I_r = self.gp["ring1"]
        if a.sun == "shaft":
            m_s, c_s, I_s = self.gp["sun1"]
            b = P.createMultiBody(m_r, self.shape["ring1"], self.vis["ring1"], list(c_r), [0, 0, 0, 1],
                                  linkMasses=[m_s], linkCollisionShapeIndices=[self.shape["sun1"]],
                                  linkVisualShapeIndices=[self.vis["sun1"]], linkPositions=[list(c_s - c_r)],
                                  linkOrientations=[[0, 0, 0, 1]], linkInertialFramePositions=[[0, 0, 0]],
                                  linkInertialFrameOrientations=[[0, 0, 0, 1]], linkParentIndices=[0],
                                  linkJointTypes=[P.JOINT_REVOLUTE], linkJointAxis=[[0, 0, 1]])
            P.changeDynamics(b, 0, localInertiaDiagonal=list(np.diag(I_s)))
            P.setJointMotorControl2(b, 0, P.VELOCITY_CONTROL, force=0)
            self.rb["sun1"] = (b, 0)
        else:
            b = P.createMultiBody(m_r, self.shape["ring1"], self.vis["ring1"], list(c_r), [0, 0, 0, 1])
        P.changeDynamics(b, -1, localInertiaDiagonal=list(np.diag(I_r)))
        self.rb["ring1"] = (b, -1)
        for r in self.members:
            if r in self.rb:
                continue
            m, c, I = self.gp[r]
            bb = P.createMultiBody(m, self.shape[r], self.vis[r], list(c), [0, 0, 0, 1])
            P.changeDynamics(bb, -1, localInertiaDiagonal=list(np.diag(I)))
            self.rb[r] = (bb, -1)
        for r, (bb, li) in self.rb.items():
            P.changeDynamics(bb, li, lateralFriction=a.mu, spinningFriction=0, rollingFriction=0,
                             restitution=0, linearDamping=0, angularDamping=0,
                             collisionMargin=a.margin,
                             activationState=P.ACTIVATION_STATE_DISABLE_SLEEPING)
        self.body = {n: self.rb[self.root[n]] for n in parts}
        self.rbname = {v: k for k, v in self.rb.items()}
        if a.sun == "shaft":                # same multibody: no self contacts anyway
            P.setCollisionFilterPair(b, b, -1, 0, 0)
        # hold ring 1 to the world
        self.pivot = np.array([0.0, 0.0, 0.5 * (info["z"][0] + info["z"][5])])
        self.hold = P.createConstraint(b, -1, -1, -1, P.JOINT_FIXED, [0, 0, 0], [0, 0, 0], list(c_r))
        P.changeConstraint(self.hold, maxForce=a.hold_force)
        self.set_ring1([0, 0, 0, 1])
        if a.gui:                         # frame the gearbox (the sim is in mm, so the
            od = 2.0 * (info["R_out"] + SP.SLV_T)  # default camera is far too close)
            P.configureDebugVisualizer(P.COV_ENABLE_GUI, 0)
            P.resetDebugVisualizerCamera(cameraDistance=1.6 * od, cameraYaw=30, cameraPitch=-25,
                                         cameraTargetPosition=list(self.pivot))

    def group_props(self, ms):
        """Mass, center and inertia (diagonal kept) of parts joined as one body."""
        m = sum(self.mp[n][0] for n in ms)
        c = sum(self.mp[n][0] * self.mp[n][1] for n in ms) / m
        I = np.zeros((3, 3))
        for n in ms:
            mi, ci, Ii, _ = self.mp[n]
            d = ci - c
            I += Ii + mi * (d.dot(d) * np.eye(3) - np.outer(d, d))
        return m, c, I

    def make_shape(self, ms, c):
        P = self.p
        types, radii, lengths, files, scales, pos = [], [], [], [], [], []
        hulls = [h - c for n in ms for h in self.parts[n].hulls]
        if hulls:
            path = os.path.join(self.tmp, ms[0] + ".obj")
            write_obj(path, hulls)
            types.append(P.GEOM_MESH)
            radii.append(0)
            lengths.append(0)
            files.append(path)
            scales.append([1, 1, 1])
            pos.append([0, 0, 0])
        for n in ms:
            for cy in self.parts[n].cyls:
                types.append(P.GEOM_CYLINDER)
                radii.append(cy["r"])
                lengths.append(cy["h"])
                files.append("")
                scales.append([1, 1, 1])
                pos.append(list(np.array(cy["c"]) - c))
        return P.createCollisionShapeArray(types, radii=radii, lengths=lengths, fileNames=files,
                                           meshScales=scales, collisionFramePositions=pos)

    def make_visual(self, ms, c):
        """See-through drawing of a body, from the parts' printable solids."""
        meshes = []
        for n in ms:
            mm = self.parts[n].solid.to_mesh()
            v = np.asarray(mm.vert_properties)[:, :3].astype(float) - c
            meshes.append((v, np.asarray(mm.tri_verts).astype(int)))
        path = os.path.join(self.tmp, ms[0] + "_vis.obj")
        write_mesh_obj(path, meshes)
        return self.p.createVisualShape(self.p.GEOM_MESH, fileName=path, meshScale=[1, 1, 1],
                                        rgbaColor=color_of(ms[0], self.a.opacity))

    def make_cloud(self, ms, c):
        """Surface points of each part in a joined body, in the body frame, to
        tell which part a contact point is on (nearest point wins)."""
        pts, who = [], []
        for k, n in enumerate(ms):
            q = [np.asarray(h) for h in self.parts[n].hulls]
            for cy in self.parts[n].cyls:
                t = np.linspace(0, 2 * math.pi, 48, endpoint=False)
                for zz in np.linspace(-cy["h"] / 2, cy["h"] / 2, 9):
                    q.append(np.stack([cy["r"] * np.cos(t), cy["r"] * np.sin(t), np.full_like(t, zz)], 1)
                             + np.array(cy["c"]))
            q = np.concatenate(q) - c
            pts.append(q)
            who.append(np.full(len(q), k))
        return ms, np.concatenate(pts), np.concatenate(who)

    def part_at(self, b, li, x):
        """Name of the part of body (b, li) nearest world point x."""
        r = self.rbname[(b, li)]
        if r not in self.cloud:
            return r
        ms, pts, who = self.cloud[r]
        if li < 0:
            xb, qb = self.p.getBasePositionAndOrientation(b)
        else:
            st = self.p.getLinkState(b, li, computeForwardKinematics=1)
            xb, qb = st[4], st[5]
        R = np.array(self.p.getMatrixFromQuaternion(qb)).reshape(3, 3)
        xl = R.T.dot(np.asarray(x) - np.asarray(xb))
        return ms[int(who[np.argmin(((pts - xl) ** 2).sum(1))])]

    def pose(self, n):
        """Center of mass of part n (world) and its orientation."""
        P = self.p
        b, li = self.body[n]
        if li < 0:
            x, q = P.getBasePositionAndOrientation(b)
        else:
            s = P.getLinkState(b, li, computeForwardKinematics=1)
            x, q = s[0], s[1]
        d = self.mp[n][1] - self.gp[self.root[n]][1]
        R = np.array(P.getMatrixFromQuaternion(q)).reshape(3, 3)
        return np.array(x) + R.dot(d), q

    def set_ring1(self, q):
        """Turn ring 1 to orientation q about the pivot."""
        P = self.p
        c_r = self.gp["ring1"][1]
        R = np.array(P.getMatrixFromQuaternion(q)).reshape(3, 3)
        x = R.dot(c_r - self.pivot) + self.pivot
        P.changeConstraint(self.hold, jointChildPivot=list(x), jointChildFrameOrientation=list(q),
                           maxForce=self.a.hold_force)

    def ring1_frame(self):
        x, q = self.pose("ring1")
        R = np.array(self.p.getMatrixFromQuaternion(q)).reshape(3, 3)
        return x, q, R

    def where(self):
        """Every part's center in ring 1's frame (assembly coordinates) and its tilt."""
        x1, q1, R1 = self.ring1_frame()
        c1 = self.mp["ring1"][1]
        out = {}
        for n in self.parts:
            x, q = self.pose(n)
            xa = R1.T.dot(x - x1) + c1
            Rn = np.array(self.p.getMatrixFromQuaternion(q)).reshape(3, 3)
            zr = R1.T.dot(Rn[:, 2])
            out[n] = (xa, math.degrees(math.acos(max(-1.0, min(1.0, zr[2])))))
        return out

    def close(self):
        self.p.disconnect(self.cid)


# ------------------------------------------------------------ hold test

def quat_axis(axis, ang):
    s = math.sin(ang / 2.0)
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(ang / 2.0)]


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


def ease(u):
    """0..1 with zero speed at both ends."""
    u = min(1.0, max(0.0, u))
    return u * u * (3.0 - 2.0 * u)


def schedule(T):
    """(name, duration, f(u) -> quaternion) phases. Each turn eases in and out."""
    X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    side = quat_axis(X, math.pi / 2)
    tau = 2.0 * math.pi
    return [
        ("settle", 0.3, lambda u: [0, 0, 0, 1]),
        ("roll 360", T, lambda u: quat_axis(X, tau * ease(u))),
        ("pitch 360", T, lambda u: quat_axis(Y, tau * ease(u))),
        ("yaw 360", T, lambda u: quat_axis(Z, tau * ease(u))),
        ("tip on side", T / 4, lambda u: quat_axis(X, math.pi / 2 * ease(u))),
        ("yaw 360 on side", T, lambda u: qmul(side, quat_axis(Z, tau * ease(u)))),
        ("tumble", 2 * T, lambda u: qmul(side, qmul(quat_axis(X, tau * ease(u)),
                                                    qmul(quat_axis(Y, 0.7 * tau * ease(u)),
                                                         quat_axis(Z, 0.4 * tau * ease(u)))))),
    ]


def flip_schedule(a):
    """Turn upside down slowly, then stay there. The hold sequence never stays
    upside down, so a part held only by shallow tooth-end overlaps can ride
    through it; this one gives it time to drop out."""
    X = (1, 0, 0)
    return [
        ("settle", 0.3, lambda u: [0, 0, 0, 1]),
        ("flip 180", a.turn * 0.75, lambda u: quat_axis(X, math.pi * ease(u))),
        ("upside down", a.dwell, lambda u: quat_axis(X, math.pi)),
    ]


def run_hold(a, parts, joints, info, sched=None):
    sim = Sim(a, parts, joints, info)
    P = sim.p
    nom = sim.where()
    pin_circle_radius = info["pin_circle_radius"]
    exempt = set() if a.sun == "shaft" else {"sun1", "sun2", "sun2_pin", "sun2_cap"}
    worst = {n: [0.0, 0.0, 0.0] for n in parts}    # dz, dr, tilt
    when = {n: "" for n in parts}
    first = {n: "" for n in parts}
    t0 = time.time()
    steps = 0
    for name, dur, f in (sched or schedule(a.turn)):
        n_steps = int(round(dur / a.dt))
        for i in range(n_steps):
            sim.set_ring1(f((i + 1) / float(n_steps)))
            P.stepSimulation()
            steps += 1
            if a.gui:
                time.sleep(a.dt)
            if i % 20 == 0 or i == n_steps - 1:
                w = sim.where()
                for n, (xa, tilt) in w.items():
                    x0 = nom[n][0]
                    dz = abs(xa[2] - x0[2])
                    if n.startswith("planet") or n.startswith("lining"):
                        dr = abs(math.hypot(xa[0], xa[1]) - pin_circle_radius)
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
        print("  %-16s done (%.1f s sim, %.0f s wall)" % (name, steps * a.dt, time.time() - t0))
    sim.close()
    ok = True
    print("\nworst over the run (from where each part started):")
    print("  %-10s %8s %8s %8s  %-16s %-16s" % ("part", "dz mm", "dr mm", "tilt deg", "worst during", "first loose"))
    for n in parts:
        dz, dr, tl = worst[n]
        bad = dz > 1.5 or dr > 1.0 or tl > 5.0
        tag = "exempt" if n in exempt else ("FAIL" if bad else "ok")
        if bad and n not in exempt:
            ok = False
        print("  %-10s %8.3f %8.3f %8.2f  %-16s %-16s %s" % (n, dz, dr, tl, when[n], first[n] or "-", tag))
    print("\n%s test: %s" % ("flip" if sched else "hold", "PASS" if ok else "FAIL"))
    return ok


# ------------------------------------------------------------ spin test
# TODO: port to Genesis on the next rewrite or big change (see the top of this file).

def group(n):
    if n.startswith("sleeve"):
        return "sleeve"
    for k in ("planet", "lining"):
        if n.startswith(k):
            return k
    return n


def run_spin(a, parts, joints, info, tilt_deg, gravity=True):
    """Spin sun 1 at a set speed and add up the friction power at every
    contact, by part pair: power = friction force . slip velocity."""
    if a.sun != "shaft":
        raise SystemExit("spin test needs --sun shaft")
    sim = Sim(a, parts, joints, info)
    P = sim.p
    if not gravity:
        P.setGravity(0, 0, 0)
    q = quat_axis((1, 0, 0), math.radians(tilt_deg))
    n_tip = int(0.3 / a.dt)
    for i in range(n_tip):
        sim.set_ring1(quat_axis((1, 0, 0), math.radians(tilt_deg) * ease((i + 1) / float(n_tip))))
        P.stepSimulation()
    for _ in range(int(0.1 / a.dt)):
        sim.set_ring1(q)
        P.stepSimulation()
    b = sim.body["sun1"][0]
    w_in = a.rpm * 2.0 * math.pi / 60.0
    P.setJointMotorControl2(b, 0, P.VELOCITY_CONTROL, targetVelocity=w_in, force=a.max_torque * NMM)

    def vel(bb, li, x):
        if li < 0:
            c, _ = P.getBasePositionAndOrientation(bb)
            v, w = P.getBaseVelocity(bb)
        else:
            st = P.getLinkState(bb, li, computeLinkVelocity=1, computeForwardKinematics=1)
            c, v, w = st[0], st[6], st[7]
        return np.array(v) + np.cross(np.array(w), np.array(x) - np.array(c))

    def ring2_angle():
        x1, q1, R1 = sim.ring1_frame()
        _, q2 = sim.pose("ring2")
        R2 = np.array(P.getMatrixFromQuaternion(q2)).reshape(3, 3)
        Rr = R1.T.dot(R2)
        return math.atan2(Rr[1, 0], Rr[0, 0])

    for _ in range(int(a.warm / a.dt)):
        P.stepSimulation()
    tq = []
    loss = {}
    a_s0 = P.getJointState(b, 0)[0]
    unwrap, last = 0.0, ring2_angle()
    meas = int(a.meas / a.dt)
    every = 5
    for i in range(meas):
        P.stepSimulation()
        tq.append(P.getJointState(b, 0)[3])
        if i % every:
            continue
        r = ring2_angle()
        unwrap += (r - last + math.pi) % (2 * math.pi) - math.pi
        last = r
        for c in P.getContactPoints():
            if (c[1], c[3]) not in sim.rbname or (c[2], c[4]) not in sim.rbname:
                continue
            na, nb = sim.part_at(c[1], c[3], c[5]), sim.part_at(c[2], c[4], c[6])
            x = np.array(c[5])
            slip = vel(c[1], c[3], x) - vel(c[2], c[4], x)
            nrm = np.array(c[7])
            slip = slip - slip.dot(nrm) * nrm
            f = c[10] * np.array(c[11]) + c[12] * np.array(c[13])
            pw = abs(f.dot(slip))           # kg mm^2 / s^3
            key = " / ".join(sorted((group(na), group(nb))))
            loss[key] = loss.get(key, 0.0) + pw * every
    ds = P.getJointState(b, 0)[0] - a_s0
    sim.close()
    tq = np.array(tq) / NMM
    # power to mW: kg mm^2/s^3 = 1e-6 W = 1e-3 mW
    loss = {k: v / meas * 1e-3 for k, v in loss.items()}
    return {"mean": float(tq.mean()), "ratio": unwrap / ds if ds else float("nan"),
            "loss": loss, "w": w_in}


HOLDER = ("carrier / ring1", "carrier / ring2", "ring2 / sleeve", "carrier / sun1", "carrier / sun2",
          "carrier / sun2_cap", "ring2 / sun2_cap")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    SP.add_args(ap)
    ap.add_argument("--test", choices=["hold", "flip", "spin", "both"], default="both")
    ap.add_argument("--sun", choices=["shaft", "free"], default="shaft",
                    help="shaft: sun 1 can only turn about the axis (on a motor); free: loose")
    ap.add_argument("--mu", type=float, default=0.05, help="friction at every contact")
    ap.add_argument("--turn", type=float, default=4.0, help="seconds per 360 deg turn of ring 1")
    ap.add_argument("--dwell", type=float, default=2.0, help="flip test: seconds upside down")
    ap.add_argument("--dt", type=float, default=1.0 / 1000.0, help="time step, s")
    ap.add_argument("--iters", type=int, default=100, help="solver iterations per step")
    ap.add_argument("--margin", type=float, default=0.01, help="collision margin, mm")
    ap.add_argument("--hold-force", type=float, default=1e7, help="joint force limit, kg mm/s^2")
    ap.add_argument("--rpm", type=float, default=60.0, help="spin test: sun 1 speed")
    ap.add_argument("--max-torque", type=float, default=1000.0, help="spin test: motor limit, N mm")
    ap.add_argument("--warm", type=float, default=0.5, help="spin test: spin-up, s")
    ap.add_argument("--meas", type=float, default=1.0, help="spin test: measuring time, s")
    ap.add_argument("--gui", action="store_true", help="show the Bullet window")
    ap.add_argument("--opacity", type=float, default=0.4, help="--gui: part opacity, 0..1")
    a = ap.parse_args()

    parts, joints, _, info = SP.build(a)
    print("S1=%d P1=%d S2=%d P2=%d N=%d  m1 %.3f mm  OD %.1f mm  ratio 1/%.2f  mu %.3f  sun 1 %s"
          % (info["S1"], info["P1"], info["S2"], info["P2"], info["N"], info["m1"],
             2 * (info["R_out"] + SP.SLV_T), 1.0 / info["ratio"], a.mu, a.sun))
    ok = True
    if a.test in ("hold", "both"):
        print("\nhold test: ring 1 turns 360 deg in %.1f s per move" % a.turn)
        ok = run_hold(a, parts, joints, info) and ok
    if a.test == "flip":
        print("\nflip test: ring 1 turns upside down in %.1f s, then stays %.1f s" % (a.turn * 0.75, a.dwell))
        ok = run_hold(a, parts, joints, info, flip_schedule(a)) and ok
    if a.test in ("spin", "both"):
        print("\nspin test: sun 1 at %.0f rpm, ring 2 free, ring 1 held" % a.rpm)
        print("  friction loss in mW (and as drag torque at sun 1, mNm), by contact:")
        for label, tilt, grav in (("no gravity", 0, False), ("up", 0, True),
                                  ("sideways", 90, True), ("upside down", 180, True)):
            r = run_spin(a, parts, joints, info, tilt, grav)
            tot = sum(r["loss"].values())
            hold = sum(v for k, v in r["loss"].items() if k in HOLDER)
            print("\n  ring 1 axis %s: motor torque %.3f mNm, ratio %.5f (expected %.5f)"
                  % (label, r["mean"], r["ratio"], info["ratio"]))
            print("    all contacts %.3f mW (%.3f mNm); holder and lip contacts %.3f mW (%.3f mNm, %.0f%%)"
                  % (tot, tot / r["w"], hold, hold / r["w"], 100.0 * hold / tot if tot else 0.0))
            for k, v in sorted(r["loss"].items(), key=lambda kv: -kv[1]):
                print("    %-24s %9.4f mW %9.4f mNm%s" % (k, v, v / r["w"], "  holder" if k in HOLDER else ""))
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()
