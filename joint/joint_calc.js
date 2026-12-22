/* Joint only: the oval wrist joint's math. An oval head (half an ellipsoid on the end of
 * an oval tube, the hand side) turns in an oval socket (the forearm side), held in by flex
 * ties (elastomer cords) and turned by pull lines from a motor's pulley. No DOM, no three.js,
 * so node tests can load it; joint_solids.js builds the parts from what design() returns.
 *
 * Frame: z along the limb, the head above, the socket below. The head's tip (pole) sits at
 * the origin; its ellipsoid has semi-axes a (x, half the width), b (y, half the depth) and
 * c (z, the dome's height), centre (0, 0, c). The socket's running surface is the same
 * ellipsoid grown by the clearance; with a cap (a liner in the socket) the socket is grown
 * by the cap's thickness too. The socket's outside is the head's oval (a, b), so the two
 * parts make one smooth limb that lines and cords run straight along.
 *
 * Motion: two turns, like a wrist. Flex turns about x (the oval's long axis), side turns
 * about y. A turn about any axis n in the xy plane is taken about the centre of curvature of
 * the tip in the direction it moves (u, square to n): by Euler's theorem 1 / rho =
 * c (ux^2 / a^2 + uy^2 / b^2), so the head and socket match to second order there. An oval
 * is no sphere, so away from the tip they don't match: the head rides up (lift) as it turns.
 * The lift (liftOf) is the least move along z that takes every sampled point of the head
 * out of the socket's solid. It stretches the flex ties, so their stored energy U rises as
 * the joint turns, and -dU/dphi (virtual work, frictionless contact) pulls it back to centre.
 *
 * Usable range: an ellipse in angles, flex +- F about x and side +- S about y; any other
 * direction phi_max = 1 / sqrt((cos a / F)^2 + (sin a / S)^2), a the axis angle from x.
 *
 * Pull lines: each from an anchor in the head's side (angle round the limb, distance up the
 * head from the dome's base; its arm is the oval's radius there), past the ties, straight
 * down the socket's side to its motor (mounted later: a TODO). Torque = pull x arm,
 * speed = line speed / arm. Lines only pull, so the torque the joint can make toward a
 * direction m is the support function of their zonotope: sum of pull_i x max(0, arm_i(m)).
 *
 * Flex ties: each a cord from an anchor in the socket's side, just below the rim, straight
 * up to one in the head's side, just above the dome's base, at an angle round the limb,
 * stretched at rest by the set amount. Nearest the joint, so a full cover over them (a
 * printed or cast sleeve) never crosses a line. Linear: T = E A (L - L_free) / L_free. An
 * estimate for elastomers, which stiffen and creep at large stretch.
 *
 * Paths: a line or cord runs straight, or, where straight would cut through a part as the
 * joint turns, wraps over the head's edge (where its side meets the dome) or the rim's outer
 * edge, taken frictionless: the head feels the pull at its last touch, along the cord.
 *
 * Contact, head on socket (or cap): Hertz elliptical contact of the two ellipsoids at the tip,
 * conforming (the socket's curvature subtracts), with Hamrock and Brewe's closed forms
 * (Hamrock, "Fundamentals of Fluid Film Lubrication", NASA RP-1255, 1991, ch. 4 (Hamrock
 * and Brewe 1983)): alpha = Ry / Rx, k = alpha^(2/pi), E-bar = 1 + (pi/2 - 1) / alpha,
 * semi-axes (6 k^2 E-bar W R / (pi E'))^(1/3) and (6 E-bar W R / (pi k E'))^(1/3),
 * p_max = 3 W / (2 pi a_x a_y). A patch wider than the socket is held at 1.5 x load / the
 * socket's area. Through a thin cap, Hertz with the cap's modulus is an estimate.
 *
 * Attachments, all cut into the head and socket themselves (no tabs to catch on things): a
 * line or cord runs along the head's outer surface, so the oval's radius at its angle is its
 * arm. Screw: the line or cord wraps the shank under a screw head sunk flush in a
 * counterbore. Tie-in: a U, one half-circle tunnel in from the surface and back out; the
 * line goes in one end and out the other and is tied, or a second material prints in place.
 * The arc's ends meet the part's side square, one past the other along the limb, the cord
 * coming from the joint's side. The U holds until the cord tears the skin over the arc
 * out along two planes: T = 0.577 x yield x the skin's area (see uOf). An estimate. */
