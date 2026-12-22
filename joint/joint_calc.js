/* Joint only: the oval wrist joint's math. An oval head (half an ellipsoid on the end of
 * an oval tube, the hand side) turns in an oval socket (the forearm side), held in by flex
 * ties (elastomer cords) and turned by pull lines from a motor's pulley. No DOM, no three.js,
 * so node tests can load it; joint_solids.js builds the parts from what design() returns.
 *
 * Frame: z along the limb, the head above, the socket below. The head's tip (pole) sits at
 * the origin; its ellipsoid has semi-axes a (x, half the width), b (y, half the depth) and
 * c (z, the dome's height), centre (0, 0, c). The socket's running surface is the same
 * ellipsoid grown by the clearance; with a cap (a liner in the socket) the socket is grown
 * by the cap's thickness too.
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
 * Pull lines: each from an anchor on the head (angle round the limb, offset from the axis,
 * distance up the head from the dome's base) straight to a guide hole in an ear on the
 * socket's rim, then on down to its motor (mounted later: a TODO). A guide at the rim, like
 * the wrist's retinaculum, keeps a line from swinging past the pivot at the range's edge. Torque = pull x arm,
 * speed = line speed / arm. Lines only pull, so the torque the joint can make toward a
 * direction m is the support function of their zonotope: sum of pull_i x max(0, arm_i(m)).
 *
 * Flex ties: each a cord between an ear on the socket's rim and one on the head, at an
 * angle round the limb, stretched at rest by the set amount. Linear: T = E A (L - L_free) /
 * L_free. An estimate for elastomers, which stiffen and creep at large stretch.
 *
 * Contact, head on socket (or cap): Hertz elliptical contact of the two ellipsoids at the tip,
 * conforming (the socket's curvature subtracts), with Hamrock and Brewe's closed forms
 * (Hamrock, "Fundamentals of Fluid Film Lubrication", NASA RP-1255, 1991, ch. 4 (Hamrock
 * and Brewe 1983)): alpha = Ry / Rx, k = alpha^(2/pi), E-bar = 1 + (pi/2 - 1) / alpha,
 * semi-axes (6 k^2 E-bar W R / (pi E'))^(1/3) and (6 E-bar W R / (pi k E'))^(1/3),
 * p_max = 3 W / (2 pi a_x a_y). A patch wider than the socket is held at 1.5 x load / the
 * socket's area. Through a thin cap, Hertz with the cap's modulus is an estimate.
 *
 * Attachments: screw (a radial screw in an ear; the line or cord wraps its shank under the
 * head) or tie-in (a U: two legs from the ear's face joined by a tunnel; the line goes in one
 * leg and out the other and is tied, or a second material prints in place). The legs sit one
 * behind the other, outward, so the ear stays narrow round the limb. The U holds
 * until the cord shears the post between the legs out along two planes: 2 T = 0.577 x yield
 * x 2 x post height x (spacing - hole), so T = 0.577 yield h l. An estimate. */