"use strict";
(function (root) {
const U = root.gbox || {};
const need = (file, name) => (typeof module !== "undefined" ? require("../lib/" + file) : U[name]);
const MA = need("materials.js", "materials"), SL = need("sleeve.js", "sleeve"), SC = need("screws.js", "screws"), MT = need("make_tools.js", "makeTools");
const DEG = Math.PI / 180, mm = 1e-3;
const HOLE_EXTRA = 0.4;           /* a hole for a line or cord: its diameter + this, mm (as the bevel tie hole) */
const DIRS = 24, STEPS = 8;       /* poses: axis directions round the circle, and angles out to the edge */
/* caps: printed or machined liners. Elastomers from lib/sleeve.js; printed Nylon from
 * lib/materials.js. PTFE, unfilled (makeitfrom.com "Unfilled PTFE"): "0.45 GPa", UTS
 * "25 MPa", compressive "24 MPa", max mechanical "270 C". Poisson's ratio not given: 0.46
 * (estimate). Dry PTFE friction: Curbell PTFE data sheet, "Coefficient of friction
 * (dynamic) 0.10". Contact limit 0.5 x tensile strength, as for the gears. */
const PTFE = "PTFE, unfilled (machined)";
function capMaterial(name) {
  if (!name || name === "none") return null;
  if (name === PTFE) return {name, E: 0.45e9, nu: 0.46, uts: 25e6, allow: 0.5 * 25e6, mu: 0.10, made: "machined", est: ["nu"],
    src: "makeitfrom.com Unfilled PTFE: 0.45 GPa, UTS 25 MPa; Curbell: dynamic friction 0.10"};
  if (MA.MATERIALS[name]) { const m = MA.resolve(name); return {name, E: m.E, nu: m.nu, uts: m.contactAllow / MA.CONTACT_OF_UTS, allow: m.contactAllow, made: m.cnc ? "machined" : "printed", est: [], src: m.src}; }
  if (SL.SLEEVE_MATERIALS[name]) { const m = SL.resolveSleeve(name); return {name, E: m.E, nu: 0.5, uts: m.uts, allow: 0.5 * m.uts, made: m.cast ? "cast" : "printed", est: m.est.filter(k => k !== "K" && k !== "strainLim"), src: m.src}; }
  return null;
}
const CAP_NAMES = () => [PTFE, "Nylon (Ultimaker)"].concat(Object.keys(SL.SLEEVE_MATERIALS));
/* default friction: oiled 0.04 (as the gear pages), dry PTFE 0.10, dry plastic 0.3 */
const frictionOf = (capName, oiled) => (oiled ? 0.04 : capName === PTFE ? 0.10 : 0.3);

/* ---------- vectors ---------- */
const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
const add = (u, v) => [u[0] + v[0], u[1] + v[1], u[2] + v[2]];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const len = u => Math.hypot(u[0], u[1], u[2]);
/* rotation matrix about unit axis n by phi (Rodrigues) */
function rot(n, phi) {
  const c = Math.cos(phi), s = Math.sin(phi), t = 1 - c, [x, y, z] = n;
  return [[c + x * x * t, x * y * t - z * s, x * z * t + y * s], [y * x * t + z * s, c + y * y * t, y * z * t - x * s], [z * x * t - y * s, z * y * t + x * s, c + z * z * t]];
}
const mul = (R, v) => [dot(R[0], v), dot(R[1], v), dot(R[2], v)];
const mulM = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
/* rigid moves {R, t}: x -> R x + t */
const turnAbout = (n, phi, Q) => { const R = rot(n, phi); return {R, t: sub(Q, mul(R, Q))}; };
const compose = (A, B) => ({R: mulM(A.R, B.R), t: add(mul(A.R, B.t), A.t)});   /* B first, then A */
const apply = (T, p) => add(mul(T.R, p), T.t);
const IDENTITY = {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]};

/* radius of the ellipse (A, B) at polar angle th */
const ovalRadius = (A, B, th) => A * B / Math.hypot(B * Math.cos(th), A * Math.sin(th));
/* tip's radius of curvature for a turn about the axis at angle al (rad) from x */
const pivotRadius = (g, al) => { const ux = -Math.sin(al), uy = Math.cos(al); return 1 / (g.c * (ux * ux / (g.a * g.a) + uy * uy / (g.b * g.b))); };
const axisOf = al => [Math.cos(al), Math.sin(al), 0];
/* the head's pose at axis angle al, turn phi (rad), before lift */
const poseOf = (g, al, phi) => turnAbout(axisOf(al), phi, [0, 0, pivotRadius(g, al)]);
const rangeAt = (p, al) => 1 / Math.hypot(Math.cos(al) / (p.flexRange * DEG), Math.sin(al) / (p.sideRange * DEG));
/* every pose checked: DIRS axis directions, STEPS angles each out to the edge */
function posesOf(p) {
  const out = [];
  for (let i = 0; i < DIRS; i++) {
    const al = 2 * Math.PI * i / DIRS, edge = rangeAt(p, al);
    for (let k = 1; k <= STEPS; k++) out.push({al, phi: edge * k / STEPS, edge: k === STEPS});
  }
  return out;
}

/* ---------- the socket's solid and the lift ---------- */
/* a box in a frame turned by th about z: radial u from r0 to r1, across v within +- w / 2,
 * z from z0 to z1 */
const inFoot = (bx, x, y) => {
  const c = Math.cos(bx.th), s = Math.sin(bx.th), u = c * x + s * y, v = -s * x + c * y;
  return u >= bx.r0 && u <= bx.r1 && Math.abs(v) <= bx.w / 2;
};
const corners = bx => {
  const c = Math.cos(bx.th), s = Math.sin(bx.th), out = [];
  for (const u of [bx.r0, bx.r1]) for (const v of [-bx.w / 2, bx.w / 2]) for (const z of [bx.z0, bx.z1]) out.push([c * u - s * v, s * u + c * v, z]);
  return out;
};
/* how far point q must rise to leave the socket's solid: the base below its rim, less the
 * running surface's hollow, and any boxes standing on it */
function riseOf(q, sk) {
  let d = 0;
  for (let it = 0; it < 8; it++) {
    const z = q[2] + d, x = q[0], y = q[1];
    let want = d;
    if ((x / sk.Ao) ** 2 + (y / sk.Bo) ** 2 < 1) {
      const s = 1 - (x / sk.A) ** 2 - (y / sk.B) ** 2, top = s > 0 ? Math.min(sk.hs, sk.zc - sk.C * Math.sqrt(s)) : sk.hs;
      if (z < top - 1e-12) want = Math.max(want, top - q[2]);
    }
    for (const bx of sk.boxes) if (z > bx.z0 + 1e-12 && z < bx.z1 - 1e-12 && inFoot(bx, x, y)) want = Math.max(want, bx.z1 - q[2]);
    if (want <= d + 1e-12) break;
    d = want;
  }
  return d;
}
const liftOf = (T, pts, sk) => { let d = 0; for (const p of pts) { const r = riseOf(apply(T, p), sk); if (r > d) d = r; } return d; };
/* the head's sample points: the dome, and the tube just above it (its neck) */
function headPoints(g) {
  const dome = [[0, 0, 0]], neck = [], NT = 12, NP = 36;
  for (let i = 1; i <= NT; i++) {
    const t = Math.PI / 2 * i / NT;
    for (let j = 0; j < NP; j++) { const s = 2 * Math.PI * j / NP; dome.push([g.a * Math.sin(t) * Math.cos(s), g.b * Math.sin(t) * Math.sin(s), g.c - g.c * Math.cos(t)]); }
  }
  for (let k = 1; k <= 6; k++) for (let j = 0; j < NP; j++) { const s = 2 * Math.PI * j / NP; neck.push([g.a * Math.cos(s), g.b * Math.sin(s), g.c + Math.max(g.c, g.a, g.b) * k / 6]); }
  return {dome, neck};
}
const socketOf = (g, hs, boxes) => ({A: g.a + g.gc, B: g.b + g.gc, C: g.c + g.gc, zc: g.c, Ao: g.Ao, Bo: g.Bo, hs, boxes: boxes || []});
/* lift of the dome at every pose, and whether pts (the head's neck) ever set it */
function domeLifts(g, poses, sk, dome) { return poses.map(q => liftOf(poseOf(g, q.al, q.phi), dome, sk)); }
function clears(g, poses, sk, lifts, pts) {
  for (let i = 0; i < poses.length; i++) if (liftOf(poseOf(g, poses[i].al, poses[i].phi), pts, sk) > lifts[i] + 1e-6) return false;
  return true;
}
/* largest x in [lo, hi] with ok(x) (ok true at lo, false somewhere above); null if not at lo */
function largest(ok, lo, hi, tol) {
  if (!ok(lo)) return null;
  if (ok(hi)) return hi;
  while (hi - lo > tol) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
  return lo;
}
function smallest(ok, lo, hi, tol) {
  if (!ok(hi)) return null;
  if (ok(lo)) return lo;
  while (hi - lo > tol) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
  return hi;
}

/* ---------- tubes ---------- */
/* oval ring, outer (A, B), wall t: area and section moduli (mm^2, mm^3) */
function ovalRing(A, B, t) {
  const a = A - t, b = B - t, area = Math.PI * (A * B - a * b);
  return {area, Zx: Math.PI / 4 * (A * B ** 3 - a * b ** 3) / B, Zy: Math.PI / 4 * (A ** 3 * B - a ** 3 * b) / A};
}

/* ---------- design ---------- */
function design(p) {
  const problems = {shape: [], lines: [], ties: []}, flags = [];
  const mat = MA.resolve(p.mat), yieldPa = mat.bendAllow / MA.BEND_OF_YIELD, tauPa = SC.SHEAR_OF_YIELD * yieldPa, target = p.target;
  const tmin = Math.max(MT.smallestWallOf({make: p.make}), 1);
  const edgeOf = dh => Math.max(1, dh, tmin);
  const cap = p.cap ? capMaterial(p.cap.name) : null, tc = cap ? p.cap.t : 0;
  const a = p.width / 2, b = p.depth / 2, c = p.dome > 0 ? p.dome : b, gc = p.gap;
  const g = {a, b, c, gc, tc, gap: gc + tc};
  if (!(c > 0) || !(a > 0) || !(b > 0)) { problems.shape.push("Width, depth and dome: over 0 mm."); return {problems, flags, ok: false}; }
  const dhL = p.lineDia + HOLE_EXTRA, dhF = p.cordDia + HOLE_EXTRA;
  const tieMat = SL.resolveSleeve(p.tieMat), E = p.tieE > 0 ? p.tieE : tieMat.E, uts = p.tieUts > 0 ? p.tieUts : tieMat.uts;
  const cordArea = Math.PI / 4 * p.cordDia ** 2;                 /* mm^2 */
  const cordBreak = uts * cordArea * 1e-6, tieAllow = cordBreak / target;   /* N */
  const pre = p.stretch, restT = E * cordArea * 1e-6 * pre;       /* each tie at rest: E A x stretch (L0 - Lf = pre Lf) */
  const lines = p.lines.map((l, i) => Object.assign({}, l, {i: l.row !== undefined ? l.row : i, th: l.angle * DEG}));
  const ties = p.ties.map((t, j) => Object.assign({}, t, {j: t.row !== undefined ? t.row : j, th: t.angle * DEG}));

  /* ---------- anchors: cut into the head's and the socket's sides, no tabs ----------
   * The socket's outside is the head's oval, so a line or cord runs straight down one
   * smooth side at its angle, and the oval's radius there (rHead) is its arm. Ties hold
   * nearest the joint: each cord from an anchor in the socket's side, e below the rim, to
   * one in the head's side, e above the dome's base. Lines anchor in the head's side past
   * the ties and run down the socket's side to their motors (mounted later), so a full
   * cover over the ties never crosses them. */
  const rHead = th => ovalRadius(a, b, th);
  const floorMin = tmin;
  /* screws: one size for every screw anchor (M2 and up), the smallest that holds each one's
   * load: a line's pull, or a cord's break (so the cord fails first). Shear in the screw,
   * and the plastic bearing on 2 diameters of thread */
  const engageOf = s => 2 * s.d;
  const screwSf = (s, P) => Math.min(SC.SHEAR_OF_YIELD * SC.STEEL_YIELD * s.As * 1e-6 / P, yieldPa * s.d * engageOf(s) * 1e-6 / P);
  const screwLoads = lines.filter(l => l.anchor === "screw").map(l => l.pull).concat(ties.filter(tt => tt.anchor === "screw").map(() => cordBreak));
  let screw = null;
  if (screwLoads.length) {
    const named = p.screw ? SC.screwNamed(p.screw) : null, Pmax = Math.max(...screwLoads);
    screw = named || SC.SCREWS.find(sz => sz.d >= 2 && screwSf(sz, Pmax) >= target) || SC.SCREWS[SC.SCREWS.length - 1];
  }
  /* the screw's head and the line or cord under it sit flush, in a counterbore */
  const cbDia = sz => SC.counterboreDiameter(sz), cbDepth = (sz, cord) => SC.counterboreDepth(sz) + cord;
  /* a tie-in U: one round arc, a half circle of radius R (to the hole's centre) from the
   * face in and back out, so a wire threads through with no sharp turn. The cord tears out
   * through the skin over the arc, shearing two planes each the skin's area between the
   * hole and the face: A = R^2 asin(z0 / R) - h z0, h the hole's radius, z0 = sqrt(R^2 - h^2).
   * T = 0.577 x yield x A. R is the smallest from 2 hole widths (skin 1.5 widths deep at the
   * middle) that holds the load at the target */
  const arcSkin = (R, h) => { const z0 = Math.sqrt(Math.max(0, R * R - h * h)); return R * R * Math.asin(Math.min(1, z0 / R)) - h * z0; };
  const uOf = (dh, P) => {
    const ok = R => tauPa * arcSkin(R, dh / 2) * 1e-6 >= P * target;
    let R = 2 * dh;
    if (!ok(R)) { let hi = 2 * R; while (!ok(hi)) hi *= 2; R = smallest(ok, R, hi, 0.005); }
    R = Math.ceil(R * 100 - 1e-9) / 100;
    return {R, e: R - dh / 2, capacity: tauPa * arcSkin(R, dh / 2) * 1e-6};
  };
  /* an anchor in a part's side at angle th, the line or cord (diameter cord, hole dh)
   * meeting it at zf: on the head from below, its holes going up the limb; on the socket
   * from above, going down. A U's legs go in square to the side, one past the other along
   * the limb, joined by a tunnel along the limb inside the wall; a screw goes in square to
   * the side, its head in a counterbore */
  function sideAnchor(part, kind, th, zf, dh, cord, P) {
    const dir = part === "head" ? 1 : -1, r = rHead(th), edge = edgeOf(dh), out = {part, kind, th, r, zf, dh, P, holes: []};
    let zFar;
    if (kind === "screw") {
      const sz = screw, cbd = cbDia(sz), cbz = cbDepth(sz, cord), zc0 = zf + dir * cbd / 2;
      out.holes.push({axis: "u", u0: r - cbz, u1: r + 1, v: 0, z: zc0, d: cbd});
      out.holes.push({axis: "u", u0: r - cbz - engageOf(sz) - 0.5, u1: r - cbz + 0.01, v: 0, z: zc0, d: sz.tap});
      zFar = zf + dir * cbd;
      Object.assign(out, {depth: cbz + engageOf(sz) + 0.5, half: cbd / 2 + edge, capacity: screwSf(sz, 1), screw: sz});
    } else {
      const U = uOf(dh, P), zm = zf + dir * (U.R + dh / 2);
      out.holes.push({axis: "arc", u: r, v: 0, z: zm, R: U.R, d: dh});
      zFar = zm + dir * (U.R + dh / 2);
      Object.assign(out, {depth: U.R + dh / 2, half: dh / 2 + edge, capacity: U.capacity, post: U.e, arcRadius: U.R, spacing: 2 * U.R});
    }
    Object.assign(out, {z0: Math.min(zf, zFar), z1: Math.max(zf, zFar)});
    out.holdSf = P > 0 ? out.capacity / P : Infinity;
    return out;
  }

  for (const l of lines) {
    l.offset = rHead(l.th);
    l.torque = l.pull * l.offset * mm;                         /* N m */
    l.rpm = l.speed / l.offset * 60 / (2 * Math.PI);
    l.auto = !(l.distance > 0);
  }
  const tieLoad = cordBreak / target;
  for (const tt of ties) tt.x = rHead(tt.th);

  /* walls: the thinnest from tmin that holds the tube each way the lines pull and keeps
   * the deepest anchor off the bore. Head and socket share the oval and the wall */
  const restSum = ties.length * restT;
  const tubeLoads = [];
  for (let i = 0; i < DIRS; i++) {
    const m = axisOf(2 * Math.PI * i / DIRS);
    let N = restSum, Mx = 0, My = 0;
    for (const l of lines) {
      const P = [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th)];
      /* at rest a line's arm about m: its point crossed with -z, along m */
      if (P[1] * m[0] - P[0] * m[1] < -1e-9) continue;
      N += l.pull; Mx += l.pull * P[1]; My += l.pull * P[0];
    }
    tubeLoads.push({N, Mx: Math.abs(Mx), My: Math.abs(My)});
  }
  const tubeSf = (A, B, t) => {
    const s = ovalRing(A, B, Math.min(t, Math.min(A, B)));
    let worst = 0;
    for (const L of tubeLoads) worst = Math.max(worst, (L.N / s.area + L.Mx / s.Zx + L.My / s.Zy) * 1e6);
    return worst > 0 ? mat.bendAllow / worst : Infinity;
  };
  let t = p.wall > 0 ? p.wall : smallest(w => tubeSf(a, b, w) >= target, tmin, Math.min(a, b), 0.01);
  if (t === null) { t = Math.min(a, b); problems.shape.push("Tube fails at any wall: a wider oval or less pull."); }
  const deepest = Math.max(0, ...lines.map(l => sideAnchor("head", l.anchor, l.th, 0, dhL, p.lineDia, l.pull).depth),
    ...ties.map(tt => sideAnchor("head", tt.anchor, tt.th, 0, dhF, p.cordDia, tieLoad).depth));
  const holesNeed = deepest > 0 ? deepest + floorMin : 0;
  if (!(p.wall > 0)) t = Math.ceil(Math.max(t, holesNeed) * 100 - 1e-9) / 100;
  else if (p.wall < holesNeed - 1e-9) problems.shape.push("Wall " + fx(p.wall) + " mm is too thin for the anchors: at least " + fx(Math.ceil(holesNeed * 100) / 100) + " mm, or unlock it.");
  g.t = t; g.Ao = a; g.Bo = b;
  /* a wall that leaves under a floor's worth of bore makes the head solid */
  g.headSolid = t >= Math.min(a, b) - floorMin;
  /* rim: the deepest socket whose rim the head's tube never rests on, over the range, and
   * whose edge (the oval less the hollow) stays at least tmin thick */
  const poses = posesOf(p), pts = headPoints(g);
  const qMax = Math.min((a - tmin) / (a + g.gap), (b - tmin) / (b + g.gap));
  const hsMax = qMax > 0 ? c - (c + g.gap) * Math.sqrt(Math.max(0, 1 - Math.min(1, qMax) ** 2)) : -Infinity;
  const rimOk = h => { const k0 = socketOf(g, h); return clears(g, poses, k0, domeLifts(g, poses, k0, pts.dome), pts.neck); };
  let hs;
  if (p.rim > 0) {
    hs = Math.min(p.rim, c);
    if (hs > hsMax + 1e-6) problems.shape.push("Rim " + fx(hs) + " mm leaves its edge under " + fx(tmin) + " mm thick: at most " + fx(Math.max(0, Math.floor(hsMax * 100) / 100)) + " mm, or unlock it.");
  } else if (!(hsMax > 0)) { hs = 0; problems.shape.push("The oval is too small for a rim edge " + fx(tmin) + " mm thick: a wider oval or a smaller gap."); }
  else { hs = largest(rimOk, 0, Math.min(c, hsMax), 0.01); if (hs === null) hs = 0; hs = Math.floor(hs * 100 + 1e-9) / 100; }
  g.hs = hs;
  const sk = socketOf(g, hs), liftsB = domeLifts(g, poses, sk, pts.dome);
  if (!clears(g, poses, sk, liftsB, pts.neck)) problems.shape.push(p.rim > 0 ? "Rim " + fx(hs) + " mm: the head's tube rests on it in the range. Lower it, or unlock it." : "The head's tube hits the socket even with the rim at the tip: less range or a taller dome.");
  /* the socket's inside at height z along angle th: its hollow down to its bottom, then
   * the bore (taken from just under the hollow, a floor's worth to spare) */
  const insideAt = (z, th) => {
    if (z >= -g.gap) { const q = Math.sqrt(Math.max(0, 1 - ((z - c) / (c + g.gap)) ** 2)); return ovalRadius((a + g.gap) * q, (b + g.gap) * q, th); }
    return ovalRadius(a - t, b - t, th);
  };
  /* a socket anchor clears the inside by tmin all along its height */
  const sockFits = an => {
    for (let k = 0; k <= 12; k++) { const z = an.z0 + (an.z1 - an.z0) * k / 12; if (an.r - an.depth < insideAt(z, an.th) + floorMin - 1e-9) return false; }
    return true;
  };

  /* the path of a line or cord at angle th from Hloc on the head (posed by T) down to S
   * beside the socket: straight, or wrapped over the head's edge (E, where its side meets the
   * dome) and the rim's outer edge (C) where straight would cut through either. Returns the
   * corners, the length, the head's last touch A and the way u the cord leaves it */
  const toHead = (T, P) => { const d = sub(P, T.t); return [T.R[0][0] * d[0] + T.R[1][0] * d[1] + T.R[2][0] * d[2], T.R[0][1] * d[0] + T.R[1][1] * d[1] + T.R[2][1] * d[2], T.R[0][2] * d[0] + T.R[1][2] * d[1] + T.R[2][2] * d[2]]; };
  const insideOval = (x, y) => (x / a) ** 2 + (y / b) ** 2 < 1 - 1e-9;
  const crossesIn = (P, Q, z) => {
    if ((P[2] - z) * (Q[2] - z) >= 0) return false;
    const s = (z - P[2]) / (Q[2] - P[2]);
    return insideOval(P[0] + s * (Q[0] - P[0]), P[1] + s * (Q[1] - P[1]));
  };
  function route(T, th, Hloc, S) {
    const r = rHead(th), cs = Math.cos(th), sn = Math.sin(th);
    const H = apply(T, Hloc), E = apply(T, [r * cs, r * sn, c]), C = [r * cs, r * sn, hs];
    const cutsHead = (P, Q) => crossesIn(toHead(T, P), toHead(T, Q), c), cutsRim = (P, Q) => crossesIn(P, Q, hs);
    let path = cutsHead(H, S) ? [H, E, S] : [H, S];
    if (cutsRim(path[path.length - 2], S)) {
      path.splice(path.length - 1, 0, C);
      if (path.length === 3 && cutsHead(H, C)) path = [H, E, C, S];
    }
    let L = 0;
    for (let i = 1; i < path.length; i++) L += len(sub(path[i], path[i - 1]));
    const k = path[1] === E ? 1 : 0, A = path[k], w = sub(path[k + 1], A), wl = len(w);
    return {path, L, A, u: [w[0] / wl, w[1] / wl, w[2] / wl]};
  }
  const tieHead = (tt, e) => [tt.x * Math.cos(tt.th), tt.x * Math.sin(tt.th), c + e];
  const tieSock = (tt, e) => [tt.x * Math.cos(tt.th), tt.x * Math.sin(tt.th), hs - e];
  const cordLength = (T, tt, e) => route(T, tt.th, tieHead(tt, e), tieSock(tt, e)).L;
  const posed = poses.map((q, i) => { const P = poseOf(g, q.al, q.phi); return {R: P.R, t: add(P.t, [0, 0, liftsB[i]])}; });
  /* ties: the shortest reach e (each end from the joint) that keeps the cord under its
   * limit over the range and the socket's anchor clear of its hollow */
  const setTie = (tt, e) => {
    tt.e = e; tt.L0 = cordLength(IDENTITY, tt, e); tt.Lf = tt.L0 / (1 + pre); tt.k = E * cordArea * 1e-6 / tt.Lf;
    tt.head = sideAnchor("head", tt.anchor, tt.th, c + e, dhF, p.cordDia, tieLoad);
    tt.base = sideAnchor("socket", tt.anchor, tt.th, hs - e, dhF, p.cordDia, tieLoad);
  };
  for (const tt of ties) {
    const tensionOk = e => {
      const L0 = cordLength(IDENTITY, tt, e), Lf = L0 / (1 + pre), k = E * cordArea * 1e-6 / Lf;
      for (const T of posed) if (k * (cordLength(T, tt, e) - Lf) > tieAllow) return false;
      return true;
    };
    const fits = e => sockFits(sideAnchor("socket", tt.anchor, tt.th, hs - e, dhF, p.cordDia, tieLoad));
    const e0 = Math.max(edgeOf(dhF), p.cordDia), eMax = 20 * Math.max(a, b, c) + 100;
    let e = tt.span > 0 ? (tt.span - (c - hs)) / 2 : smallest(x => tensionOk(x) && fits(x), e0, eMax, 0.05);
    if (e === null) { e = eMax; problems.ties.push("Tie " + (tt.j + 1) + ": no span keeps the cord under its limit over the range. Less range, less stretch or a stronger cord."); }
    if (!(tt.span > 0)) e = Math.ceil(e * 10 - 1e-9) / 10;
    setTie(tt, e);
    if (tt.span > 0) {
      if (e < e0 - 1e-9) problems.ties.push("Tie " + (tt.j + 1) + ": span " + fx(tt.span) + " mm is too short to anchor: at least " + fx(c - hs + 2 * e0) + " mm.");
      else if (!tensionOk(e)) problems.ties.push("Tie " + (tt.j + 1) + ": span " + fx(tt.L0) + " mm over-stretches the cord in the range. Clear it for auto.");
      else if (!fits(e)) problems.ties.push("Tie " + (tt.j + 1) + ": its socket anchor breaks into the hollow. A longer span, a smaller cord or clear it for auto.");
    }
  }
  /* lines anchor past the ties on the head: auto ones just past the highest tie anchor */
  const placeLines = () => {
    const tieTop = Math.max(c, ...ties.map(tt => tt.head.z1));
    for (const l of lines) {
      const zf = l.auto ? Math.ceil((tieTop + edgeOf(dhL)) * 10 - 1e-9) / 10 : c + l.distance;
      l.zA = zf; l.distance = zf - c;
      l.ear = sideAnchor("head", l.anchor, l.th, zf, dhL, p.lineDia, l.pull);
    }
    return tieTop;
  };
  placeLines();

  /* ---------- motion: ties' energy, lines' torque ---------- */
  const energy = T => {
    let Ue = 0, Nz = 0;
    for (const tt of ties) {
      const R = route(T, tt.th, tieHead(tt, tt.e), tieSock(tt, tt.e)), s = R.L - tt.Lf;
      if (s > 0) { Ue += 0.5 * tt.k * s * s; Nz -= tt.k * s * R.u[2]; }
    }
    return {U: Ue, Nz};     /* N mm, N */
  };
  const H = 0.25 * DEG;
  /* the joint's lift and energy after turning a further h about m (through its pivot) */
  const turned = (T0, al, h) => {
    const Tn = compose(turnAbout(axisOf(al), h, [0, 0, pivotRadius(g, al)]), {R: T0.R, t: T0.t});
    const lift = liftOf(Tn, pts.dome, sk);
    return {R: Tn.R, t: add(Tn.t, [0, 0, lift])};
  };
  const tieTorque = (T0, al) => (energy(turned(T0, al, H)).U - energy(turned(T0, al, -H)).U) / (2 * H) * mm;   /* N m, + resists a turn in +al */
  /* a line leaves the head toward its motor, far down beside the socket */
  const farDown = hs - 10 * Math.max(a, b, c);
  const lineEnd = l => [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th), farDown];
  const lineArms = T => lines.map(l => route(T, l.th, [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th), l.zA], lineEnd(l)));
  const armAbout = (la, al, lift) => dot(cross(sub(la.A, [0, 0, pivotRadius(g, al) + lift]), la.u), axisOf(al));   /* mm per N */
  const mu = p.mu;
  const DIR_SET = [];
  for (let i = 0; i < DIRS; i++) DIR_SET.push(2 * Math.PI * i / DIRS);
  /* at pose i, the worst direction to turn: the lines' most torque that way over what the
   * ties and friction (all compression times the pivot's radius) take */
  const driveAt = i => {
    const T = posed[i], lift = liftsB[i], en = energy(T), arms = lineArms(T);
    let worst = {r: Infinity};
    for (const m of DIR_SET) {
      let avail = 0, Npull = 0;
      for (let k = 0; k < lines.length; k++) { const arm = armAbout(arms[k], m, lift); if (arm > 0) { avail += lines[k].pull * arm * mm; Npull += lines[k].pull; } }
      const need = Math.max(0, tieTorque(T, m)) + mu * (Npull + en.Nz) * pivotRadius(g, m) * mm, r = need > 0 ? avail / need : Infinity;
      if (r < worst.r) worst = {r, al: poses[i].al, phi: poses[i].phi, m, avail, need};
    }
    return worst;
  };
  /* auto spans: when the lines can't beat the ties at the edge and half way out, every auto
   * span grows by one factor until they can (longer cords pull back more gently), up to 4x */
  const outer = poses.map((q, i) => i).filter(i => poses[i].edge || Math.abs(poses[i].phi - rangeAt(p, poses[i].al) / 2) < 1e-9);
  const ratioOver = idx => idx.reduce((r, i) => Math.min(r, driveAt(i).r), Infinity);
  if (lines.length && ties.some(tt => !(tt.span > 0)) && ratioOver(outer) < 1) {
    const base = ties.map(tt => tt.L0);
    const setScale = f => {
      ties.forEach((tt, j) => { if (!(tt.span > 0)) setTie(tt, Math.ceil((base[j] * f - (c - hs)) / 2 * 10 - 1e-9) / 10); });
      placeLines();
    };
    /* not monotone: longer ties push auto lines further up the head, where a steep turn
     * swings them toward the pivot; so step out to the first factor that works, then narrow */
    const okAt = k => { setScale(k); return ratioOver(outer) >= 1; };
    let f = null;
    for (let k = 1.25, prev = 1; k <= 4 + 1e-9; prev = k, k += 0.25) if (okAt(k)) { f = smallest(okAt, prev, k, 0.02); break; }
    setScale(f === null ? 1 : f);
    if (f === null) flags.push("Longer ties alone can't let the lines turn it: more pull, or a wider oval for longer arms.");
  }
  const tieTop = placeLines();

  /* lines past the ties: a line anchored among them would cross a full cover over them */
  for (const l of lines) {
    const need = tieTop + edgeOf(dhL);
    if (l.ear.z0 < need - 1e-6) {
      const text = "Line " + (l.i + 1) + "'s anchor sits among the ties" + (p.cover ? ", so it crosses the cover" : "") + ": Dist at least " + fx(Math.ceil((need - c) * 10) / 10) + " mm, or clear it for auto.";
      if (p.cover) problems.lines.push(text); else flags.push(text);
    }
  }
  /* holes that crowd each other on a part's side (their angles and heights), and a line or
   * cord running over another's holes */
  const angGap = (t1, t2) => { const d = Math.abs(((t1 - t2) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); return d; };
  const headFeats = lines.map(l => ({f: l.ear, name: "line " + (l.i + 1)})).concat(ties.map(tt => ({f: tt.head, name: "tie " + (tt.j + 1)})));
  const sockFeats = ties.map(tt => ({f: tt.base, name: "tie " + (tt.j + 1)}));
  const crowd = (feats, part) => {
    for (let i = 0; i < feats.length; i++) for (let j = i + 1; j < feats.length; j++) {
      const P = feats[i].f, Q = feats[j].f;
      if (P.z0 < Q.z1 && Q.z0 < P.z1 && angGap(P.th, Q.th) < P.half / P.r + Q.half / Q.r) problems.shape.push(part + " holes of " + feats[i].name + " and " + feats[j].name + " overlap: move one round or along the limb.");
    }
  };
  crowd(headFeats, "Head"); crowd(sockFeats, "Socket");
  const runsOver = (th, d, zLo, zHi, own, feats, name, out) => {
    for (const o of feats) if (o.f !== own && o.f.z0 < zHi && o.f.z1 > zLo && angGap(o.f.th, th) < o.f.half / o.f.r + d / 2 / o.f.r) out.push(name + " runs over the holes of " + o.name + ".");
  };
  for (const l of lines) {
    runsOver(l.th, p.lineDia, c, l.zA, l.ear, headFeats, "Line " + (l.i + 1), problems.lines);
    runsOver(l.th, p.lineDia, -Infinity, hs, null, sockFeats, "Line " + (l.i + 1), problems.lines);
  }
  for (const tt of ties) {
    runsOver(tt.th, p.cordDia, c, c + tt.e, tt.head, headFeats, "Tie " + (tt.j + 1) + "'s cord", problems.ties);
    runsOver(tt.th, p.cordDia, hs - tt.e, hs, tt.base, sockFeats, "Tie " + (tt.j + 1) + "'s cord", problems.ties);
  }
  let worstDrive = Infinity, worstAt = null, edgeT = 0, edgeTie = null, maxLift = 0, deadband = 0;
  const noReturn = [];
  /* per direction: where returning starts to beat friction, from the edge in */
  const sticks = new Map();
  for (let i = 0; i < poses.length; i++) {
    const q = poses[i], T = posed[i];
    maxLift = Math.max(maxLift, liftsB[i]);
    for (const tt of ties) {
      const Tn = tt.k * Math.max(0, cordLength(T, tt, tt.e) - tt.Lf);
      if (Tn > edgeT) { edgeT = Tn; edgeTie = tt; }
    }
    if (lines.length) { const d = driveAt(i); if (d.r < worstDrive) { worstDrive = d.r; worstAt = d; } }
    /* returning: the ties pull it back if their torque beats friction with the lines slack */
    const back = tieTorque(T, q.al), fric = mu * energy(T).Nz * pivotRadius(g, q.al) * mm;
    const st = sticks.get(q.al) || {edgeFails: false, from: 0};
    if (back <= fric) { st.from = Math.max(st.from, q.phi); if (q.edge) st.edgeFails = true; }
    sticks.set(q.al, st);
  }
  for (const [al, s] of sticks) { deadband = Math.max(deadband, s.from); if (s.edgeFails) noReturn.push(al); }
  if (noReturn.length) problems.ties.push("Ties don't pull it back from the edge " + dirName(noReturn[0]) + ": more stretch, a stiffer cord, or less friction.");
  if (!(worstDrive >= 1)) problems.lines.push("Lines can't turn it " + (worstAt ? dirName(worstAt.m) + " at " + fx(worstAt.phi / DEG) + " deg " + dirName(worstAt.al) : "") + ": " + fx(worstAt ? worstAt.avail : 0) + " of " + fx(worstAt ? worstAt.need : 0) + " N m. More pull, another line, or a wider oval for longer arms.");

  /* at centre: flex and side torque each way, and speed */
  const centre = lineArms(IDENTITY);
  const atCentre = al => {
    let avail = 0, w = Infinity;
    centre.forEach((la, k) => { const arm = armAbout(la, al, 0); if (arm > 0) avail += lines[k].pull * arm * mm; if (Math.abs(arm) > 1e-6) w = Math.min(w, lines[k].speed / Math.abs(arm)); });
    return {torque: avail, rpm: isFinite(w) ? w * 60 / (2 * Math.PI) : 0};
  };
  const motion = {flexUp: atCentre(0), flexDown: atCentre(Math.PI), sideUp: atCentre(Math.PI / 2), sideDown: atCentre(3 * Math.PI / 2)};

  /* ---------- holding, compression, contact ---------- */
  const restTension = ties.reduce((s, tt) => s + tt.k * (tt.L0 - tt.Lf), 0);
  let stretchTo = Infinity;
  for (const tt of ties) stretchTo = Math.min(stretchTo, tieAllow / tt.k - (tt.L0 - tt.Lf));
  const holdBreak = ties.reduce((s, tt) => s + tt.k * Math.max(0, tt.L0 + stretchTo - tt.Lf), 0);
  const pullSum = lines.reduce((s, l) => s + l.pull, 0), Nmax = pullSum + restTension;
  const runA = a + gc, runB = b + gc, runC = c + gc;
  const capE = cap ? cap.E : mat.E, capNu = cap ? cap.nu : mat.nu;
  const contact = hertz(Nmax, [a * a / c, b * b / c], [runA * runA / runC, runB * runB / runC], mat.E, mat.nu, capE, capNu);
  const rimHalf = (A, C) => A * Math.sqrt(Math.max(0, 1 - ((hs - c) / C) ** 2));
  const rimA = rimHalf(runA, runC), rimB = rimHalf(runB, runC), socketArea = Math.PI * rimA * rimB;
  let press = contact.pmax, fills = false;
  if (!(contact.ax * 1e3 < rimA && contact.ay * 1e3 < rimB)) { press = Math.max(press, 1.5 * Nmax / (socketArea * 1e-6)); fills = true; }

  /* ---------- strength list ---------- */
  const checks = [];
  const worst = (list, f) => list.reduce((w, o) => (!w || f(o) < f(w) ? o : w), null);
  checks.push({name: "Head on socket: pressure", sf: mat.contactAllow / press, kind: "contact"});
  if (cap) checks.push({name: "Cap: pressure", sf: cap.allow / press, kind: "contact"});
  checks.push({name: "Tube: squeeze and bend", sf: tubeSf(a, b, t), kind: "tube"});
  if (lines.length) {
    const wa = worst(lines, l => l.ear.holdSf);
    checks.push({name: "Line anchors (worst: " + (wa.i + 1) + ", " + (wa.anchor === "screw" ? "screw" : "tie-in") + ")", sf: wa.ear.holdSf, kind: "line"});
    if (p.lineBreak > 0) { const wl = worst(lines, l => p.lineBreak / l.pull); checks.push({name: "Line break (worst: " + (wl.i + 1) + ")", sf: p.lineBreak / wl.pull, kind: "line"}); }
  }
  if (ties.length) {
    checks.push({name: "Tie cords at range edge (worst: " + (edgeTie ? edgeTie.j + 1 : 1) + ")", sf: edgeT > 0 ? cordBreak / edgeT : Infinity, kind: "tie"});
    const wa = worst(ties, tt => Math.min(tt.head.holdSf, tt.base.holdSf));
    checks.push({name: "Tie anchors (worst: " + (wa.j + 1) + ")", sf: Math.min(wa.head.holdSf, wa.base.holdSf), kind: "tie"});
  }
  if (lines.length) checks.push({name: "Lines turn it every way, every angle", sf: worstDrive, kind: "drive"});

  /* the socket's floor under the hollow: a simply supported round plate (radius the bore's
   * smaller half width) loaded at its middle over the contact patch (Timoshenko and
   * Woinowsky-Krieger: M_max = W / (4 pi) ((1 + nu) ln(a / c) + 1)), sigma = 6 M / f^2 */
  const plateR = Math.max(0.5, Math.min(g.Ao, g.Bo) - t), patch = Math.min(plateR, Math.max(0.5, 1e3 * Math.min(contact.ax, contact.ay)));
  const Mfloor = Nmax / (4 * Math.PI) * ((1 + mat.nu) * Math.log(plateR / patch) + 1);
  const floor = Math.max(t, Math.ceil(100 * Math.sqrt(6 * Mfloor * target / (mat.bendAllow * 1e-6)) - 1e-9) / 100);
  checks.push({name: "Socket floor bends", sf: mat.bendAllow * 1e-6 * floor * floor / (6 * Mfloor), kind: "tube"});
  const edgeMax = Math.max(edgeOf(dhL), edgeOf(dhF));
  const zTop = Math.max(c + 2 * t, ...lines.map(l => l.ear.z1), ...ties.map(tt => tt.head.z1)) + edgeMax;
  const zBot = Math.min(-g.gap - floor - 2 * t, ...ties.map(tt => tt.base.z0 - edgeMax));
  Object.assign(g, {zTop, zBot, floor, rimA, rimB, rimDepth: hs, cover: hs / c});
  const ok = !problems.shape.length && !problems.lines.length && !problems.ties.length;
  return {p, geo: g, mat, cap, lines, ties, screw, poses, lifts: liftsB, socket: sk, checks, problems, flags, ok, motion, edgeTension: edgeT,
          tie: {E, uts, area: cordArea, breakN: cordBreak, allow: tieAllow, rest: restT, matName: tieMat.name, est: tieMat.est.filter(k => k !== "K" && k !== "strainLim")},
          hold: {seated: restTension, beforeBreak: holdBreak, gapAtBreak: isFinite(stretchTo) ? stretchTo : 0},
          press, fills, contact, Nmax, maxLift, deadband, worstDrive, worstAt, holes: {line: dhL, cord: dhF},
          /* for the view: a line's or tie's path at pose T, to the socket's foot for a line */
          lineRoute: (T, l) => route(T, l.th, [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th), l.zA], [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th), zBot]).path,
          tieRoute: (T, tt) => route(T, tt.th, tieHead(tt, tt.e), tieSock(tt, tt.e)).path};
}
const fx = v => String(+(+v).toFixed(2));
function dirName(al) {
  const d = ((Math.round(al / DEG) % 360) + 360) % 360;
  return {0: "in flex up", 90: "to the side (+)", 180: "in flex down", 270: "to the side (-)"}[d] || "about " + d + " deg";
}
/* Hertz elliptical contact, conforming: W (N), principal radii of the convex head and the
 * concave socket (mm, in x and y), moduli (Pa). Returns semi-axes (m) and p_max (Pa). */