"use strict";
(function (root) {
const U = root.gbox || {};
const need = (file, name) => (typeof module !== "undefined" ? require("../lib/" + file) : U[name]);
const MA = need("materials.js", "materials"), SL = need("sleeve.js", "sleeve"), SC = need("screws.js", "screws"), MT = need("make_tools.js", "makeTools");
const DEG = Math.PI / 180, mm = 1e-3;
const HOLE_EXTRA = 0.4;           /* a hole for a line or cord: its diameter + this, mm (as the bevel tie hole) */
const POST = 2, SPACING = 3;      /* tie-in: post height and leg spacing, in hole diameters (least) */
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
 * running surface's hollow, and the socket's ears */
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
/* lift of the dome at every pose, and whether pts (a neck, an ear's corners) ever set it */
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

  /* walls: the smallest from tmin that holds the tubes, each way the lines pull */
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
    if (t >= Math.min(A, B)) return 0;
    const s = ovalRing(A, B, t);
    let worst = 0;
    for (const L of tubeLoads) worst = Math.max(worst, (L.N / s.area + L.Mx / s.Zx + L.My / s.Zy) * 1e6);
    return worst > 0 ? mat.bendAllow / worst : Infinity;
  };
  const both = t => Math.min(tubeSf(a, b, t), tubeSf(a + g.gap + t, b + g.gap + t, t));
  let t = p.wall > 0 ? p.wall : smallest(w => both(w) >= target, tmin, Math.min(a, b) / 2, 0.01);
  if (t === null) { t = Math.min(a, b) / 2; problems.shape.push("Tubes fail at any wall: a wider oval or less pull."); }
  if (!(p.wall > 0)) t = Math.ceil(t * 100 - 1e-9) / 100;
  g.t = t; g.Ao = a + g.gap + t; g.Bo = b + g.gap + t;
  if (t >= Math.min(a, b)) problems.shape.push("Wall " + fx(t) + " mm fills the tube: a wider oval or a thinner wall.");

  /* rim: the deepest socket whose rim the head's tube never rests on, over the range */
  const poses = posesOf(p), pts = headPoints(g);
  const rimOk = hs => { const sk = socketOf(g, hs); return clears(g, poses, sk, domeLifts(g, poses, sk, pts.dome), pts.neck); };
  let hs = p.rim > 0 ? Math.min(p.rim, c) : largest(rimOk, 0, c, 0.01);
  if (hs === null) { hs = 0; problems.shape.push("The head's tube hits the socket even with the rim at the tip: less range or a taller dome."); }
  if (!(p.rim > 0)) hs = Math.floor(hs * 100 + 1e-9) / 100;
  g.hs = hs;
  const sk0 = socketOf(g, hs), lifts = domeLifts(g, poses, sk0, pts.dome);
  if (p.rim > 0 && !clears(g, poses, sk0, lifts, pts.neck)) problems.shape.push("Rim " + fx(hs) + " mm: the head's tube rests on it in the range. Lower it, or unlock it.");

  /* screws: one size for every screw anchor, the smallest that holds each one's load */
  const screwLoads = lines.filter(l => l.anchor === "screw").map(l => l.pull).concat(ties.filter(tt => tt.anchor === "screw").map(() => cordBreak / target));
  const engageOf = s => 2 * s.d;
  const screwSf = (s, P) => {
    const shear = SC.SHEAR_OF_YIELD * SC.STEEL_YIELD * s.As * 1e-6 / P, bear = yieldPa * s.d * engageOf(s) * 1e-6 / P;
    return Math.min(shear, bear);
  };
  let screw = null;
  if (screwLoads.length) {
    const named = p.screw ? SC.screwNamed(p.screw) : null, Pmax = Math.max(...screwLoads);
    screw = named || SC.SCREWS.find(s => s.d >= 2 && screwSf(s, Pmax) >= target) || SC.SCREWS[SC.SCREWS.length - 1];
  }

  /* an anchor ear: kind "tie" (U) or "screw", hole d dh for a line or cord at radius x,
   * load P (N), on a tube of outer (A, B); face at zf, the ear running away from the joint
   * (dir +1 up the head, -1 down the socket). Sized from its own load at the target. */
  function anchorEar(kind, th, x, dh, P, A, B, zf, dir) {
    const root = ovalRadius(A, B, th) - t / 2, e = edgeOf(dh), out = {kind, th, x, dh, P, dir, zf, holes: []};
    let r1, w, L, cap;
    if (kind === "screw") {
      const s = screw, es = Math.max(e, SC.screwEdgeOf(s, {smallestWall: tmin})), face = x - (dh - HOLE_EXTRA) / 2;
      r1 = face; w = Math.max(s.d + 2 * es, dh + 2 * e);
      out.screwAt = es + s.d / 2; out.depth = engageOf(s) + 0.5; out.screw = s;
      out.minX = root + engageOf(s) + SC.FLOOR + (dh - HOLE_EXTRA) / 2;
      L = s.d + 2 * es; cap = screwSf(s, 1);
      out.holes.push({axis: "u", u0: face - out.depth, u1: face + 1, v: 0, z: zf + dir * out.screwAt, d: s.tap});
    } else {
      /* the legs one behind the other, outward from the line's radius, so the ear stays
       * narrow round the limb */
      const l = (SPACING - 1) * dh, hp = Math.max(POST * dh, Math.ceil(100 * P * target / (tauPa * 1e-6 * l)) / 100), s = l + dh;
      r1 = x + s + dh / 2 + e; w = dh + 2 * e; L = hp + dh + e;
      out.minX = ovalRadius(A, B, th) + dh / 2 + e;
      out.post = hp; out.spacing = s; cap = tauPa * hp * l * 1e-6;
      out.holes.push({axis: "z", u: x, v: 0, z0: zf - dir, z1: zf + dir * (hp + dh / 2), d: dh});
      out.holes.push({axis: "z", u: x + s, v: 0, z0: zf - dir, z1: zf + dir * (hp + dh / 2), d: dh});
      out.holes.push({axis: "u", u0: x, u1: x + s, v: 0, z: zf + dir * (hp + dh / 2), d: dh, round: true});
    }
    /* the ear's root bends: sigma = 6 P lever / (w L^2) */
    const lever = Math.max(0, x - root);
    L = Math.max(L, Math.sqrt(6 * P * lever * target / (w * mat.bendAllow * 1e-6)));
    L = Math.ceil(L * 100 - 1e-9) / 100;
    const z0 = dir > 0 ? zf : zf - L, z1 = dir > 0 ? zf + L : zf;
    Object.assign(out, {r0: root, r1, w, L, z0, z1, lever});
    out.capacity = cap;   /* N: the load that it holds at SF 1 */
    out.bendSf = lever > 0 ? mat.bendAllow * 1e-6 * w * L * L / (6 * P * lever) : Infinity;
    out.holdSf = P > 0 ? out.capacity / P : Infinity;
    return out;
  }
  /* guide: a straight hole through an ear on the socket, the line running free */
  function guideEar(th, x, dh, P, zTop) {
    const root = ovalRadius(g.Ao, g.Bo, th) - t / 2, e = edgeOf(dh), w = dh + 2 * e, lever = Math.max(0, x - root);
    let L = Math.max(dh + 2 * e, Math.sqrt(6 * P * lever * target / (w * mat.bendAllow * 1e-6)));
    L = Math.ceil(L * 100 - 1e-9) / 100;
    return {kind: "guide", th, x, dh, P, r0: root, r1: x + dh / 2 + e, w, L, z0: zTop - L, z1: zTop, lever, minX: ovalRadius(g.Ao, g.Bo, th) + dh / 2 + e,
            bendSf: lever > 0 ? mat.bendAllow * 1e-6 * w * L * L / (6 * P * lever) : Infinity, holes: [{axis: "z", u: x, v: 0, z0: zTop - L - 1, z1: zTop + 1, d: dh}]};
  }

  /* lines: anchor ears on the head, guides on the socket */
  for (const l of lines) {
    l.zA = c + l.distance; l.zG = hs;
    l.ear = anchorEar(l.anchor, l.th, l.offset, dhL, l.pull, a, b, l.zA, 1);
    l.guide = guideEar(l.th, l.offset, dhL, l.pull, l.zG);
    const least = Math.max(l.ear.minX, l.guide.minX);
    if (l.offset < least - 1e-9) problems.lines.push("Line " + (l.i + 1) + ": offset " + fx(l.offset) + " mm runs in the socket wall; at least " + fx(Math.ceil(least * 10) / 10) + " mm.");
    l.arm0 = l.offset;
    l.torque = l.pull * l.offset * mm;                         /* N m */
    l.rpm = l.speed / l.offset * 60 / (2 * Math.PI);
  }
  /* ties: cord radius beyond the socket's wall, socket ears at the rim, head ears sized up
   * until the cord stays under its limit and the ear never strikes the socket */
  const socketBoxes = [];
  for (const tt of ties) {
    const Rb = ovalRadius(g.Ao, g.Bo, tt.th), e = edgeOf(dhF);
    tt.x = tt.anchor === "screw" ? Math.max(Rb - t / 2 + engageOf(screw) + SC.FLOOR + p.cordDia / 2, Rb + p.cordDia / 2 + 0.2) : Rb + dhF / 2 + e;
    tt.base = anchorEar(tt.anchor, tt.th, tt.x, dhF, cordBreak / target, g.Ao, g.Bo, hs, -1);
    socketBoxes.push(tt.base);
  }
  for (const l of lines) socketBoxes.push(l.guide);
  const sk = socketOf(g, hs, socketBoxes), liftsB = domeLifts(g, poses, sk, pts.dome);
  const cordLength = (T, tt, e) => len(sub(apply(T, [tt.x * Math.cos(tt.th), tt.x * Math.sin(tt.th), c + e]), [tt.x * Math.cos(tt.th), tt.x * Math.sin(tt.th), hs]));
  const liftT = i => { const P = poseOf(g, poses[i].al, poses[i].phi); return {R: P.R, t: add(P.t, [0, 0, liftsB[i]])}; };
  const posed = poses.map((q, i) => liftT(i));
  for (const tt of ties) {
    const earAt = e => anchorEar(tt.anchor, tt.th, tt.x, dhF, cordBreak / target, a, b, c + e, 1);
    const tensionOk = e => {
      const L0 = c + e - hs, Lf = L0 / (1 + pre), k = E * cordArea * 1e-6 / Lf;
      for (const T of posed) if (k * (cordLength(T, tt, e) - Lf) > tieAllow) return false;
      return true;
    };
    const ok = e => tensionOk(e) && clears(g, poses, sk, liftsB, corners(earAt(e)));
    const e0 = Math.max(edgeOf(dhF), hs - c + p.cordDia), eMax = 20 * Math.max(a, b, c) + 100;
    let e = tt.span > 0 ? tt.span - (c - hs) : smallest(ok, e0, eMax, 0.05);
    if (e === null) { e = eMax; problems.ties.push("Tie " + (tt.j + 1) + ": no span keeps the cord under its limit over the range. Less range, more stretch room (lower stretch) or a stronger cord."); }
    if (!(tt.span > 0)) e = Math.ceil(e * 10 - 1e-9) / 10;
    tt.e = e; tt.L0 = c + e - hs; tt.Lf = tt.L0 / (1 + pre); tt.k = E * cordArea * 1e-6 / tt.Lf;
    tt.head = earAt(e); tt.earAt = earAt;
    if (tt.span > 0) {
      if (!tensionOk(e)) problems.ties.push("Tie " + (tt.j + 1) + ": span " + fx(tt.L0) + " mm over-stretches the cord in the range. Clear it for auto.");
      if (!clears(g, poses, sk, liftsB, corners(tt.head))) problems.ties.push("Tie " + (tt.j + 1) + ": its ear on the head hits the socket in the range. Clear the span for auto.");
    }
    if (tt.x < tt.base.minX - 1e-9) problems.ties.push("Tie " + (tt.j + 1) + ": no room for the screw in the ear.");
  }
  /* ---------- motion: ties' energy, lines' torque ---------- */
  const energy = T => {
    let Ue = 0, Nz = 0;
    for (const tt of ties) {
      const H = apply(T, [tt.x * Math.cos(tt.th), tt.x * Math.sin(tt.th), c + tt.e]), B = [tt.x * Math.cos(tt.th), tt.x * Math.sin(tt.th), hs];
      const L = len(sub(H, B)), s = L - tt.Lf;
      if (s > 0) { Ue += 0.5 * tt.k * s * s; Nz += tt.k * s * (H[2] - B[2]) / L; }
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
  const lineArms = T => lines.map(l => {
    const A = apply(T, [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th), l.zA]), G = [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th), l.zG];
    const u = sub(G, A), L = len(u);
    return {A, u: [u[0] / L, u[1] / L, u[2] / L]};
  });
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
   * span grows by one factor until they can (longer cords pull back more gently) */
  const outer = poses.map((q, i) => i).filter(i => poses[i].edge || Math.abs(poses[i].phi - rangeAt(p, poses[i].al) / 2) < 1e-9);
  const ratioOver = idx => idx.reduce((r, i) => Math.min(r, driveAt(i).r), Infinity);
  if (lines.length && ties.some(tt => !(tt.span > 0)) && ratioOver(outer) < 1) {
    const base = ties.map(tt => tt.L0);
    const setScale = f => ties.forEach((tt, j) => {
      if (tt.span > 0) return;
      tt.L0 = Math.ceil(base[j] * f * 10 - 1e-9) / 10; tt.e = tt.L0 - c + hs; tt.Lf = tt.L0 / (1 + pre); tt.k = E * cordArea * 1e-6 / tt.Lf;
    });
    const f = smallest(k => { setScale(k); return ratioOver(outer) >= 1; }, 1, 8, 0.02);
    setScale(f === null ? 1 : f);
    for (const tt of ties) if (!(tt.span > 0)) tt.head = tt.earAt(tt.e);
    if (f === null) flags.push("Longer ties alone can't let the lines turn it: more pull or offset.");
  }

  /* line ears on the head must clear the socket too: the least distance that does */
  for (const l of lines) {
    if (!clears(g, poses, sk, liftsB, corners(l.ear))) {
      const okY = y => clears(g, poses, sk, liftsB, corners(anchorEar(l.anchor, l.th, l.offset, dhL, l.pull, a, b, c + y, 1)));
      const yMin = smallest(okY, l.distance, 20 * Math.max(a, b, c) + 100, 0.1);
      problems.lines.push("Line " + (l.i + 1) + ": its ear hits the socket in the range; distance at least " + (yMin === null ? "far more" : fx(Math.ceil(yMin * 10) / 10) + " mm") + ".");
    }
  }
  /* parts that overlap where they shouldn't: ears on one part, and lines through ears */
  const headBoxes = lines.map(l => ({bx: l.ear, name: "line " + (l.i + 1)})).concat(ties.map(tt => ({bx: tt.head, name: "tie " + (tt.j + 1)})));
  const baseBoxes = lines.map(l => ({bx: l.guide, name: "line " + (l.i + 1) + " guide"})).concat(ties.map(tt => ({bx: tt.base, name: "tie " + (tt.j + 1)})));
  const overlap = (P, Q) => P.z0 < Q.z1 - 1e-9 && Q.z0 < P.z1 - 1e-9 && (corners(P).some(q => inFoot(Q, q[0], q[1])) || corners(Q).some(q => inFoot(P, q[0], q[1])));
  for (const list of [headBoxes, baseBoxes]) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++)
    if (overlap(list[i].bx, list[j].bx)) problems.shape.push("Ears of " + list[i].name + " and " + list[j].name + " overlap: move one round.");
  for (const l of lines) {
    const x = l.offset * Math.cos(l.th), y = l.offset * Math.sin(l.th);
    for (const o of headBoxes.concat(baseBoxes)) {
      if (o.bx === l.ear || o.bx === l.guide) continue;
      if (o.bx.z1 > l.zG && o.bx.z0 < l.zA && inFoot(o.bx, x, y)) problems.lines.push("Line " + (l.i + 1) + " runs through the ear of " + o.name + ".");
    }
  }
  for (const tt of ties) {
    const x = tt.x * Math.cos(tt.th), y = tt.x * Math.sin(tt.th);
    for (const o of headBoxes.concat(baseBoxes)) {
      if (o.bx === tt.head || o.bx === tt.base) continue;
      if (o.bx.z1 > hs && o.bx.z0 < c + tt.e && inFoot(o.bx, x, y)) problems.ties.push("Tie " + (tt.j + 1) + "'s cord runs through the ear of " + o.name + ".");
    }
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
  if (!(worstDrive >= 1)) problems.lines.push("Lines can't turn it " + (worstAt ? dirName(worstAt.m) + " at " + fx(worstAt.phi / DEG) + " deg " + dirName(worstAt.al) : "") + ": " + fx(worstAt ? worstAt.avail : 0) + " of " + fx(worstAt ? worstAt.need : 0) + " N m. More pull, more offset or another line.");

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
  checks.push({name: "Tubes: squeeze and bend", sf: Math.min(tubeSf(a, b, t), tubeSf(g.Ao, g.Bo, t)), kind: "tube"});
  if (lines.length) {
    const wa = worst(lines, l => l.ear.holdSf), we = worst(lines, l => Math.min(l.ear.bendSf, l.guide.bendSf));
    checks.push({name: "Line anchors (worst: " + (wa.i + 1) + ", " + (wa.anchor === "screw" ? "screw" : "tie-in") + ")", sf: wa.ear.holdSf, kind: "line"});
    checks.push({name: "Line ears bend (worst: " + (we.i + 1) + ")", sf: Math.min(we.ear.bendSf, we.guide.bendSf), kind: "line"});
    if (p.lineBreak > 0) { const wl = worst(lines, l => p.lineBreak / l.pull); checks.push({name: "Line break (worst: " + (wl.i + 1) + ")", sf: p.lineBreak / wl.pull, kind: "line"}); }
  }
  if (ties.length) {
    checks.push({name: "Tie cords at range edge (worst: " + (edgeTie ? edgeTie.j + 1 : 1) + ")", sf: edgeT > 0 ? cordBreak / edgeT : Infinity, kind: "tie"});
    const wa = worst(ties, tt => Math.min(tt.head.holdSf, tt.base.holdSf)), we = worst(ties, tt => Math.min(tt.head.bendSf, tt.base.bendSf));
    checks.push({name: "Tie anchors (worst: " + (wa.j + 1) + ")", sf: Math.min(wa.head.holdSf, wa.base.holdSf), kind: "tie"});
    checks.push({name: "Tie ears bend (worst: " + (we.j + 1) + ")", sf: Math.min(we.head.bendSf, we.base.bendSf), kind: "tie"});
  }
  if (lines.length) checks.push({name: "Lines turn it every way, every angle", sf: worstDrive, kind: "drive"});

  /* the socket's floor under the hollow: a simply supported round plate (radius the bore's
   * smaller half width) loaded at its middle over the contact patch (Timoshenko and
   * Woinowsky-Krieger: M_max = W / (4 pi) ((1 + nu) ln(a / c) + 1)), sigma = 6 M / f^2 */
  const plateR = Math.min(g.Ao, g.Bo) - t, patch = Math.max(t, Math.min(plateR, 1e3 * Math.min(contact.ax, contact.ay)));
  const Mfloor = Nmax / (4 * Math.PI) * ((1 + mat.nu) * Math.log(plateR / patch) + 1);
  const floor = Math.max(t, Math.ceil(100 * Math.sqrt(6 * Mfloor * target / (mat.bendAllow * 1e-6)) - 1e-9) / 100);
  checks.push({name: "Socket floor bends", sf: mat.bendAllow * 1e-6 * floor * floor / (6 * Mfloor), kind: "tube"});
  const zTop = Math.max(c + 2 * t, ...lines.map(l => l.ear.z1), ...ties.map(tt => tt.head.z1)) + t;
  const zBot = Math.min(-g.gap - floor - 2 * t, ...lines.map(l => l.guide.z0), ...ties.map(tt => tt.base.z0)) - t;
  Object.assign(g, {zTop, zBot, floor, rimA, rimB, rimDepth: hs, cover: hs / c});
  const ok = !problems.shape.length && !problems.lines.length && !problems.ties.length;
  return {p, geo: g, mat, cap, lines, ties, screw, poses, lifts: liftsB, socket: sk, checks, problems, flags, ok, motion, edgeTension: edgeT,
          tie: {E, uts, area: cordArea, breakN: cordBreak, allow: tieAllow, rest: restT, matName: tieMat.name, est: tieMat.est.filter(k => k !== "K" && k !== "strainLim")},
          hold: {seated: restTension, beforeBreak: holdBreak, gapAtBreak: isFinite(stretchTo) ? stretchTo : 0},
          press, fills, contact, Nmax, maxLift, deadband, worstDrive, worstAt, holes: {line: dhL, cord: dhF}};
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