function hertz(W, head, socket, E1, nu1, E2, nu2) {
  const inv = (r1, r2) => 1 / r1 - 1 / r2;
  let kx = inv(head[0], socket[0]), ky = inv(head[1], socket[1]);
  if (!(kx > 1e-12) || !(ky > 1e-12) || !(W > 0)) return {ax: Infinity, ay: Infinity, pmax: 0};
  let Rx = 1e-3 / kx, Ry = 1e-3 / ky;
  if (Ry < Rx) [Rx, Ry] = [Ry, Rx];
  const alpha = Ry / Rx, R = 1 / (1 / Rx + 1 / Ry), k = Math.pow(alpha, 2 / Math.PI), Ebar = 1 + (Math.PI / 2 - 1) / alpha;
  const Ep = 2 / ((1 - nu1 * nu1) / E1 + (1 - nu2 * nu2) / E2);
  const ay = Math.cbrt(6 * k * k * Ebar * W * R / (Math.PI * Ep)), ax = Math.cbrt(6 * Ebar * W * R / (Math.PI * k * Ep));
  return {ax, ay, pmax: 3 * W / (2 * Math.PI * ax * ay)};
}
/* the head's pose with lift at flex and side angles (deg), for the view */
function viewPose(S, flexDeg, sideDeg) {
  const fl = flexDeg * DEG, sd = sideDeg * DEG, phi = Math.hypot(fl, sd);
  if (phi < 1e-9) return IDENTITY;
  const al = Math.atan2(sd, fl), P = poseOf(S.geo, al, phi), lift = liftOf(P, headPoints(S.geo).dome, S.socket);
  return {R: P.R, t: add(P.t, [0, 0, lift]), lift};
}
const api = {design, capMaterial, CAP_NAMES, PTFE, frictionOf, hertz, ovalRadius, pivotRadius, poseOf, posesOf, rangeAt, liftOf, riseOf, headPoints, socketOf, viewPose, apply, rot, inFoot, corners, ovalRing, DEG, HOLE_EXTRA};
root.gbox = root.gbox || {};
root.gbox.joint = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
