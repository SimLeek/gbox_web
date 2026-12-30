/* Joint only: the oval joint's math. An oval head (half an ellipsoid on the end of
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
 * Sleeve (instead of cords): one elastomer tube over the joint, screwed to each part's side
 * at the list's angles. Taken as FIBERS strips round the oval for pull, plus Bredt shear for
 * twist. The rim's outer edge is rounded so it wraps it. Its shape: see sleeveSurface.
 * Stretched at rest enough that no side goes slack at the range's edge (auto), so it never
 * folds out; sleeveBulge measures any fold left.
 *
 * Paths: a line or cord runs straight, or, where straight would cut through a part as the
 * joint turns, wraps over the head's edge (where its side meets the dome) or the rim's outer
 * edge, crossing each where its path is shortest, taken frictionless: the head feels the
 * pull at its last touch, along the cord.
 *
 * Your loads: push (into the socket) adds to the socket's load, the tube's squeeze and the
 * friction the lines must beat; pull is held by the ties stretching alike until one breaks
 * (and lifts the head off its seat past their pull at rest: a warning); twist is checked
 * two ways, out of the socket (the oval cams up against the ties and your push) and back to
 * centre past friction (see the twist section in design).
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
/* the green bar's progress (lib/progress.js); a page from before it still works without */
const PR = need("progress.js", "progress") || {at() {}, step() {}, part: (f0, f1, fn) => fn()};
const DEG = Math.PI / 180, mm = 1e-3;
const HOLE_EXTRA = 0.4;           /* a hole for a line or cord: its diameter + this, mm (as the bevel tie hole) */
const DIRS = 24, STEPS = 8;       /* poses: axis directions round the circle, and angles out to the edge */
const FIBERS = 12;                /* a sleeve taken as this many strips round the oval */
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
/* Math.hypot for two numbers, as V8 works it out (largest first, the squares summed with
 * Kahan's compensation), so every result is the same to the last bit; inlined, it runs about
 * 5 times faster in the sleeve and route loops (perf/README.md) */
function hypot(x, y) {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ax === Infinity || ay === Infinity) return Infinity;
  if (ax !== ax || ay !== ay) return NaN;
  const max = ax > ay ? ax : ay;
  if (max === 0) return 0;
  const n0 = ax / max, n1 = ay / max;
  /* (with two terms the compensation is 0 after the first, so it drops out) */
  return Math.sqrt(n0 * n0 + n1 * n1) * max;
}
const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
const add = (u, v) => [u[0] + v[0], u[1] + v[1], u[2] + v[2]];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const len = u => Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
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
const ovalRadius = (A, B, th) => A * B / hypot(B * Math.cos(th), A * Math.sin(th));
/* tip's radius of curvature for a turn about the axis at angle al (rad) from x */
const pivotRadius = (g, al) => { const ux = -Math.sin(al), uy = Math.cos(al); return 1 / (g.c * (ux * ux / (g.a * g.a) + uy * uy / (g.b * g.b))); };
const axisOf = al => [Math.cos(al), Math.sin(al), 0];
/* the head's pose at axis angle al, turn phi (rad), before lift */
const poseOf = (g, al, phi) => turnAbout(axisOf(al), phi, [0, 0, pivotRadius(g, al)]);
const rangeAt = (p, al) => 1 / hypot(Math.cos(al) / (p.flexRange * DEG), Math.sin(al) / (p.sideRange * DEG));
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
function riseOf(q, sk) { return riseAt(q[0], q[1], q[2], sk); }
/* (the same with the point as numbers: the lift loops below call it for every sample point
 * of every pose, so it makes no arrays) */
function riseAt(x, y, qz, sk) {
  let d = 0;
  const inOval = (x / sk.Ao) ** 2 + (y / sk.Bo) ** 2 < 1, boxes = sk.boxes;
  for (let it = 0; it < 8; it++) {
    const z = qz + d;
    let want = d;
    if (inOval) {
      const s = 1 - (x / sk.A) ** 2 - (y / sk.B) ** 2, top = s > 0 ? Math.min(sk.hs, sk.zc - sk.C * Math.sqrt(s)) : sk.hs;
      if (z < top - 1e-12) want = Math.max(want, top - qz);
    }
    for (let i = 0; i < boxes.length; i++) { const bx = boxes[i]; if (z > bx.z0 + 1e-12 && z < bx.z1 - 1e-12 && inFoot(bx, x, y)) want = Math.max(want, bx.z1 - qz); }
    if (want <= d + 1e-12) break;
    d = want;
  }
  return d;
}
/* the point's place after T, as apply(T, p) works it out, term for term */
const liftOf = (T, pts, sk) => {
  const R0 = T.R[0], R1 = T.R[1], R2 = T.R[2], t = T.t;
  let d = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], p0 = p[0], p1 = p[1], p2 = p[2];
    const r = riseAt(R0[0] * p0 + R0[1] * p1 + R0[2] * p2 + t[0], R1[0] * p0 + R1[1] * p1 + R1[2] * p2 + t[1], R2[0] * p0 + R2[1] * p1 + R2[2] * p2 + t[2], sk);
    if (r > d) d = r;
  }
  return d;
};
/* the point that sets the lift: how far out from the limb's axis the head bears */
const bearingRadius = (T, pts, sk) => {
  let d = 0, r = 0;
  for (const p of pts) { const q = apply(T, p), u = riseOf(q, sk); if (u > d) { d = u; r = hypot(q[0], q[1]); } }
  return r;
};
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
/* bisection caps: measured on the default wrist, 30 N, 400 N, 6 x 4 mm and 300 x 200 mm
 * joints, a search took at most 14 steps (2^14 = range / tol), 0.5 to 12 ms an ok() call,
 * 0.15 to 0.53 s a whole design. 60 steps covers a range 2^60 (1e18) times its tol; past
 * that a double can't be split usefully anyway. A capped search still returns its safe end
 * (one where ok holds), so it errs long, never short. */
const MAX_STEPS = 60, MAX_GROW = 40;
/* largest x in [lo, hi] with ok(x) (ok true at lo, false somewhere above); null if not at lo */
function largest(ok, lo, hi, tol) {
  if (!ok(lo)) return null;
  if (ok(hi)) return hi;
  for (let n = 0; n < MAX_STEPS && hi - lo > tol; n++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
  return lo;
}
function smallest(ok, lo, hi, tol) {
  if (!ok(hi)) return null;
  if (ok(lo)) return lo;
  for (let n = 0; n < MAX_STEPS && hi - lo > tol; n++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
  return hi;
}

/* ---------- tubes ---------- */
/* oval ring, outer (A, B), wall t: area and section moduli (mm^2, mm^3) */
function ovalRing(A, B, t) {
  const a = A - t, b = B - t, area = Math.PI * (A * B - a * b);
  return {area, Zx: Math.PI / 4 * (A * B ** 3 - a * b ** 3) / B, Zy: Math.PI / 4 * (A ** 3 * B - a ** 3 * b) / A};
}

/* ---------- design ---------- */
/* a sleeve's stretch, unless you set it: the least that keeps every side of it taut at the
 * range's edge, so it never goes slack and folds. Found at the reach it gets with none, then
 * set (more stretch only lengthens the reach, which needs less) */
/* the cords' or the sleeve's thickness, unless you set it: the default (CORD_DIA, SLEEVE_T),
 * or thicker where your pull needs it at the target. The hold grows with the section (its
 * stiffness and its break both do), so one rescale lands it; a second pass checks */
const CORD_DIA = 2, SLEEVE_T = 1.5;
/* your loads, unless you set them: a human wrist's, scaled to the tube's size by its area (a
 * limb's strength goes with its section). At the bones of an adult wrist, 37 x 28 mm (the
 * distal radius), a grip loads the joint 1.5 to 2 times body weight (Gislason 2009) and a
 * one-arm dead hang pulls it one body weight; at 80 kg, 1400 N and 785 N */
/* torques each way: an adult's peak isometric wrist moments (Delp 1996, 10 men): flexion 12.2,
 * extension 7.1, radial 11.0, ulnar 9.5 N m; here flex up, flex down, side +, side -. Speeds
 * (deg/s): a wrist in daily tasks, flex 300 and side 102, each way alike */
const HUMAN = {width: 37, depth: 28, push: 1400, pull: 785,
  torques: {flexUp: 12.2, flexDown: 7.1, sideUp: 11, sideDown: 9.5}, speeds: {flexUp: 300, flexDown: 300, sideUp: 102, sideDown: 102}};
/* the four ways at centre, in the order of their axes (0, 90, 180, 270 deg) */
const WAYS = ["flexUp", "sideUp", "flexDown", "sideDown"];
const humanScale = p => (p.width * p.depth) / (HUMAN.width * HUMAN.depth);
/* the oval end, unless you set it: as big as the tube, or bigger where the head's push on its
 * socket needs it (bones bulge at their ends for the same reason). Hertz pressure in a
 * conforming cup falls about as size^(4/3), so a rescale by (target / SF)^(3/4) nearly lands
 * it; a few passes check */
const END_PASSES = 4, END_ROUNDS = 3;
function design(p) {
  const loads = Object.assign({push: null, pull: null, twist: 0, twistMult: 0.5}, p.loads || {}), scale = humanScale(p);
  const given = v => typeof v === "number" && v >= 0;
  const auto = {push: !given(loads.push), pull: !given(loads.pull)};
  if (auto.push) loads.push = Math.round(HUMAN.push * scale);
  if (auto.pull) loads.pull = Math.round(HUMAN.pull * scale);
  /* the torque the lines must give each way on top of the ties and friction: a wrist's,
   * scaled by area x arm, so size^3 (one torque for all four, from before, still reads) */
  const torques = Object.assign({}, loads.torques || {});
  auto.torques = {};
  for (const w of WAYS) {
    if (!given(torques[w]) && given(loads.torque)) torques[w] = loads.torque;
    auto.torques[w] = !given(torques[w]);
    if (auto.torques[w]) torques[w] = Math.round(HUMAN.torques[w] * Math.pow(scale, 1.5) * 10) / 10;
  }
  loads.torques = torques; delete loads.torque;
  const tube = {a: p.width / 2, b: p.depth / 2};
  const at = k => Object.assign({}, p, {loads, width: p.width * k, depth: p.depth * k, tube});
  const pressSf = S => Math.min(Infinity, ...(S.checks || []).filter(x => x.kind === "contact").map(x => x.sf));
  /* the bar's shares, from perf/progress_check.js: the first sizing, the end's rounds (each a
   * quick search and a sizing again), the whole design, and one more step when it still
   * presses too hard. A step that turns out not to be needed is skipped, so the bar jumps
   * ahead; one given too little would hold it near full while it runs */
  let k = p.end > 0 ? p.end : 1, plan = PR.part(0, 0.1, () => sizeParts(at(k), null), "sizing");
  if (!(p.end > 0)) {
    /* the pressure alone, cheap, with the thickness, stretch and line pulls just found at
     * another end: the least end (from 100 %) that passes, by growing then halving the
     * bracket to 1 %. A bigger end gives the lines longer arms, so they're sized again there,
     * and the end settled again, a few rounds; then one whole design */
    const quick = k0 => {
      const q = Object.assign(at(k0), {lines: plan.q.lines, lineDia: plan.q.lineDia, lineBreak: plan.q.lineBreak, cordDia: plan.q.cordDia, pressOnly: true});
      if (plan.q.sleeve) q.sleeve = Object.assign({}, q.sleeve, {t: plan.q.sleeve.t, stretch: plan.stretch || 0});
      return pressSf(designOne(q));
    };
    const settle = () => {
      if (quick(1) >= p.target - 1e-9) return 1;
      let lo = 1, hi = Math.max(k, 1.01);
      for (let n = 0; n < END_PASSES * 4 && quick(hi) < p.target - 1e-9; n++) { lo = hi; hi = Math.ceil(hi * 1.25 * 100) / 100; }
      while (hi - lo > 0.011) { const mid = Math.round((lo + hi) / 2 * 100) / 100; if (quick(mid) >= p.target - 1e-9) hi = mid; else lo = mid; }
      return hi;
    };
    PR.part(0.1, 0.5, () => {
      for (let round = 0; round < END_ROUNDS; round++) {
        const kn = PR.part(round / END_ROUNDS, (round + 0.2) / END_ROUNDS, settle);
        if (Math.abs(kn - k) < 0.011) break;
        k = kn;
        plan = PR.part((round + 0.2) / END_ROUNDS, (round + 1) / END_ROUNDS, () => sizeParts(at(k), plan.P));
      }
    }, "end size");
  }
  let S = PR.part(0.5, 0.75, () => finish(plan), "checks");
  /* the whole design can still press too hard (its stretch moved a little): one more step */
  if (!(p.end > 0) && pressSf(S) < p.target - 1e-9 && S.geo) {
    k = Math.ceil(k * Math.pow(p.target / pressSf(S), 3 / 4) * 100 - 1e-9) / 100;
    S = PR.part(0.75, 1, () => finish(sizeParts(at(k), plan.P)), "end size");
  }
  if (!(p.end > 0) && pressSf(S) < p.target - 1e-9 && S.flags) S.flags.push("End: " + fx(k * 100) + " % of the tube still presses too hard on its socket. A stiffer material, a cap, or less push.");
  if (S.geo) S.end = {k, auto: !(p.end > 0), tube};
  S.loads = Object.assign({}, S.loads || loads, {autoPush: auto.push, autoPull: auto.pull, autoTorques: auto.torques});
  return S;
}
/* the bevel from the oval end (radius r0 along the long axis) to the tube (r1), going away
 * from the joint: a chamfer at about 27 deg off the limb (2 mm along per 1 mm across), its
 * two edges rounded at twice the step, so the end and the tube flow into it. Points (r, w),
 * w along the limb from where the end's side stops; W its length; d how far past its start
 * the chamfer's sharp edge would be (a cord wraps there, clear of the rounding) */
function bevelProfile(r0, r1) {
  const D = Math.abs(r1 - r0), sg = Math.sign(r1 - r0);
  if (!(D > 1e-9)) return {pts: [[r0, 0]], W: 0, d: 0};
  const alpha = Math.atan(0.5), rf = 2 * D, W = 2 * rf * Math.sin(alpha) + (D - 2 * rf * (1 - Math.cos(alpha))) / Math.tan(alpha), pts = [], N = 8;
  for (let i = 0; i <= N; i++) { const f = alpha * i / N; pts.push([r0 + sg * rf * (1 - Math.cos(f)), rf * Math.sin(f)]); }
  for (let i = N; i >= 0; i--) { const f = alpha * i / N; pts.push([r1 - sg * rf * (1 - Math.cos(f)), W - rf * Math.sin(f)]); }
  /* its radius over r0 at BEVEL_STEPS even steps along it, for quick lookups */
  const tab = new Float64Array(BEVEL_STEPS + 1);
  for (let i = 0, k = 1; i <= BEVEL_STEPS; i++) { const w = W * i / BEVEL_STEPS; while (k < pts.length - 1 && pts[k][1] < w) k++; const u = Math.max(0, Math.min(1, (w - pts[k - 1][1]) / Math.max(1e-12, pts[k][1] - pts[k - 1][1]))); tab[i] = (pts[k - 1][0] + u * (pts[k][0] - pts[k - 1][0])) / r0; }
  return {pts, W, d: rf * Math.tan(alpha / 2), tab, arc: rf * Math.sin(alpha)};
}
const BEVEL_STEPS = 256;
/* its radius at w (as a fraction of r0, for any angle round the oval) */
const bevelScaleAt = (bv, r0, w) => {
  const P = bv.pts;
  if (w <= 0) return 1;
  if (bv.tab) { const x = Math.min(1, w / bv.W) * BEVEL_STEPS, i = Math.min(BEVEL_STEPS - 1, Math.floor(x)), u = x - i; return bv.tab[i] + u * (bv.tab[i + 1] - bv.tab[i]); }
  if (w >= P[P.length - 1][1]) return P[P.length - 1][0] / r0;
  for (let i = 1; i < P.length; i++) if (w <= P[i][1]) { const u = (w - P[i - 1][1]) / Math.max(1e-12, P[i][1] - P[i - 1][1]); return (P[i - 1][0] + u * (P[i][0] - P[i - 1][0])) / r0; }
  return P[P.length - 1][0] / r0;
};
/* a part's side at height z as a fraction of the end's (1 off the bevel), and its slope dr/dz
 * there over the end's radius, from the design's bevel (g.bevel from the end at g.zEndTop up
 * the head, at g.zEndBot down the socket) */
const sideScale = (g, part, z) => (!(g.bevelW > 0) ? 1 : part === "head" ? bevelScaleAt(g.bevelOf, g.a, z - g.zEndTop) : bevelScaleAt(g.bevelOf, g.a, g.zEndBot - z));
const sideSlope = (g, part, z) => (sideScale(g, part, z + 0.05) - sideScale(g, part, z - 0.05)) / 0.1;
/* the cords' or sleeve's thickness, then the auto lines' pull, at one size: the inputs for
 * the whole design, without it (see finish) */
function sizeParts(p, guessP) {
  const sleeveMode = p.hold === "sleeve", givenT = sleeveMode ? (p.sleeve || {}).t : p.cordDia;
  const base = sleeveMode ? SLEEVE_T : CORD_DIA, power = sleeveMode ? 1 : 2;
  const withSize = x => (sleeveMode ? Object.assign({}, p, {sleeve: Object.assign({}, p.sleeve, {t: x})}) : Object.assign({}, p, {cordDia: x}));
  const need = p.target * ((p.loads || {}).pull || 0);
  /* the hold alone, cheap: the sum of the ties' breaks */
  const capAt = x0 => {
    const q = withSize(x0);
    q.lines = q.lines.map(l => (typeof l.pull === "number" && l.pull > 0 ? l : Object.assign({}, l, {pull: LINE_PULL_GUESS})));
    if (!(q.lineDia > 0)) q.lineDia = LINE_DIA_MIN;
    if (sleeveMode) q.sleeve = Object.assign({}, q.sleeve, {stretch: 0});
    const C = designOne(Object.assign(q, {capOnly: true}));
    return C.hold ? C.hold.pullCap : null;
  };
  let x = typeof givenT === "number" && givenT > 0 ? givenT : base;
  if (!(typeof givenT === "number" && givenT > 0)) {
    let cap = need > 0 ? capAt(x) : null;
    for (let pass = 0; pass < 3 && cap !== null && cap < need - 1e-9; pass++) {
      x = Math.ceil(x * Math.pow(need / Math.max(cap, 1e-9), 1 / power) * 10 - 1e-9) / 10;
      cap = capAt(x);
    }
  }
  /* lines left without a pull: the least that turns it at the target (see linePullNeed),
   * found at the design it makes (a pull sizes the line's anchor and diameter, which move
   * its arm a little), a few passes to settle */
  const autoRow = l => !(typeof l.pull === "number" && l.pull > 0);
  const dAuto = !(p.lineDia > 0);
  const q = withSize(x);
  let P = null, stretch = null, reachHint = null;
  const withPull = P0 => {
    const ls = q.lines.map(l => (autoRow(l) ? Object.assign({}, l, {pull: P0, pullAuto: true}) : l));
    const top = Math.max(0, ...ls.map(l => l.pull));
    const d = dAuto ? lineDiaFor(top, p.target) : p.lineDia;
    return Object.assign({}, q, {lines: ls, lineDia: d, lineBreak: dAuto && !(p.lineBreak > 0) ? lineBreakOf(d) : p.lineBreak});
  };
  const autoStretch = sleeveMode && !(typeof (p.sleeve || {}).stretch === "number" && p.sleeve.stretch >= 0);
  if (p.lines.some(autoRow)) {
    P = guessP > 0 ? guessP : LINE_PULL_GUESS;
    for (let pass = 0; pass < LINE_PASSES; pass++) {
      PR.step(pass, LINE_PASSES);
      let r = withPull(P);
      if (autoStretch) {
        /* its stretch, found once (the lines barely move the sleeve's reach) */
        if (stretch === null) { const N = designOne(Object.assign({}, r, {sleeve: Object.assign({}, r.sleeve, {stretch: 0}), needOnly: true})); stretch = N.sleeve ? N.sleeve.need : 0; }
        r = Object.assign({}, r, {sleeve: Object.assign({}, r.sleeve, {stretch})});
      }
      const D = designOne(Object.assign({}, r, {driveOnly: true, reachHint}));
      reachHint = D.reaches;
      if (pass === 0 && D.headAt < Infinity) q.headAt = D.headAt;
      const needP = D.linePullNeed;
      if (!(needP < Infinity)) { P = null; break; }
      const next = Math.max(1, Math.ceil(needP));
      if (Math.abs(next - P) <= Math.max(1, 0.03 * P)) { P = Math.max(P, next); break; }
      P = next;
    }
  } else if (dAuto) P = 0;
  return {q: P !== null ? withPull(P) : withPull(LINE_PULL_GUESS), P, x, stretch, reachHint, auto: p.lines.some(autoRow), withPull};
}
/* the whole design from sizeParts' inputs; if a pose between the quick passes' needs more
 * pull, scale up once */
function finish(plan) {
  const target = plan.q.target;
  /* (the bar: the first pass, then each of the two more, when needed) */
  let S = PR.part(0, 0.5, () => designStretch(Object.assign({}, plan.q, {reachHint: plan.reachHint}), plan.stretch));
  let P = plan.P;
  for (let n = 0; n < 2 && plan.auto && P !== null && P > 0 && S.worstDrive < target - 1e-9; n++) {
    P = Math.ceil(P * 1.01 * target / Math.max(S.worstDrive, 1e-9));
    const S0 = S;
    S = PR.part(0.5 + 0.25 * n, 0.75 + 0.25 * n, () => designStretch(Object.assign({}, plan.withPull(P), {reachHint: plan.reachHint}), S0.sleeve ? S0.sleeve.stretch : null));
  }
  if (S.hold) S.autoSize = plan.x;
  if (plan.auto) {
    S.linePull = P;
    if (P === null && S.flags) S.flags.push("Lines: no pull turns it every way, since their own friction grows faster than their torque. A wider oval, less push or less friction.");
  }
  if (S.sleeve) strapEnds(S);
  return S;
}
/* each sleeve strap's legs end half way through the sleeve's wall at rest, so neither the
 * sleeve's display nor its export trims them (docs/cad.md). A leg is a flat band, h.wide
 * across, h.d thick along the limb; the wall curves away across that width, so the leg's end
 * follows it: rays out along the leg at points across its width (and through its thickness)
 * meet the sleeve's inner skin then its outer, and the end at each point across goes half
 * way between them. Sets each leg's end (h.ends: [v across, length from the leg's start] per
 * point, mm), its longest as its stub, and its margin (mm, from the end to the nearer skin;
 * under 0 the leg can't sit in the wall there) */
const STRAP_END_POINTS = 9;
function strapEnds(S) {
  const anchors = S.ties.flatMap(tt => [tt.head, tt.base]).filter(an => an && an.strap);
  if (!anchors.length) return;
  const sm = sleeveMesh(S, IDENTITY, SLEEVE_COLS_MIN), P = sm.positions, T = sm.triangles;
  const hits = (o, d) => {
    const out = [];
    for (let i = 0; i < T.length; i += 3) {
      const a = 3 * T[i], b = 3 * T[i + 1], c = 3 * T[i + 2];
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const h = cross(d, e2), det = dot(e1, h);
      if (Math.abs(det) < 1e-12) continue;
      const sv = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]], u = dot(sv, h) / det;
      if (u < 0 || u > 1) continue;
      const q = cross(sv, e1), v = dot(d, q) / det;
      if (v < 0 || u + v > 1) continue;
      const t = dot(e2, q) / det;
      if (t > 0) out.push(t);
    }
    /* (a ray through a shared edge meets both its triangles: once) */
    return out.sort((x, y) => x - y).filter((t, i, all) => i === 0 || t - all[i - 1] > 1e-6);
  };
  const turn = (x, y, ang) => [x * Math.cos(ang) - y * Math.sin(ang), x * Math.sin(ang) + y * Math.cos(ang)];
  for (const an of anchors) {
    const h = an.strap, tilt = h.tilt || 0, pivot = h.tilt ? h.pivot : 0;
    /* the leg's frame: u out along the slot (turned by tilt about the side's point), v across;
     * the leg starts at u = h.u - 0.5 (joint_solids.js hole) */
    const world = (u, v) => { const q = turn(u - pivot, v, tilt); return turn(q[0] + pivot, q[1], an.th); };
    const d2 = turn(...turn(1, 0, tilt), an.th), dir = [d2[0], d2[1], 0], u0 = h.u - 0.5;
    h.margins = []; h.ends = [];
    h.stubs = [-h.R, h.R].map((dz, i) => {
      const end = [];
      let margin = Infinity;
      for (let k = 0; k < STRAP_END_POINTS; k++) {
        const v = h.wide * (k / (STRAP_END_POINTS - 1) - 0.5);
        let inner = -Infinity, outer = Infinity;
        for (const fz of [-0.5, 0, 0.5]) {
          const o2 = world(u0, v), t = hits([o2[0], o2[1], h.z + dz + fz * h.d], dir);
          if (t.length < 2) { inner = Infinity; break; }
          inner = Math.max(inner, t[0]); outer = Math.min(outer, t[1]);
        }
        if (!isFinite(inner) || !isFinite(outer)) { margin = -Infinity; end.push([v, h.stubs[i]]); continue; }
        margin = Math.min(margin, (outer - inner) / 2);
        end.push([v, Math.max(0.5, (inner + outer) / 2)]);
      }
      h.margins.push(margin); h.ends.push(end);
      return Math.max(...end.map(q => q[1]));
    });
  }
}
/* a line's diameter for its pull at the target, as braided UHMWPE (Dyneema or Spectra) on
 * its nominal diameter: about LINE_STRESS (an estimate; set your line's break to check it) */
const LINE_STRESS = 1000, LINE_PULL_GUESS = 100, LINE_PASSES = 5, LINE_DIA_MIN = 0.3;     /* MPa, N */
const lineDiaFor = (P, target) => Math.max(LINE_DIA_MIN, Math.ceil(Math.sqrt(4 * target * P / (Math.PI * LINE_STRESS)) * 20 - 1e-9) / 20);
const lineBreakOf = d => LINE_STRESS * Math.PI / 4 * d * d;
function designStretch(p, known) {
  const set = (p.sleeve || {}).stretch;
  if (p.hold === "sleeve" && !(typeof set === "number" && set >= 0)) {
    /* a stretch already found for this sleeve (by the lines' passes) is used if it still
     * keeps it taut at the reach this design lands on */
    if (known >= 0) {
      const S = designOne(Object.assign({}, p, {sleeve: Object.assign({}, p.sleeve, {stretch: known})}));
      if (!S.sleeve || S.sleeve.need <= known + 1e-9) { if (S.sleeve) S.sleeve.auto = true; return S; }
    }
    const S0 = designOne(Object.assign({}, p, {sleeve: Object.assign({}, p.sleeve, {stretch: 0}), needOnly: true}));
    if (!S0.sleeve) return S0;
    /* (the head's bevel can move with the stretch, and the need with it: up to it, twice) */
    let S = PR.part(0.1, 0.6, () => designOne(Object.assign({}, p, {sleeve: Object.assign({}, p.sleeve, {stretch: S0.sleeve.need})})));
    for (let n = 0; n < 2 && S.sleeve && S.sleeve.need > S.sleeve.stretch + 1e-9; n++) S = PR.part(0.6 + 0.2 * n, 0.8 + 0.2 * n, () => designOne(Object.assign({}, p, {sleeve: Object.assign({}, p.sleeve, {stretch: S.sleeve.need})})));
    if (S.sleeve) S.sleeve.auto = true;
    return S;
  }
  return designOne(p);
}


function designOne(p) {
  const problems = {shape: [], lines: [], ties: []}, flags = [];
  const cordDia = p.cordDia > 0 ? p.cordDia : CORD_DIA;
  const mat = MA.resolve(p.mat), yieldPa = mat.bendAllow / MA.BEND_OF_YIELD, tauPa = SC.SHEAR_OF_YIELD * yieldPa, target = p.target;
  const tmin = Math.max(MT.smallestWallOf({make: p.make}), 1);
  const edgeOf = dh => Math.max(1, dh, tmin);
  const cap = p.cap ? capMaterial(p.cap.name) : null, tc = cap ? p.cap.t : 0;
  const a = p.width / 2, b = p.depth / 2, c = p.dome > 0 ? p.dome : b, gc = p.gap;
  /* the limb's tube past the anchors, the end's oval scaled (it can be bigger or smaller) */
  const ta = p.tube ? p.tube.a : a, tb = p.tube ? p.tube.b : b;
  const g = {a, b, c, gc, tc, gap: gc + tc, ta, tb};
  /* the bevel from end to tube, and where it starts: zTh on the head (up from there), zTs on
   * the socket (down from there); the end's radius everywhere until they're set */
  const bevel = bevelProfile(a, ta);
  let zTh = Infinity, zTs = -Infinity;
  const sideR = (part, th, z) => ovalRadius(a, b, th) * (part === "head" ? bevelScaleAt(bevel, a, z - zTh) : bevelScaleAt(bevel, a, zTs - z));
  if (!(c > 0) || !(a > 0) || !(b > 0)) { problems.shape.push("Width, depth and dome: over 0 mm."); return {problems, flags, ok: false}; }
  const dhL = p.lineDia + HOLE_EXTRA, dhF = cordDia + HOLE_EXTRA;
  const tieMat = SL.resolveSleeve(p.tieMat), E = p.tieE > 0 ? p.tieE : tieMat.E, uts = p.tieUts > 0 ? p.tieUts : tieMat.uts;
  const sleeveIn = p.hold === "sleeve" ? Object.assign({span: 0, stretch: 0}, p.sleeve || {}) : null;
  if (sleeveIn && !(sleeveIn.t > 0)) sleeveIn.t = SLEEVE_T;
  /* radii left empty: auto (SLEEVE_R, the lower one less where the rim's edge is thin) */
  if (sleeveIn) for (const k of ["rLow", "rUp"]) { sleeveIn[k + "Auto"] = !(typeof sleeveIn[k] === "number" && sleeveIn[k] >= 0); if (sleeveIn[k + "Auto"]) sleeveIn[k] = SLEEVE_R; }
  const pre = sleeveIn ? sleeveIn.stretch : p.stretch;
  const lines = p.lines.map((l, i) => Object.assign({}, l, {i: l.row !== undefined ? l.row : i, th: l.angle * DEG, pullAuto: !!l.pullAuto}));
  const loads = Object.assign({push: 0, pull: 0, twist: 0, twistMult: 0.5}, p.loads || {});
  /* each way's torque and speed (rad/s); one torque, or a flex and a side speed, from before, still read */
  const speedsIn = loads.speeds || {}, torquesIn = loads.torques || {};
  loads.torques = {}; loads.speeds = {};
  for (const w of WAYS) {
    const old = /^flex/.test(w) ? loads.flexSpeed : loads.sideSpeed;
    loads.speeds[w] = speedsIn[w] > 0 ? speedsIn[w] : old > 0 ? old : HUMAN.speeds[w] * DEG;
    loads.torques[w] = torquesIn[w] >= 0 ? torquesIn[w] : loads.torque >= 0 ? loads.torque : 0;
  }
  const torqueOf = m => loads.torques[WAYS[((Math.round(m / (Math.PI / 2)) % 4) + 4) % 4]];
  const anyTorque = WAYS.some(w => loads.torques[w] > 0);
  /* holding: cords, each a tie of its own; or a sleeve (an elastomer tube over the joint),
   * taken as FIBERS strips round the oval, each its share of the sleeve's section, all with
   * one reach, clamped to each part by a screw at each of the list's angles */
  const sleeve = sleeveIn;
  const rowOf = (t, j) => (t.row !== undefined ? t.row : j);
  let ties, clamps = [];
  if (sleeve) {
    /* each clamp a screw through the sleeve, or (anchor "strap") a strap of the sleeve's own
     * material, printed in place through a tie-in's U in the part */
    clamps = p.ties.map((t, j) => ({j: rowOf(t, j), th: t.angle * DEG, anchor: t.anchor === "strap" ? "strap" : "clamp", span: sleeve.span, screw: t.screw || null, loop: t.loop}));
    ties = [];
    for (let k = 0; k < FIBERS; k++) {
      const th = 2 * Math.PI * k / FIBERS;
      let ds = 0;
      for (let i = 0; i < 8; i++) {
        const t0 = th + 2 * Math.PI / FIBERS * (i / 8 - 0.5), t1 = t0 + 2 * Math.PI / FIBERS / 8;
        const P0 = ovalRadius(a, b, t0), P1 = ovalRadius(a, b, t1);
        ds += hypot(P1 * Math.cos(t1) - P0 * Math.cos(t0), P1 * Math.sin(t1) - P0 * Math.sin(t0));
      }
      ties.push({j: k, th, anchor: "fiber", fiber: true, span: sleeve.span, area: sleeve.t * ds});
    }
  } else ties = p.ties.map((t, j) => Object.assign({}, t, {j: rowOf(t, j), th: t.angle * DEG, area: Math.PI / 4 * cordDia ** 2}));
  /* each tie: break, its limit at the target, and its pull at rest: E A x stretch (L0 - Lf = pre Lf) */
  for (const tt of ties) { tt.breakN = uts * tt.area * 1e-6; tt.allow = tt.breakN / target; tt.rest = E * tt.area * 1e-6 * pre; }
  const holdBreak0 = ties.reduce((s0, tt) => s0 + tt.breakN, 0);
  /* the hold pulled straight out: like ties share one stretch and break together, so it is
   * the sum of their breaks (pullCapOf below, once they're placed, says the same) */
  if (p.capOnly) return {p, hold: {pullCap: holdBreak0}, problems, flags, ok: false};
  /* what anchors in the parts: the cords' own ends, or the sleeve's clamps */
  const anchored = sleeve ? clamps : ties;
  /* a strap: a flat band of the sleeve itself through a flat U (a slot) printed round it
   * with the hole's clearance. Its two legs together are as strong as the clamp's share of
   * the sleeve, so the sleeve breaks first: each leg's section is half the share's. A slot
   * tears out over the same skin as a round hole of its thickness, so the U is sized alike.
   * As thin as the sleeve, unless the side curves away more than that across its width (its
   * legs then couldn't both reach the sleeve and stay inside it): thicker, so narrower */
  const legArea = sleeve ? holdBreak0 / clamps.length / (uts * 1e-6) / 2 : 0;
  const bandOf = spreadOver => {
    for (let tb = sleeve.t; ; tb += 0.1) {
      const w = Math.max(tb, Math.ceil(legArea / tb * 10 - 1e-9) / 10);
      if (spreadOver(w) <= 0.8 * sleeve.t || w <= tb) return {t: Math.round(tb * 10) / 10, w};
    }
  };
  const dhOf = tt => (tt.anchor === "strap" ? sleeve.t + HOLE_EXTRA : dhF);

  /* ---------- anchors: cut into the head's and the socket's sides, no tabs ----------
   * The socket's outside is the head's oval, so a line or cord runs straight down one
   * smooth side at its angle, and the oval's radius there (rHead) is its arm. Ties hold
   * nearest the joint: each cord from an anchor in the socket's side, e below the rim, to
   * one in the head's side, e above the dome's base. Lines anchor in the head's side past
   * the ties and run down the socket's side to their motors (mounted later), so a full
   * cover over the ties never crosses them. */
  const rHead = th => ovalRadius(a, b, th);
  const floorMin = tmin;
  /* screws: each anchor's own (M2 and up), the smallest that holds its load at the target:
   * a line's pull, a cord's break (so the cord fails first) or a clamp's share of the
   * sleeve's; or the one size you set. Shear in the screw, and the plastic bearing on 2
   * diameters of thread. P is the load over the target, as the tie-in's */
  const engageOf = s => 2 * s.d;
  const screwSf = (s, P) => Math.min(SC.SHEAR_OF_YIELD * SC.STEEL_YIELD * s.As * 1e-6 / P, yieldPa * s.d * engageOf(s) * 1e-6 / P);
  const named = p.screw ? SC.screwNamed(p.screw) : null;
  const screwFor = (P, own) => (own && SC.screwNamed(own)) || named || SC.SCREWS.find(sz => sz.d >= 2 && screwSf(sz, P * target) >= 1) || SC.SCREWS[SC.SCREWS.length - 1];
  /* the screw's head and the line or cord under it sit flush, in a counterbore */
  const cbDia = sz => SC.counterboreDiameter(sz), cbDepth = (sz, cord) => SC.counterboreDepth(sz) + cord;
  /* a tie-in U: one round arc, a half circle of radius R (to the hole's centre) from the
   * face in and back out, so a wire threads through with no sharp turn. The cord tears out
   * through the skin over the arc, shearing two planes each the skin's area between the
   * hole and the face: A = R^2 asin(z0 / R) - h z0, h the hole's radius, z0 = sqrt(R^2 - h^2).
   * T = 0.577 x yield x A. R is the smallest from 2 hole widths (skin 1.5 widths deep at the
   * middle) that holds the load at the target */
  const arcSkin = (R, h) => { const z0 = Math.sqrt(Math.max(0, R * R - h * h)); return R * R * Math.asin(Math.min(1, z0 / R)) - h * z0; };
  const uOf = (dh, P, loop) => {
    /* (a loop you set: its diameter, hole centre to hole centre, at least two holes wide) */
    if (loop > 0) { const R = Math.max(loop / 2, dh); return {R, e: R - dh / 2, capacity: tauPa * arcSkin(R, dh / 2) * 1e-6}; }
    const ok = R => tauPa * arcSkin(R, dh / 2) * 1e-6 >= P * target;
    let R = 2 * dh;
    if (!ok(R)) { let hi = 2 * R; for (let n = 0; n < MAX_GROW && !ok(hi); n++) hi *= 2; R = smallest(ok, R, hi, 0.005) || hi; }
    R = Math.ceil(R * 100 - 1e-9) / 100;
    return {R, e: R - dh / 2, capacity: tauPa * arcSkin(R, dh / 2) * 1e-6};
  };
  /* an anchor in a part's side at angle th, the line or cord (diameter cord, hole dh)
   * meeting it at zf: on the head from below, its holes going up the limb; on the socket
   * from above, going down. A U's legs go in square to the side, one past the other along
   * the limb, joined by a tunnel along the limb inside the wall; a screw goes in square to
   * the side, its head in a counterbore */
  function sideAnchor(part, kind, th, zf, dh, cord, P, own, loop) {
    /* on a bevel a screw's head sits on a flat seat cut square to it, as deep as the side's
     * lowest under the head (top: its highest) */
    const seatOf = (z, d) => { let lo = Infinity, hi = 0; for (let k = 0; k <= 8; k++) { const v = sideR(part, th, z - d / 2 + d * k / 8); lo = Math.min(lo, v); hi = Math.max(hi, v); } return {r: lo, top: hi}; };
    const dir = part === "head" ? 1 : -1, edge = edgeOf(dh), out = {part, kind, th, zf, dh, P, holes: []};
    let zFar, r = sideR(part, th, zf);
    if (kind === "clamp") {
      /* a sleeve's clamp: a tapped hole square to the side, the screw through the sleeve */
      const sz = screwFor(P, own), cbd = cbDia(sz), zc0 = zf + dir * cbd / 2, st = seatOf(zc0, cbd);
      r = st.r;
      if (st.top > r + 0.05) out.holes.push({axis: "u", u0: r, u1: st.top + 1, v: 0, z: zc0, d: cbd});
      out.rTop = st.top;
      out.holes.push({axis: "u", u0: r - engageOf(sz) - 0.5, u1: r + 1, v: 0, z: zc0, d: sz.tap});
      zFar = zf + dir * cbd;
      Object.assign(out, {depth: engageOf(sz) + 0.5, half: cbd / 2 + edge, capacity: screwSf(sz, 1), screw: sz, zScrew: zc0});
    } else if (kind === "screw") {
      const sz = screwFor(P, own), cbd = cbDia(sz), cbz = cbDepth(sz, cord), zc0 = zf + dir * cbd / 2, st = seatOf(zc0, cbd);
      r = st.r;
      out.holes.push({axis: "u", u0: r - cbz, u1: st.top + 1, v: 0, z: zc0, d: cbd});
      out.holes.push({axis: "u", u0: r - cbz - engageOf(sz) - 0.5, u1: r - cbz + 0.01, v: 0, z: zc0, d: sz.tap});
      zFar = zf + dir * cbd;
      Object.assign(out, {depth: cbz + engageOf(sz) + 0.5, half: cbd / 2 + edge, capacity: screwSf(sz, 1), screw: sz});
    } else {
      /* on a bevel the side changes along the U: it sits at the narrowest, and each leg runs
       * straight out to the side where it opens */
      const strap = kind === "strap";
      /* a strap's flat slot goes in square to the side, not to the axis (an oval's side is
       * slanted off its radius between the axes): its frame turns by tilt about the side's
       * point at th, at zf. Its u is still counted from the axis, along that square */
      const rho0 = sideR(part, th, zf), at = ph => [sideR(part, ph, zf) * Math.cos(ph), sideR(part, ph, zf) * Math.sin(ph)];
      const P0 = at(th), Pd = at(th + 1e-4), tl = Math.hypot(Pd[0] - P0[0], Pd[1] - P0[1]);
      const tan = [(Pd[0] - P0[0]) / tl, (Pd[1] - P0[1]) / tl], nrm = [tan[1], -tan[0]];
      const tilt = strap ? Math.atan2(nrm[1], nrm[0]) - th : 0;
      /* the side's depth at z: on th itself, or across a width w (square to the side), lowest
       * and highest, where the oval curves away */
      const across = (z, w) => {
        if (!(w > 0)) { const v0 = sideR(part, th, z); return {lo: v0, hi: v0}; }
        let lo = Infinity, hi = -Infinity;
        for (let k = -48; k <= 48; k++) {
          const ph = th + k * 0.6 / 48, rho = sideR(part, ph, z), d = [rho * Math.cos(ph) - P0[0], rho * Math.sin(ph) - P0[1]];
          const u = rho0 + d[0] * nrm[0] + d[1] * nrm[1], v = d[0] * tan[0] + d[1] * tan[1];
          if (Math.abs(v) <= w / 2) { lo = Math.min(lo, u); hi = Math.max(hi, u); }
        }
        return {lo, hi};
      };
      /* (a strap's band and slot, and the slot's thickness as the hole's) */
      const band = strap ? bandOf(w => { const q = across(zf, w); return q.hi - q.lo; }) : null;
      const slot = band ? {t: band.t + HOLE_EXTRA, w: band.w + HOLE_EXTRA} : null;
      if (strap) dh = slot.t;
      const wide = strap ? slot.w + 1 : 0;
      const U = uOf(dh, P, loop), zm = zf + dir * (U.R + dh / 2);
      for (let k = 0; k <= 8; k++) r = Math.min(r, across(zf + dir * 2 * (U.R + dh / 2) * k / 8, wide).lo);
      const stub = z => Math.max(1.5, across(z, wide).hi - r + 1.5);
      const turn = strap ? {tilt, pivot: rho0} : {};
      out.holes.push(Object.assign({axis: "arc", u: r, v: 0, z: zm, R: U.R, d: dh, wide: strap ? slot.w : 0, stubs: [stub(zm - U.R), stub(zm + U.R)]}, turn));
      /* a sleeve's strap: the band in the same U, its legs out into the sleeve's wall */
      if (strap) {
        /* (its legs end inside the sleeve's wall: a first guess here, half way through the
         * wall off the side; strapEnds sets them from the sleeve's own surface once it's known) */
        const toWall = z => { const q = across(z, band.w); return (q.hi + q.lo + sleeve.t) / 2 + SLEEVE_GAP - r + 0.5; };
        out.strap = Object.assign({axis: "arc", u: r, v: 0, z: zm, R: U.R, d: band.t, wide: band.w, stubs: [toWall(zm - U.R), toWall(zm + U.R)]}, turn);
      }
      zFar = zm + dir * (U.R + dh / 2);
      /* (sink: how far under the side at th its face starts, where the side curves away across it) */
      if (strap) Object.assign(out, {band, slot, edge: edgeOf(dh), sink: Math.max(0, rho0 - r)});
      Object.assign(out, {depth: U.R + dh / 2, half: (strap ? slot.w : dh) / 2 + edgeOf(dh), capacity: U.capacity, post: U.e, arcRadius: U.R, spacing: 2 * U.R});
    }
    Object.assign(out, {r, z0: Math.min(zf, zFar), z1: Math.max(zf, zFar)});
    out.holdSf = P > 0 ? out.capacity / P : Infinity;
    return out;
  }

  /* the turn speed you want each way: flex and side, an ellipse between (like the range) */
  const wantSpeed = m => { const sp = loads.speeds, c0 = Math.cos(m), s0 = Math.sin(m); return 1 / hypot(c0 / (c0 >= 0 ? sp.flexUp : sp.flexDown), s0 / (s0 >= 0 ? sp.sideUp : sp.sideDown)); };   /* rad/s */
  for (const l of lines) { l.speedAuto = !(typeof l.speed === "number" && l.speed > 0); l.auto = !(l.distance > 0); }
  /* each line's radius where it anchors (the end's until it's placed, then the head's side
   * there, on the bevel or the tube), its torque and speed at centre */
  const lineOffsets = rAt => { for (const l of lines) {
    l.offset = rAt(l);
    /* a line left without a speed: fast enough for your turn speed every way it helps. At
     * rest it runs straight down the side, so its arm about the axis at m is r sin(m - th) */
    if (l.speedAuto) {
      l.speed = 0;
      for (let i = 0; i < 4 * DIRS; i++) { const m = 2 * Math.PI * i / (4 * DIRS), arm = l.offset * Math.sin(m - l.th); if (arm > 0) l.speed = Math.max(l.speed, wantSpeed(m) * arm); }
      l.speed = Math.ceil(l.speed - 1e-9);
    }
    l.torque = l.pull * l.offset * mm;                         /* N m */
    l.rpm = l.speed / l.offset * 60 / (2 * Math.PI);
  } };
  /* (until they're placed: past a bevel, on the tube, where they nearly always end up; the
   * wall is checked again once they are) */
  lineOffsets(l => (bevel.W > 0 ? ovalRadius(ta, tb, l.th) : rHead(l.th)));
  /* an anchor holds its cord's break, so the cord fails first; a clamp its share of the sleeve's */
  const loadOf = tt => (sleeve ? holdBreak0 / clamps.length : tt.breakN) / target;

  /* walls: the thinnest from tmin that holds the tube each way the lines pull and keeps
   * the deepest anchor off the bore. Head and socket share the oval and the wall */
  const restSum = ties.reduce((s0, tt) => s0 + tt.rest, 0) + loads.push;
  const tubeLoads = [];
  /* (the lines' radii are the end's until they're placed, so the wall is sized with the
   * longest arms; the check at the end uses where they anchor) */
  const buildTubeLoads = () => { tubeLoads.length = 0; for (let i = 0; i < DIRS; i++) {
    const m = axisOf(2 * Math.PI * i / DIRS);
    let N = restSum, Mx = 0, My = 0;
    for (const l of lines) {
      const P = [l.offset * Math.cos(l.th), l.offset * Math.sin(l.th)];
      /* at rest a line's arm about m: its point crossed with -z, along m */
      if (P[1] * m[0] - P[0] * m[1] < -1e-9) continue;
      N += l.pull; Mx += l.pull * P[1]; My += l.pull * P[0];
    }
    tubeLoads.push({N, Mx: Math.abs(Mx), My: Math.abs(My)});
  } };
  buildTubeLoads();
  const tubeSf = (A, B, t) => {
    const s = ovalRing(A, B, Math.min(t, Math.min(A, B)));
    let worst = 0;
    for (const L of tubeLoads) worst = Math.max(worst, (L.N / s.area + L.Mx / s.Zx + L.My / s.Zy) * 1e6);
    return worst > 0 ? mat.bendAllow / worst : Infinity;
  };
  const wallSf = w => Math.min(tubeSf(a, b, w), tubeSf(ta, tb, w));
  let t = p.wall > 0 ? p.wall : smallest(w => wallSf(w) >= target, tmin, Math.min(a, b, ta, tb), 0.01);
  if (t === null) t = Math.min(a, b, ta, tb);
  /* the deepest anchor, and whose it is (named if it can't fit) */
  const depths = lines.map(l => ({an: sideAnchor("head", l.anchor, l.th, 0, dhL, p.lineDia, l.pull, l.screw, l.loop), name: "Line " + (l.i + 1)}))
    .concat(anchored.map(tt => ({an: sideAnchor("head", tt.anchor, tt.th, 0, dhOf(tt), cordDia, loadOf(tt), tt.screw, tt.loop), name: (sleeve ? "Clamp " : "Tie ") + (tt.j + 1)})));
  const deepOf = an => an.depth + (an.sink || 0);
  const deepAt = depths.reduce((w, d) => (!w || deepOf(d.an) > deepOf(w.an) ? d : w), null), deepest = deepAt ? Math.max(0, deepOf(deepAt.an)) : 0;
  const holesNeed = deepest > 0 ? deepest + floorMin : 0;
  /* (no more than solid: past that the anchors don't fit, and that's said) */
  const solidT = Math.min(a, b, ta, tb);
  if (!(p.wall > 0)) t = Math.min(solidT, Math.ceil(Math.max(t, holesNeed) * 100 - 1e-9) / 100);
  else if (p.wall < holesNeed - 1e-9) problems.shape.push("Wall " + fx(p.wall) + " mm is too thin for the anchors: at least " + fx(Math.ceil(holesNeed * 100) / 100) + " mm, or unlock it.");
  if (holesNeed > solidT + 1e-9) {
    const an = deepAt.an, what = an.screw ? "'s " + an.screw.name + " screw" : "'s tie-in";
    problems.shape.push(deepAt.name + what + " needs " + fx(Math.ceil(holesNeed * 100) / 100) + " mm of wall, more than the " + fx(solidT) + " mm tube holds solid: " + (an.screw ? "a smaller screw or a tie-in" : "a thinner line or cord, or a screw") + ", less pull, or a bigger oval.");
  }
  g.t = t; g.Ao = a; g.Bo = b;
  /* a wall that leaves under a floor's worth of bore makes the head solid */
  g.headSolid = t >= Math.min(a, b, ta, tb) - floorMin;
  /* the bore runs through both, so it fits the narrower */
  g.boreA = Math.max(0, Math.min(a, ta) - t); g.boreB = Math.max(0, Math.min(b, tb) - t);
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
  PR.at(0.05);
  g.hs = hs;
  /* the head on its socket: every line pulling, the ties at rest and your push, as Hertz
   * contact in the conforming cup (or spread over the whole cup once it fills it) */
  const pressOf = () => {
    const Nall = lines.reduce((s0, l) => s0 + l.pull, 0) + ties.reduce((s0, tt) => s0 + tt.rest, 0) + loads.push;
    const runA = a + gc, runB = b + gc, runC = c + gc;
    const capE = cap ? cap.E : mat.E, capNu = cap ? cap.nu : mat.nu;
    const contact = hertz(Nall, [a * a / c, b * b / c], [runA * runA / runC, runB * runB / runC], mat.E, mat.nu, capE, capNu);
    const rimHalf = (A, C) => A * Math.sqrt(Math.max(0, 1 - ((hs - c) / C) ** 2));
    const rimA = rimHalf(runA, runC), rimB = rimHalf(runB, runC), socketArea = Math.PI * rimA * rimB;
    let press = contact.pmax, fills = false;
    if (!(contact.ax * 1e3 < rimA && contact.ay * 1e3 < rimB)) { press = Math.max(press, 1.5 * Nall / (socketArea * 1e-6)); fills = true; }
    /* pitting: the contact stress against 0.5 x tensile (as the gear pages), for the head and
     * socket and for a cap in between */
    return {Nall, contact, rimA, rimB, press, fills, sf: mat.contactAllow / press, capSf: cap ? cap.allow / press : Infinity};
  };
  if (p.pressOnly) { const q0 = pressOf(); return {p, checks: [{name: "Head on socket: pitting", sf: q0.sf, kind: "contact"}, {name: "Cap: pitting", sf: q0.capSf, kind: "contact"}], problems, flags, ok: false}; }
  if (sleeve) {
    const edge = Math.min(a, b) - (Math.min(a, b) + g.gap) * Math.sqrt(Math.max(0, 1 - ((hs - c) / (c + g.gap)) ** 2));
    const fit = Math.floor((edge - tmin) * 100) / 100;
    if (sleeve.rLowAuto && sleeve.rLow > fit) sleeve.rLow = Math.max(RIM_ROUND_MIN, fit);
    if (rimRound(sleeve) > edge - tmin + 1e-9) problems.ties.push("Sleeve: lower radius " + fx(sleeve.rLow) + " mm is too big for the rim's edge: at most " + fx(Math.max(0, Math.floor((edge - tmin) * 100) / 100)) + " mm.");
    if (sleeve.span > 0 && sleeve.rLow + sleeve.rUp > sleeve.span) problems.ties.push("Sleeve: lower and upper radii, " + fx(sleeve.rLow + sleeve.rUp) + " mm together, don't fit its span of " + fx(sleeve.span) + " mm.");
  }
  const sk = socketOf(g, hs), liftsB = domeLifts(g, poses, sk, pts.dome);
  if (!clears(g, poses, sk, liftsB, pts.neck)) problems.shape.push(p.rim > 0 ? "Rim " + fx(hs) + " mm: the head's tube rests on it in the range. Lower it, or unlock it." : "The head's tube hits the socket even with the rim at the tip: less range or a taller dome.");
  /* the socket's inside at height z along angle th: its hollow down to its bottom, then
   * the bore (taken from just under the hollow, a floor's worth to spare) */
  const insideAt = (z, th) => {
    if (z >= -g.gap) { const q = Math.sqrt(Math.max(0, 1 - ((z - c) / (c + g.gap)) ** 2)); return ovalRadius((a + g.gap) * q, (b + g.gap) * q, th); }
    return g.boreA > 0 && g.boreB > 0 ? ovalRadius(g.boreA, g.boreB, th) : 0;
  };
  /* a socket anchor clears the inside by tmin all along its height */
  const sockFits = an => {
    for (let k = 0; k <= 12; k++) { const z = an.z0 + (an.z1 - an.z0) * k / 12; if (an.r - an.depth < insideAt(z, an.th) + floorMin - 1e-9) return false; }
    return true;
  };

  const tieOff = sleeve ? 0 : cordDia / 2, lineOff = p.lineDia > 0 ? p.lineDia / 2 : 0;
  const RT = router(g, bevel, {tieOff, lineOff}), buildRings = RT.clear;
  buildRings();
  /* where the bevels start. Socket, auto: as near the rim as its side stays tmin outside the
   * cup (or the bore) all down the bevel. Head, auto: at the dome's base, or, where the tube
   * is wider than the end, as near as the widening clears the rim over the range. A set
   * bevel is that far from the dome's base and from the rim. With a sleeve, both past it */
  const sockClear = z0 => {
    for (let k = 0; k <= 24; k++) {
      const w = (bevel.W + 1) * k / 24, z = z0 - w, sc = bevelScaleAt(bevel, a, w);
      for (const th of [0, Math.PI / 2]) if (ovalRadius(a, b, th) * sc - insideAt(z, th) < tmin - 1e-9) return false;
    }
    return true;
  };
  const headClear = z0 => {
    if (!(ta > a)) return true;
    const neck = [], H = bevel.W + Math.max(a, b, c);
    for (let k = 0; k <= 12; k++) for (let j = 0; j < 36; j++) {
      const f = 2 * Math.PI * j / 36, z = c + H * k / 12, sc = bevelScaleAt(bevel, a, z - z0);
      neck.push([a * sc * Math.cos(f), b * sc * Math.sin(f), z]);
    }
    return clears(g, poses, sk, liftsB, neck);
  };
  const setBevels = () => {
    if (!(bevel.W > 0)) { zTh = Infinity; zTs = -Infinity; Object.assign(g, {zEndTop: zTh, zEndBot: zTs}); buildRings(); return; }
    /* (with a sleeve, below the rim's rounded edge) */
    const lo = -g.gap - bevel.W - 1, far = c + 3 * Math.max(a, b, c), rimTop = sleeve ? hs - rimRound(sleeve) : hs;
    const zsAuto = sockClear(rimTop) ? rimTop : largest(sockClear, lo, rimTop, 0.05);
    const zhAuto = headClear(c) ? c : smallest(headClear, c, far, 0.05);
    if (typeof p.bevel === "number" && p.bevel >= 0) {
      zTh = c + p.bevel; zTs = hs - p.bevel;
      if (!sockClear(zTs) || zTs > rimTop + 1e-9) problems.shape.push("Bevel: " + fx(p.bevel) + " mm brings the socket's side too near its cup: at least " + fx(Math.ceil((hs - zsAuto) * 10) / 10) + " mm, or unlock it.");
      if (!headClear(zTh)) problems.shape.push("Bevel: " + fx(p.bevel) + " mm lets the head's wider tube hit the rim: at least " + fx(zhAuto === null ? 0 : Math.ceil((zhAuto - c) * 10) / 10) + " mm, or unlock it.");
    } else {
      zTs = zsAuto === null ? lo : Math.floor(zsAuto * 10 + 1e-9) / 10;
      zTh = zhAuto === null ? far : Math.ceil(zhAuto * 10 - 1e-9) / 10;
      if (zhAuto === null) problems.shape.push("The head's wider tube hits the rim at any bevel: a smaller tube or less range.");
    }
    Object.assign(g, {zEndTop: zTh, zEndBot: zTs, bevel: bevel.pts, bevelW: bevel.W, bevelOf: bevel});
    buildRings();
  };
  setBevels();
  PR.at(0.1);
  const route = RT.route;
  const tieRouteOf = RT.tieRoute;
  const cordLength = (T, tt, e) => tieRouteOf(T, tt, e).L;
  const posed = poses.map((q, i) => { const P = poseOf(g, q.al, q.phi); return {R: P.R, t: add(P.t, [0, 0, liftsB[i]])}; });
  /* ties: the shortest reach e (each end from the joint) that keeps the cord under its
   * limit over the range and the socket's anchor clear of its hollow. A sleeve's strips
   * share one reach, and its clamps sit there */
  const setTie = (tt, e) => {
    tt.e = e; tt.L0 = cordLength(IDENTITY, tt, e); tt.Lf = tt.L0 / (1 + pre); tt.k = E * tt.area * 1e-6 / tt.Lf;
    if (tt.fiber) return;
    tt.head = sideAnchor("head", tt.anchor, tt.th, c + e, dhOf(tt), cordDia, loadOf(tt), tt.screw, tt.loop);
    tt.base = sideAnchor("socket", tt.anchor, tt.th, hs - e, dhOf(tt), cordDia, loadOf(tt), tt.screw, tt.loop);
  };
  const placeClamps = e => {
    for (const cl of clamps) { setTie(cl, e); cl.k = 0; }
    if (!sleeve) return;
    const edge = edgeOf(dhF);
    sleeve.e = e;
    sleeve.zLow = Math.min(...clamps.map(cl => cl.base.z0)) - edge;
    sleeve.zHigh = Math.max(...clamps.map(cl => cl.head.z1)) + edge;
  };
  const tensionOk = (tt, e) => {
    const L0 = cordLength(IDENTITY, tt, e), Lf = L0 / (1 + pre), k = E * tt.area * 1e-6 / Lf;
    for (const T of posed) if (k * (cordLength(T, tt, e) - Lf) > tt.allow) return false;
    return true;
  };
  const fits = (tt, e) => sockFits(sideAnchor("socket", tt.anchor, tt.th, hs - e, dhOf(tt), cordDia, loadOf(tt), tt.screw, tt.loop));
  const e0 = Math.max(edgeOf(dhF), cordDia, sleeve ? Math.max(rimRound(sleeve), sleeve.rUp) : 0), eMax = 20 * Math.max(a, b, c) + 100;
  /* one reach for a group (a cord alone, or the sleeve's strips with its clamps) */
  /* a sleeve's head end, at reach x, has to stay out of the socket's mouth at every pose,
   * by the sleeve's thickness and its gap, or the sleeve would be pinched between the parts:
   * above the rim, or outside the oval */
  const room = sleeve ? sleeve.t + SLEEVE_GAP : 0, around = [];
  for (let j = 0; j < 24; j++) { const f = 2 * Math.PI * j / 24; around.push([a * Math.cos(f), b * Math.sin(f)]); }
  const headEndClear = x => posed.every(T => around.every(([px, py]) => {
    const sc = bevelScaleAt(bevel, a, c + x - zTh), q = apply(T, [px * sc, py * sc, c + x]);
    return q[2] >= hs + room || hypot(q[0] / a, q[1] / b) * a >= a + room;
  }));
  /* a reach found by an earlier pass at the same size (the lines don't change it) is kept */
  const reachOf = (group, anchors, span, name, what, hint) => {
    if (hint > 0 && !(span > 0)) return hint;
    const ok = x => group.every(tt => tensionOk(tt, x)) && anchors.every(tt => fits(tt, x)) && (!sleeve || headEndClear(x));
    let e = span > 0 ? (span - (c - hs)) / 2 : smallest(ok, e0, eMax, 0.05);
    /* (none fits: the shortest that keeps the tension, or the shortest of all, rather than a
     * run off to the limit) */
    if (e === null) { e = smallest(x => group.every(tt => tensionOk(tt, x)), e0, eMax, 0.05) || e0; problems.ties.push(name + ": no span keeps the " + what + " under its limit over the range. Less range, less stretch or a stronger " + what + "."); }
    if (!(span > 0)) e = Math.ceil(e * 10 - 1e-9) / 10;
    if (span > 0) {
      if (e < e0 - 1e-9) problems.ties.push(name + ": span " + fx(span) + " mm is too short to anchor: at least " + fx(c - hs + 2 * e0) + " mm.");
      else if (!group.every(tt => tensionOk(tt, e))) problems.ties.push(name + ": span " + fx(span) + " mm over-stretches the " + what + " in the range. Clear it for auto.");
      else if (!anchors.every(tt => fits(tt, e))) problems.ties.push(name + ": its socket anchor breaks into the hollow. A longer span, a smaller " + (sleeve ? "screw" : "cord") + " or clear it for auto.");
      else if (sleeve && !headEndClear(e)) problems.ties.push(name + ": span " + fx(span) + " mm lets the turned head pinch the sleeve against the rim. A longer span, or clear it for auto.");
    }
    return e;
  };
  /* ---------- motion: ties' energy, lines' torque ---------- */
  /* a sleeve also takes twist in shear, as a thin closed tube (Bredt): torque = G J psi / L,
   * G = E / 3 (rubber, nu = 0.5), J = 4 Am^2 t / Pm, Am and Pm the area inside and the
   * perimeter of the oval through the sleeve's middle. Cords take twist only by leaning */
  const sleeveRing = sleeve ? (() => {
    const A = a + sleeve.t / 2, B = b + sleeve.t / 2, hh = ((A - B) / (A + B)) ** 2;
    const Pm = Math.PI * (A + B) * (1 + 3 * hh / (10 + Math.sqrt(4 - 3 * hh)));   /* Ramanujan */
    return {Am: Math.PI * A * B, Pm, J: 4 * (Math.PI * A * B) ** 2 * sleeve.t / Pm};
  })() : null;
  const twistStiff = () => (sleeve ? E / 3 * 1e-6 * sleeveRing.J / ties[0].Lf : 0);    /* N mm per rad */
  /* the twist about the limb in a pose (swing-twist): 2 atan2(qz, qw) */
  const twistOf = T => { const R = T.R, qw = 0.5 * Math.sqrt(Math.max(1e-12, 1 + R[0][0] + R[1][1] + R[2][2])); return 2 * Math.atan2((R[1][0] - R[0][1]) / (4 * qw), qw); };
  const energy = T => {
    let Ue = 0, Nz = 0;
    for (const tt of ties) {
      const R = tieRouteOf(T, tt, tt.e), s = R.L - tt.Lf;
      if (s > 0) { Ue += 0.5 * tt.k * s * s; Nz -= tt.k * s * R.u[2]; }
    }
    if (sleeve) Ue += 0.5 * twistStiff() * twistOf(T) ** 2;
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
  const lineStart = RT.lineStart, footOut = RT.footOut;
  const lineArms = T => lines.map(l => route(T, l.th, lineStart(l), lineEnd(l), true, lineOff));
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
      const need = Math.max(0, tieTorque(T, m)) + mu * (Npull + en.Nz + loads.push) * pivotRadius(g, m) * mm, r = need > 0 ? avail / need : Infinity;
      if (r < worst.r) worst = {r, al: poses[i].al, phi: poses[i].phi, m, avail, need};
    }
    return worst;
  };
  /* the least pull for the lines you left empty (all alike) that turns it every way at
   * every angle with the target to spare: at each pose and way, the lines that help give
   * P x their arms, and their pull adds P to the friction they must beat, so
   *   P (sum arm - target mu n rho) >= target (ties + mu (N_fixed + Nz + push) rho) - fixed's torque.
   * Infinity where the auto lines can't help, or their own friction grows faster than their torque */
  /* at centre, flexing and turning to the side each way, the lines also give your torque on
   * top of the ties and friction (a wrist's strength is measured there) */
  const CENTRE_WAYS = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2];
  const centreNeedOf = (arms, m, Npull, en) => Math.max(0, tieTorque(IDENTITY, m)) + mu * (Npull + en.Nz + loads.push) * pivotRadius(g, m) * mm + torqueOf(m);
  const linePullNeed = only => {
    const isAuto = l => l.pullAuto;
    if (!lines.some(isAuto)) return 0;
    let P = 0;
    if (anyTorque) {
      const arms = lineArms(IDENTITY), en = energy(IDENTITY);
      for (const m of CENTRE_WAYS) {
        let availF = 0, Nf = 0, armA = 0, nA = 0;
        for (let k = 0; k < lines.length; k++) {
          const arm = armAbout(arms[k], m, 0);
          if (!(arm > 0)) continue;
          if (isAuto(lines[k])) { armA += arm; nA++; } else { availF += lines[k].pull * arm; Nf += lines[k].pull; }
        }
        const rho = pivotRadius(g, m), want = target * (centreNeedOf(arms, m, Nf, en) / mm) - availF;
        if (want <= 0) continue;
        const per = armA - target * mu * nA * rho;
        if (!(per > 0)) return Infinity;
        P = Math.max(P, want / per);
      }
    }
    for (let i = 0; i < posed.length; i++) {
      if (only && !only(i)) continue;
      const T = posed[i], lift = liftsB[i], en = energy(T), arms = lineArms(T);
      for (const m of DIR_SET) {
        let availF = 0, Nf = 0, armA = 0, nA = 0;
        for (let k = 0; k < lines.length; k++) {
          const arm = armAbout(arms[k], m, lift);
          if (!(arm > 0)) continue;
          if (isAuto(lines[k])) { armA += arm; nA++; } else { availF += lines[k].pull * arm; Nf += lines[k].pull; }
        }
        const rho = pivotRadius(g, m), want = target * (Math.max(0, tieTorque(T, m)) / mm + mu * (Nf + en.Nz + loads.push) * rho) - availF;
        if (want <= 0) continue;
        const per = armA - target * mu * nA * rho;
        if (!(per > 0)) return Infinity;
        P = Math.max(P, want / per);
      }
    }
    return P;
  };
  /* lines anchor past the ties on the head: auto ones just past the highest tie anchor */
  const placeLines = () => {
    const tieTop = sleeve ? sleeve.zHigh : Math.max(c, ...ties.map(tt => tt.head.z1));
    for (const l of lines) {
      const zf = l.auto ? Math.ceil((tieTop + edgeOf(dhL)) * 10 - 1e-9) / 10 : c + l.distance;
      l.zA = zf; l.distance = zf - c;
      l.ear = sideAnchor("head", l.anchor, l.th, zf, dhL, p.lineDia, l.pull, l.screw, l.loop);
    }
    lineOffsets(l => sideR("head", l.th, l.zA));
    return tieTop;
  };
  const farDown = hs - 10 * Math.max(a, b, c);
  /* it hangs straight down outside the socket: past the end's side, or the tube's if wider (footOut) */
  const lineEnd = l => [footOut(l.th) * Math.cos(l.th), footOut(l.th) * Math.sin(l.th), farDown];
  /* auto, on a head wider than its tube: the bevel starts as near the dome as lets the lines
   * (on the narrower part, past the ties or sleeve) turn it with at most LEVER_COST more pull
   * than with the end's full width up past their anchors, from half way out to the range's
   * edge, every third way (on the bevel they
   * ride over its edge toward the pivot and lose leverage). What they must beat is taken once,
   * as linePullNeed has it with every line left to auto */
  const outerOnly = i => poses[i].edge || Math.abs(poses[i].phi - rangeAt(p, poses[i].al) / 2) < 1e-9;
  const needTable = () => {
    const rows = [];
    posed.forEach((T, i) => { if (poses[i].phi < rangeAt(p, poses[i].al) / 2 - 1e-9) return; const en = energy(T); rows.push({T, ways: DIR_SET.filter((m, k) => k % 3 === 0).map(m => ({m, rho: pivotRadius(g, m), want: target * (Math.max(0, tieTorque(T, m)) / mm + mu * (en.Nz + loads.push) * pivotRadius(g, m)), lift: liftsB[i]}))}); });
    /* and your torque at centre (see linePullNeed) */
    if (anyTorque) { const en = energy(IDENTITY); rows.push({T: IDENTITY, ways: CENTRE_WAYS.map(m => ({m, rho: pivotRadius(g, m), want: target * centreNeedOf(null, m, 0, en) / mm, lift: 0}))}); }
    return rows;
  };
  const pullFor = tab => {
    let P = 0;
    for (const row of tab) {
      const arms = lineArms(row.T);
      for (const w of row.ways) {
        if (!(w.want > 0)) continue;
        let armA = 0, nA = 0;
        for (const R of arms) { const arm = armAbout(R, w.m, w.lift); if (arm > 0) { armA += arm; nA++; } }
        const per = armA - target * mu * nA * w.rho;
        if (!(per > 0)) return Infinity;
        P = Math.max(P, w.want / per);
      }
    }
    return P;
  };
  const moveHead = z => {
    zTh = z; Object.assign(g, {zEndTop: zTh}); buildRings();
    for (const tt of ties) setTie(tt, tt.e);
    if (sleeve) placeClamps(ties[0].e);
    placeLines();
  };
  const tuneHead = () => {
    if (!(bevel.W > 0) || !(ta < a) || !lines.length || (typeof p.bevel === "number" && p.bevel >= 0) || p.capOnly || p.pressOnly || p.needOnly) return;
    const near = zTh;
    /* (found by an earlier pass at the same size: kept) */
    if (typeof p.headAt === "number") { if (c + p.headAt > near + 1e-9) moveHead(c + p.headAt); return; }
    placeLines();
    moveHead(Math.max(near, ...lines.map(l => l.ear.z1)) + 1);
    const tab = needTable(), full = pullFor(tab);
    const keeps = z => { moveHead(z); return pullFor(tab) <= (1 + LEVER_COST) * full + 1e-9; };
    const far = zTh, z = keeps(near) ? near : smallest(keeps, near, far, 0.1);
    moveHead(z === null ? far : Math.ceil(z * 10 - 1e-9) / 10);
  };
  if (sleeve) {
    sleeve.span0 = c - hs;
    const e = reachOf(ties, clamps, sleeve.span, "Sleeve", "sleeve", p.reachHint ? p.reachHint[0] : 0);
    for (const tt of ties) setTie(tt, e);
    placeClamps(e);
    tuneHead();
    /* the stretch it needs: the taut length of each side at the range's edge against its rest
     * length; less than that and a side goes slack and folds out */
    let shortest = Infinity;
    /* its length at rest: over the bevels and the joint, the shortest way round a side */
    sleeve.rest = 2 * e + sleeve.span0;
    if (!p.driveOnly && bevel.W > 0) { sleeve.rest = Infinity; for (let j = 0; j < SLACK_COLS; j++) sleeve.rest = Math.min(sleeve.rest, sleeveTaut({geo: g, sleeve}, IDENTITY, 2 * Math.PI * j / SLACK_COLS, 24).L); }
    /* (a quick pass for the lines skips these looks at the sleeve's shape) */
    if (!p.driveOnly) posed.forEach((T, i) => { if (poses[i].edge) for (let j = 0; j < SLACK_COLS; j++) shortest = Math.min(shortest, sleeveTaut({geo: g, sleeve}, T, 2 * Math.PI * j / SLACK_COLS, 24).L); });
    sleeve.need = p.driveOnly ? pre : Math.ceil(Math.max(0, sleeve.rest / shortest - 1) * 100 - 1e-9) / 100;
    if (p.needOnly) return {sleeve, problems, flags, ok: false, reaches: [e]};
    /* how far it bulges at the range's edge (see sleeveBulge) */
    sleeve.bulge = {mm: 0, al: 0, phi: 0};
    if (!p.driveOnly) posed.forEach((T, i) => { if (!poses[i].edge) return; const v = sleeveBulge({geo: g, sleeve}, T, 12); if (v > sleeve.bulge.mm) sleeve.bulge = {mm: v, al: poses[i].al, phi: poses[i].phi}; });
    if (pre < sleeve.need - 1e-9) flags.push("Sleeve: at " + fx(pre * 100) + " % stretch a side goes slack at the range's edge and folds out. " + fx(sleeve.need * 100) + " % keeps it taut; clear it for auto.");
    /* at the range's edge the sleeve must not lie on both parts at once: it would be pinched
     * in the crack between the head and the socket */
    const pinched = !p.driveOnly && posed.some((T, i) => poses[i].edge && sleeveSurface({geo: g, sleeve}, T, 24).inner.some(col => col.some(q => { const k = contacts(g, T, q, rimRound(sleeve)); return k.socket && k.head; })));
    if (pinched) problems.ties.push("Sleeve: at the range's edge the head pinches it against the socket. Less range, or a less steep dome.");
  } else { ties.forEach((tt, j) => setTie(tt, reachOf([tt], [tt], tt.span, "Tie " + (tt.j + 1), "cord", p.reachHint ? p.reachHint[j] : 0))); tuneHead(); }
  const reaches = sleeve ? [ties[0].e] : ties.map(tt => tt.e);
  placeLines();
  /* pulled straight out: every tie stretches the same, until the first one breaks (the
   * sum of their breaks for like ties, whatever their length or stretch) */
  const pullCapOf = () => {
    const bs = Math.min(...ties.map(tt => tt.breakN / tt.k - (tt.L0 - tt.Lf)));
    return ties.reduce((s, tt) => s + tt.k * Math.max(0, tt.L0 + bs - tt.Lf), 0);
  };

  /* a quick pass looks at the range's edge and half way out, where the lines work hardest */
  PR.at(0.35);
  if (p.driveOnly) return {p, reaches, headAt: zTh - c, linePullNeed: linePullNeed(outerOnly), problems, flags, ok: false};
  /* auto spans: when the lines can't beat the ties at the edge and half way out, every auto
   * span grows by one factor until they can (longer cords pull back more gently), up to 4x */
  const outer = poses.map((q, i) => i).filter(i => poses[i].edge || Math.abs(poses[i].phi - rangeAt(p, poses[i].al) / 2) < 1e-9);
  const ratioOver = idx => idx.reduce((r, i) => Math.min(r, driveAt(i).r), Infinity);
  if (lines.length && ties.some(tt => !(tt.span > 0)) && ratioOver(outer) < 1) {
    const base = ties.map(tt => tt.L0);
    const setScale = f => {
      ties.forEach((tt, j) => { if (!(tt.span > 0)) setTie(tt, Math.ceil((base[j] * f - (c - hs)) / 2 * 10 - 1e-9) / 10); });
      if (sleeve) placeClamps(ties[0].e);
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
  /* the wall again, with the lines where they anchor: thicker if their arms came out longer */
  buildTubeLoads();
  if (!(p.wall > 0) && wallSf(t) < target - 1e-9) {
    const t2 = smallest(w => wallSf(w) >= target, t, Math.min(a, b, ta, tb), 0.01);
    t = t2 === null ? Math.min(a, b, ta, tb) : Math.ceil(t2 * 100 - 1e-9) / 100;
    g.t = t; g.headSolid = t >= Math.min(a, b, ta, tb) - floorMin;
    g.boreA = Math.max(0, Math.min(a, ta) - t); g.boreB = Math.max(0, Math.min(b, tb) - t);
  }
  if (wallSf(t) < target - 1e-9) flags.push("Tube: " + (t >= Math.min(a, b, ta, tb) - 1e-9 ? "even solid it" : "its " + fx(t) + " mm wall") + " holds only " + fx(wallSf(t)) + "x your loads. A stronger material, or less push, pull or torque.");

  /* lines past the ties: a line anchored among them would cross a full cover over them */
  const covered = !!(p.cover || sleeve);
  for (const l of lines) {
    const need = tieTop + edgeOf(dhL);
    if (l.ear.z0 < need - 1e-6) {
      const text = "Line " + (l.i + 1) + "'s anchor sits " + (sleeve ? "under the sleeve" : "among the ties" + (covered ? ", so it crosses the cover" : "")) + ": Dist at least " + fx(Math.ceil((need - c) * 10) / 10) + " mm, or clear it for auto.";
      if (covered) problems.lines.push(text); else flags.push(text);
    }
  }
  /* a loop you set must clear its own holes: two hole widths across */
  for (const l of lines) if (l.anchor !== "screw" && l.loop > 0 && l.loop < 2 * dhL - 1e-9) problems.lines.push("Line " + (l.i + 1) + "'s loop: at least " + fx(Math.ceil(2 * dhL * 100) / 100) + " mm across for its holes, or unlock it.");
  if (!sleeve) for (const tt of ties) if (tt.anchor !== "screw" && tt.loop > 0 && tt.loop < 2 * dhF - 1e-9) problems.ties.push("Tie " + (tt.j + 1) + "'s loop: at least " + fx(Math.ceil(2 * dhF * 100) / 100) + " mm across for its holes, or unlock it.");
  /* holes that crowd each other on a part's side (their angles and heights), and a line or
   * cord running over another's holes */
  const angGap = (t1, t2) => { const d = Math.abs(((t1 - t2) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); return d; };
  const tieName = tt => (sleeve ? "clamp " : "tie ") + (tt.j + 1);
  const headFeats = lines.map(l => ({f: l.ear, name: "line " + (l.i + 1)})).concat(anchored.map(tt => ({f: tt.head, name: tieName(tt)})));
  const sockFeats = anchored.map(tt => ({f: tt.base, name: tieName(tt)}));
  const crowd = (feats, part) => {
    for (let i = 0; i < feats.length; i++) for (let j = i + 1; j < feats.length; j++) {
      const P = feats[i].f, Q = feats[j].f;
      if (P.z0 < Q.z1 && Q.z0 < P.z1 && angGap(P.th, Q.th) < P.half / P.r + Q.half / Q.r) problems.shape.push(part + " holes of " + feats[i].name + " and " + feats[j].name + " overlap: move one round or along the limb.");
    }
  };
  crowd(headFeats, "Head"); crowd(sockFeats, "Socket");
  const runsOver = (th, d, zLo, zHi, own, feats, name, out) => {
    /* (a strap's slot is under the sleeve, which the lines ride over) */
    for (const o of feats) if (o.f !== own && o.f.kind !== "strap" && o.f.z0 < zHi && o.f.z1 > zLo && angGap(o.f.th, th) < o.f.half / o.f.r + d / 2 / o.f.r) out.push(name + " runs over the holes of " + o.name + ".");
  };
  for (const l of lines) {
    runsOver(l.th, p.lineDia, c, l.zA, l.ear, headFeats, "Line " + (l.i + 1), problems.lines);
    runsOver(l.th, p.lineDia, -Infinity, hs, null, sockFeats, "Line " + (l.i + 1), problems.lines);
  }
  if (!sleeve) for (const tt of ties) {
    runsOver(tt.th, cordDia, c, c + tt.e, tt.head, headFeats, "Tie " + (tt.j + 1) + "'s cord", problems.ties);
    runsOver(tt.th, cordDia, hs - tt.e, hs, tt.base, sockFeats, "Tie " + (tt.j + 1) + "'s cord", problems.ties);
  }
  let worstDrive = Infinity, worstAt = null, edgeT = 0, edgeTie = null, edgeSf = Infinity, maxLift = 0, deadband = 0;
  const noReturn = [];
  /* per direction: where returning starts to beat friction, from the edge in */
  const sticks = new Map();
  PR.at(0.45);
  for (let i = 0; i < poses.length; i++) {
    PR.at(0.45 + 0.5 * i / poses.length);
    const q = poses[i], T = posed[i];
    maxLift = Math.max(maxLift, liftsB[i]);
    for (const tt of ties) {
      const Tn = tt.k * Math.max(0, cordLength(T, tt, tt.e) - tt.Lf);
      if (Tn > 0 && tt.breakN / Tn < edgeSf) { edgeSf = tt.breakN / Tn; edgeT = Tn; edgeTie = tt; }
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
  if (!(worstDrive >= 1)) problems.lines.push("Lines can't turn it " + (worstAt ? dirName(worstAt.m) + " at " + fx(worstAt.phi / DEG) + " deg " + dirName(worstAt.al) : "") + ": " + fx(worstAt ? worstAt.avail : 0) + " of " + fx(worstAt ? worstAt.need : 0) + " N m. More pull, another line, " + (bevel.W > 0 && ta < a ? "a longer bevel, " : "") + "or a wider oval for longer arms.");

  /* at centre: flex and side torque each way, and speed */
  const centre = lineArms(IDENTITY);
  const atCentre = al => {
    let avail = 0, w = Infinity;
    centre.forEach((la, k) => { const arm = armAbout(la, al, 0); if (arm > 0) avail += lines[k].pull * arm * mm; if (Math.abs(arm) > 1e-6) w = Math.min(w, lines[k].speed / Math.abs(arm)); });
    return {torque: avail, rpm: isFinite(w) ? w * 60 / (2 * Math.PI) : 0};
  };
  const motion = {flexUp: atCentre(0), flexDown: atCentre(Math.PI), sideUp: atCentre(Math.PI / 2), sideDown: atCentre(3 * Math.PI / 2)};
  /* your torque at centre, each way: what the lines give over the ties, friction and yours */
  let torqueSf = Infinity, torqueWorst = null;
  if (anyTorque && lines.length) {
    const en0 = energy(IDENTITY);
    for (const m of CENTRE_WAYS) {
      let avail = 0, Npull = 0;
      centre.forEach((la, k) => { const arm = armAbout(la, m, 0); if (arm > 0) { avail += lines[k].pull * arm * mm; Npull += lines[k].pull; } });
      const r = avail / centreNeedOf(centre, m, Npull, en0);
      if (torqueOf(m) > 0 && !(r >= torqueSf)) { torqueSf = r; torqueWorst = m; }
    }
  }

  /* ---------- holding, compression, contact ---------- */
  const restTension = ties.reduce((s, tt) => s + tt.k * (tt.L0 - tt.Lf), 0);
  let stretchTo = Infinity;
  for (const tt of ties) stretchTo = Math.min(stretchTo, tt.allow / tt.k - (tt.L0 - tt.Lf));
  const holdBreak = ties.reduce((s, tt) => s + tt.k * Math.max(0, tt.L0 + stretchTo - tt.Lf), 0);
  const pullCap = pullCapOf();
  const pullSum = lines.reduce((s, l) => s + l.pull, 0), Nmax = pullSum + restTension + loads.push;

  /* ---------- twist about the limb ----------
   * An oval turned in its oval socket rides up (a cam), so twist is held by what seats it:
   * the ties (or sleeve), stretched by the lift and the turn, and your push, worked against
   * the lift. Torque = d(ties' energy + push x lift) / d(twist), friction left out (on the
   * safe side). Its peak is where the head would climb out of the socket: what it holds.
   * Back to centre: let go at a twist, the same torque turns it back while it beats friction,
   * mu x (seating force) x the radius it bears at; it sticks from there in */
  /* the lift as it twists sets the torque by its slope, so a finer dome than the range's */
  const twistDome = [];
  for (let i = 1; i <= 48; i++) {
    const tt0 = Math.PI / 2 * i / 48;
    for (let j = 0; j < 144; j++) { const s0 = 2 * Math.PI * j / 144; twistDome.push([a * Math.sin(tt0) * Math.cos(s0), b * Math.sin(tt0) * Math.sin(s0), c - c * Math.cos(tt0)]); }
  }
  const turnZ = psi => ({R: rot([0, 0, 1], psi), t: [0, 0, 0]});
  const twistPose = psi => { const T0 = turnZ(psi); return {R: T0.R, t: [0, 0, liftOf(T0, twistDome, sk)]}; };
  const TW = 1 * DEG, twistE = [], twistCurve = [];
  for (let k = 0; k <= 90; k++) { PR.at(0.95 + 0.05 * k / 90); const T = twistPose(k * TW); twistE.push(energy(T).U + loads.push * T.t[2]); }
  for (let k = 1; k <= 89; k++) twistCurve.push({psi: k * TW, torque: (twistE[k + 1] - twistE[k - 1]) / (2 * TW) * mm});
  const peak = twistCurve.reduce((w, q) => (q.torque > w.torque ? q : w), {psi: 0, torque: 0});
  const twistLoad = loads.twist > 0 ? loads.twist : loads.twistMult * loads.pull * Math.sqrt(a * b) * mm;   /* N m */
  const twist = {load: twistLoad, auto: !(loads.twist > 0), peak: peak.torque, peakAt: peak.psi, sf: twistLoad > 0 ? peak.torque / twistLoad : Infinity, turn: null, tieSf: Infinity, sticksFrom: 0, returns: true};
  for (const q of twistCurve) {
    if (q.psi > peak.psi) break;
    const T = twistPose(q.psi), fric = mu * (energy(T).Nz + loads.push) * bearingRadius(turnZ(q.psi), twistDome, sk) * mm;
    q.friction = fric;
    if (q.torque <= fric) twist.sticksFrom = q.psi;
  }
  twist.returns = peak.psi > 0 && twist.sticksFrom < peak.psi - 1e-9;
  if (twistLoad > 0) {
    for (let k = 0; k < twistCurve.length; k++) {
      const q = twistCurve[k], q0 = k ? twistCurve[k - 1] : {psi: 0, torque: 0};
      if (q.torque >= twistLoad) { twist.turn = q0.psi + (q.psi - q0.psi) * (twistLoad - q0.torque) / Math.max(1e-12, q.torque - q0.torque); break; }
      if (q.psi > peak.psi) break;
    }
    if (twist.turn !== null) {
      const T = twistPose(twist.turn);
      for (const tt of ties) { const Tn = tt.k * Math.max(0, cordLength(T, tt, tt.e) - tt.Lf); if (Tn > 0) twist.tieSf = Math.min(twist.tieSf, tt.breakN / Tn); }
      /* the sleeve's own shear: tau = torque / (2 Am t), held to half its break stress */
      if (sleeve) twist.shearSf = 0.5 * uts * 1e-6 / (twistStiff() * twist.turn / (2 * sleeveRing.Am * sleeve.t));
    }
  }
  const {contact, rimA, rimB, press, fills} = pressOf();

  /* ---------- strength list ---------- */
  const checks = [];
  const worst = (list, f) => list.reduce((w, o) => (!w || f(o) < f(w) ? o : w), null);
  checks.push({name: "Head on socket: pitting", sf: mat.contactAllow / press, kind: "contact"});
  if (cap) checks.push({name: "Cap: pitting", sf: cap.allow / press, kind: "contact"});
  buildTubeLoads();
  checks.push({name: "Tube: squeeze and bend", sf: wallSf(t), kind: "tube"});
  if (lines.length) {
    const wa = worst(lines, l => l.ear.holdSf);
    checks.push({name: "Line anchors (worst: " + (wa.i + 1) + ", " + (wa.anchor === "screw" ? "screw" : "tie-in") + ")", sf: wa.ear.holdSf, kind: "line"});
    if (p.lineBreak > 0) { const wl = worst(lines, l => p.lineBreak / l.pull); checks.push({name: "Line break (worst: " + (wl.i + 1) + ")", sf: p.lineBreak / wl.pull, kind: "line"}); }
  }
  if (ties.length) {
    checks.push({name: sleeve ? "Sleeve at range edge" : "Tie cords at range edge (worst: " + (edgeTie ? edgeTie.j + 1 : 1) + ")", sf: edgeSf, kind: "tie"});
    const wa = worst(anchored, tt => Math.min(tt.head.holdSf, tt.base.holdSf));
    if (wa) checks.push({name: (sleeve ? "Sleeve clamps" : "Tie anchors") + " (worst: " + (wa.j + 1) + ")", sf: Math.min(wa.head.holdSf, wa.base.holdSf), kind: "tie"});
  }
  if (loads.pull > 0) {
    checks.push({name: "Holds your pull, " + fx(loads.pull) + " N", sf: pullCap / loads.pull, kind: "load"});
    if (loads.pull > restTension) flags.push("Your pull, " + fx(loads.pull) + " N, lifts the head off its seat: the " + (sleeve ? "sleeve holds" : "ties hold") + " it seated to " + fx(restTension) + " N. More stretch or a " + (sleeve ? "thicker sleeve." : "thicker cord."));
  }
  if (twist.load > 0) {
    checks.push({name: "Twist out of socket (yours: " + fx(twist.load) + " N m)", sf: twist.sf, kind: "load"});
    if (twist.turn !== null) checks.push({name: (sleeve ? "Sleeve" : "Tie cords") + " under your twist", sf: Math.min(twist.tieSf, twist.shearSf || Infinity), kind: "load"});
  }
  if (lines.length) checks.push({name: "Lines turn it every way, every angle", sf: worstDrive, kind: "drive"});
  if (lines.length && anyTorque) checks.push({name: "Your torque at centre (worst: " + dirName(torqueWorst).replace(/^(in|to the) /, "") + ", " + fx(torqueOf(torqueWorst)) + " N m)", sf: torqueSf, kind: "drive"});

  /* the socket's floor under the hollow: a simply supported round plate (radius the bore's
   * smaller half width) loaded at its middle over the contact patch (Timoshenko and
   * Woinowsky-Krieger: M_max = W / (4 pi) ((1 + nu) ln(a / c) + 1)), sigma = 6 M / f^2 */
  const plateR = Math.max(0.5, Math.min(g.Ao, g.Bo) - t), patch = Math.min(plateR, Math.max(0.5, 1e3 * Math.min(contact.ax, contact.ay)));
  const Mfloor = Nmax / (4 * Math.PI) * ((1 + mat.nu) * Math.log(plateR / patch) + 1);
  const floor = Math.max(t, Math.ceil(100 * Math.sqrt(6 * Mfloor * target / (mat.bendAllow * 1e-6)) - 1e-9) / 100);
  checks.push({name: "Socket floor bends", sf: mat.bendAllow * 1e-6 * floor * floor / (6 * Mfloor), kind: "tube"});
  const edgeMax = Math.max(edgeOf(dhL), edgeOf(dhF));
  const zTop = Math.max(c + 2 * t, ...lines.map(l => l.ear.z1), ...anchored.map(tt => tt.head.z1), sleeve ? sleeve.zHigh : -Infinity) + edgeMax;
  /* the bevels and a stub of tube past them */
  const stub = bevel.W > 0 ? Math.max(5, 2 * t) : 0;
  const zBot = Math.min(-g.gap - floor - 2 * t, ...anchored.map(tt => tt.base.z0 - edgeMax), sleeve ? sleeve.zLow - edgeMax : Infinity, bevel.W > 0 ? zTs - bevel.W - stub : Infinity);
  Object.assign(g, {zEndTop: zTh, zEndBot: zTs, bevel: bevel.pts, bevelW: bevel.W, bevelOf: bevel, zTop: Math.max(zTop, bevel.W > 0 ? zTh + bevel.W + stub : -Infinity), zBot, floor, rimA, rimB, rimDepth: hs, cover: hs / c});
  const ok = !problems.shape.length && !problems.lines.length && !problems.ties.length;
  /* the screws used: the biggest (for the list), and each size */
  const usedScrews = lines.map(l => l.ear).concat(...anchored.map(tt => [tt.head, tt.base])).filter(an => an && an.screw).map(an => an.screw);
  const screw = usedScrews.reduce((w, sz) => (!w || sz.d > w.d ? sz : w), null);
  const screws = [...new Set(usedScrews.map(sz => sz.name))];
  return {p, geo: g, mat, cap, lines, ties: anchored, fibers: sleeve ? ties : [], sleeve, screw, screws, poses, lifts: liftsB, socket: sk, checks, problems, flags, ok, motion, edgeTension: edgeT,
          tie: {E, uts, breakN: holdBreak0, matName: tieMat.name, est: tieMat.est.filter(k => k !== "K" && k !== "strainLim")},
          hold: {seated: restTension, beforeBreak: holdBreak, gapAtBreak: isFinite(stretchTo) ? stretchTo : 0, pullCap},
          loads: Object.assign({}, loads, {twist: twist.load}), twist, twistCurve,
          press, fills, contact, Nmax, maxLift, deadband, worstDrive, worstAt, holes: {line: dhL, cord: dhF},
          /* for the view: a line's or tie's path at pose T, to the socket's foot for a line
           * (viewRoutes makes the same two from a copy of the design, as a worker sends it) */
          ...viewPaths(RT, g, sleeve, p.lineDia)};
}
const fx = v => String(+(+v).toFixed(2));

/* ---------- paths over the parts ----------
 * route and what it needs, for a design's geometry g (its bevel, and its offsets out from the
 * sides: tieOff for a cord, lineOff for a line). The rim height g.hs and the bevels' starts
 * g.zEndTop, g.zEndBot are read when used, so design() can move them as it sizes (then
 * clear() drops the rings made for the old ones) */
const DOME_STEP = 10 * DEG, DOME_RINGS = Array.from({length: 8}, (_, k) => (k + 0.5) * DOME_STEP), domeOut = 1 / Math.cos(DOME_STEP / 2);
function router(g, bevel, offs) {
  const a = g.a, b = g.b, c = g.c, ta = g.ta, tb = g.tb, tieOff = offs.tieOff, lineOff = offs.lineOff;
  /* the path of a line or cord at angle th from Hloc on the head (posed by T) down to S
   * beside the socket: straight, or wrapped over the head's edge (E, where its side meets the
   * dome) and the rim's outer edge (C) where straight would cut through either. Returns the
   * corners, the length, the head's last touch A and the way u the cord leaves it. A cord
   * crosses each edge where its path is shortest; a line is guided, crossing each edge in a
   * notch at its own angle, so it can't slide round the edge and lose its arm */
  const toHead = (T, P) => { const d = sub(P, T.t); return [T.R[0][0] * d[0] + T.R[1][0] * d[1] + T.R[2][0] * d[2], T.R[0][1] * d[0] + T.R[1][1] * d[1] + T.R[2][1] * d[2], T.R[0][2] * d[0] + T.R[1][2] * d[1] + T.R[2][2] * d[2]]; };
  /* the parts' outsides as rings (a section of a side: radius a s, b s at height z, the
   * head's in its own frame), out by a cord's or line's half thickness, so it lies on them
   * and never through them: the dome up to its edge, the head's bevel, the rim's edge and
   * the socket's bevel. Its convex stretches get a few rings each; a path that crosses
   * none of them inside stays outside the parts (to the rings' spacing) */
  /* the dome's rings: its edge, then half a DOME_STEP down and every step on, out by
   * 1 / cos(half a step): the corners of a polygon whose sides touch the dome at the edge
   * and every step, so a straight stretch between rings never cuts it (each section the
   * dome's, out by off) */
  const ringSets = new Map();
  const ringsFor = off => {
    const key = Math.round(off * 1000);
    if (!ringSets.has(key)) ringSets.set(key, []);
    const set = ringSets.get(key);
    if (!set.length) {
      for (const psi of DOME_RINGS) set.push({head: true, z: c - (c + off) * Math.sin(psi) * domeOut, s: Math.cos(psi) * domeOut, off: off * Math.cos(psi) * domeOut});
      set.push({head: true, z: c, s: 1, off}, {head: false, z: g.hs, s: 1, off});
      if (bevel.W > 0) {
        /* along the bevel's outer round edge (where it narrows, the one at the end; where it
         * widens, the one at the tube): the rest is straight or hollow, and nothing wraps it */
        const arc = bevel.arc, w0 = ta < a ? 0 : bevel.W - arc;
        const at = [0.25, 0.5, 0.75, 1].map(f => w0 + f * arc).concat(ta < a ? [0] : [0, bevel.W]);
        if (g.zEndTop < Infinity) for (const w of at) set.push({head: true, z: g.zEndTop + w, s: bevelScaleAt(bevel, a, w), off});
        if (g.zEndBot > -Infinity) for (const w of at) if (g.zEndBot - w < g.hs - 1e-9) set.push({head: false, z: g.zEndBot - w, s: bevelScaleAt(bevel, a, w), off});
      }
    }
    return set;
  };
  function route(T, th, Hloc, S, guided, off) {
    const rings = ringsFor(off || 0);
    /* the parts' outsides as rings (see ringsFor), the head's turned with it. A path that
     * would cross a ring's plane inside it goes over that ring instead, the first one along
     * it first */
    /* each point kept in both frames (world, and the head's), so a crossing test is cheap */
    const H = apply(T, Hloc);
    const put = (r, f) => { const q = [(a * r.s + r.off) * Math.cos(f), (b * r.s + r.off) * Math.sin(f), r.z]; return r.head ? [apply(T, q), q] : [q, toHead(T, q)]; };
    const crossAt = (r, k) => {
      const P1 = r.head ? ph[k] : path[k], Q1 = r.head ? ph[k + 1] : path[k + 1];
      if ((P1[2] - r.z) * (Q1[2] - r.z) >= 0) return Infinity;
      const u = (r.z - P1[2]) / (Q1[2] - P1[2]);
      const x = P1[0] + u * (Q1[0] - P1[0]), y = P1[1] + u * (Q1[1] - P1[1]), ra = a * r.s + r.off, rb = b * r.s + r.off;
      return (x / ra) ** 2 + (y / rb) ** 2 < 1 - 1e-9 ? u : Infinity;
    };
    /* where a straight path between points i and j crosses a ring's plane, the ring's angle
     * there (its oval's own parameter): over a ring the taut path bends where its chord
     * would cross. A line takes its own angle instead (it lies in a notch) */
    const fOwn = Math.atan2(a * Math.sin(th), b * Math.cos(th));
    const fAt = (r, i, j) => {
      if (guided) return fOwn;
      const P1 = r.head ? ph[i] : path[i], Q1 = r.head ? ph[j] : path[j], dz = Q1[2] - P1[2];
      const u = Math.abs(dz) > 1e-12 ? Math.max(0, Math.min(1, (r.z - P1[2]) / dz)) : 0.5;
      return Math.atan2((P1[1] + u * (Q1[1] - P1[1])) / (b * r.s + r.off), (P1[0] + u * (Q1[0] - P1[0])) / (a * r.s + r.off));
    };
    const path = [H, S], ph = [toHead(T, H), toHead(T, S)], on = [null, null], used = new Uint8Array(rings.length);
    /* (a stretch before the last one wrapped crossed no ring still free then, and fewer are
     * free now, so each scan starts at the stretch just split) */
    for (let n = 0, from = 0; n < rings.length; n++) {
      let pick = null;
      for (let k = from; k + 1 < path.length && !pick; k++) {
        let uMin = Infinity, iMin = -1;
        for (let i = 0; i < rings.length; i++) { if (used[i]) continue; const u = crossAt(rings[i], k); if (u < uMin) { uMin = u; iMin = i; } }
        if (iMin >= 0) pick = {k, i: iMin, r: rings[iMin]};
      }
      if (!pick) break;
      const [w, h] = put(pick.r, fAt(pick.r, pick.k, pick.k + 1));
      path.splice(pick.k + 1, 0, w); ph.splice(pick.k + 1, 0, h); on.splice(pick.k + 1, 0, pick.r); used[pick.i] = 1;
      from = pick.k;
    }
    /* with more than one wrap, each is moved to where its neighbours' chord crosses, a few times */
    if (!guided && path.length > 3) for (let pass = 0; pass < 3; pass++) for (let i = 1; i + 1 < path.length; i++) [path[i], ph[i]] = put(on[i], fAt(on[i], i - 1, i + 1));
    let last = 0;
    for (let i = 1; i + 1 < path.length; i++) if (on[i].head) last = i;
    path.viaHead = last > 0;
    let L = 0;
    for (let i = 1; i < path.length; i++) L += len(sub(path[i], path[i - 1]));
    const A = path[last], w = sub(path[last + 1], A), wl = len(w);
    return {path, L, A, u: [w[0] / wl, w[1] / wl, w[2] / wl]};
  }
  /* a side's radius at angle th, height z (its bevel's, past where that starts) */
  const sideR = (part, th, z) => ovalRadius(a, b, th) * (part === "head" ? bevelScaleAt(bevel, a, z - g.zEndTop) : bevelScaleAt(bevel, a, g.zEndBot - z));
  /* (out from a side as the rings are: the side's oval grown by off, at angle th) */
  const outR = (part, th, z, off) => { const sc = sideR(part, th, z) / ovalRadius(a, b, th); return ovalRadius(a * sc + off, b * sc + off, th); };
  /* a cord leaves its anchor lying on the side: its middle half its thickness out */
  const tieHead = (tt, e) => { const r = outR("head", tt.th, c + e, tieOff); return [r * Math.cos(tt.th), r * Math.sin(tt.th), c + e]; };
  const tieSock = (tt, e) => { const r = outR("socket", tt.th, g.hs - e, tieOff); return [r * Math.cos(tt.th), r * Math.sin(tt.th), g.hs - e]; };
  const tieRoute = (T, tt, e) => route(T, tt.th, tieHead(tt, e), tieSock(tt, e), false, tieOff);
  const lineStart = l => { const r = outR("head", l.th, l.zA, lineOff); return [r * Math.cos(l.th), r * Math.sin(l.th), l.zA]; };
  /* a line hangs straight down outside the socket: past the end's side, or the tube's if wider */
  const footOut = th => (ovalRadius(ta, tb, th) > ovalRadius(a, b, th) ? ovalRadius(ta + lineOff, tb + lineOff, th) : ovalRadius(a + lineOff, b + lineOff, th));
  return {route, toHead, outR, tieRoute, lineStart, footOut, lineOff, clear: () => ringSets.clear()};
}
/* the view's paths of a finished design: a line's or tie's at pose T. With a sleeve, a line
 * rides over it: down the head's side to the sleeve's top, along the sleeve's outside at its
 * angle, then down the socket's side (its arm grows by the sleeve's thickness there, left out) */
function viewPaths(RT, g, sleeve, lineDia) {
  const lineRoute = (T, l) => {
    const cs = Math.cos(l.th), sn = Math.sin(l.th), H = RT.lineStart(l);
    const foot = [RT.footOut(l.th) * cs, RT.footOut(l.th) * sn, g.zBot];
    if (!sleeve) return RT.route(T, l.th, H, foot, true, RT.lineOff).path;
    const sc0 = sleeveColumn({geo: g, sleeve}, T, l.th, 24), col = sc0.outer, rows = col.length;
    const up = k => add(col[k], scaled(unit(sub(col[k], sc0.inner[k])), lineDia / 2));
    const over = [];
    for (let k = rows - 1; k >= 0; k--) over.push(up(k));
    return [apply(T, H)].concat(over, [foot]);
  };
  return {lineRoute, tieRoute: (T, tt) => RT.tieRoute(T, tt, tt.e).path};
}
/* the same two for a copy of a design without them (a worker's answer: functions don't cross) */
function viewRoutes(S) {
  const p = S.p, cordDia = p.cordDia > 0 ? p.cordDia : CORD_DIA;
  const RT = router(S.geo, S.geo.bevelOf, {tieOff: S.sleeve ? 0 : cordDia / 2, lineOff: p.lineDia > 0 ? p.lineDia / 2 : 0});
  return viewPaths(RT, S.geo, S.sleeve, p.lineDia);
}

/* ---------- the sleeve's shape ----------
 * Round the oval at each angle, the sleeve runs flat on the socket's side from its lower
 * edge up to where it leaves the socket, curves off with the lower radius, runs straight,
 * curves on with the upper radius and lies flat on the head's side up to its upper edge:
 * a line with its ends tangent to each part's surface. At rest it is straight. These lines
 * are the bones the sleeve's mesh follows as the joint moves; its thickness goes out
 * radially from the limb's axis (the socket's near the socket, the head's near the head) */
const unit = v => { const l = len(v); return l > 1e-15 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0]; };
const scaled = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
/* a turn of radius R from way u to way w: where it is at phi along it */
function arcAt(u, w, R, phi) {
  const cosA = Math.max(-1, Math.min(1, dot(u, w)));
  if (Math.acos(cosA) < 1e-9 || R <= 0) return [0, 0, 0];
  const n = unit(sub(w, scaled(u, cosA)));
  return add(scaled(u, R * Math.sin(phi)), scaled(n, R * (1 - Math.cos(phi))));
}
/* tangent to u0 at P0, then radius R0, straight, radius R1, tangent to u1 at P1. Radii too
 * big for the room shrink together; returns the polyline and the scale kept */
function filletPath(P0, u0, P1, u1, R0, R1) {
  let d = unit(sub(P1, P0)), k = 1;
  for (let it = 0; it < 60; it++) {
    const a0 = Math.acos(Math.max(-1, Math.min(1, dot(u0, d)))), a1 = Math.acos(Math.max(-1, Math.min(1, dot(d, u1))));
    const A = add(P0, arcAt(u0, d, R0 * k, a0)), B = sub(P1, arcAt(d, u1, R1 * k, a1)), w = sub(B, A);
    if (dot(w, d) <= 1e-9 && (a0 > 1e-9 || a1 > 1e-9)) { k *= 0.8; continue; }
    const nd = unit(w);
    if (len(sub(nd, d)) < 1e-10) break;
    d = nd;
  }
  const a0 = Math.acos(Math.max(-1, Math.min(1, dot(u0, d)))), a1 = Math.acos(Math.max(-1, Math.min(1, dot(d, u1)))), pts = [];
  const N = 12, B0 = sub(P1, arcAt(d, u1, R1 * k, a1));
  for (let i = 0; i <= N; i++) pts.push(add(P0, arcAt(u0, d, R0 * k, a0 * i / N)));
  for (let i = 0; i <= N; i++) pts.push(add(B0, arcAt(d, u1, R1 * k, a1 * i / N)));
  return {pts, scale: k};
}
/* a cubic from P0 going u0 to P1 arriving u1, its tangents the chord's length, n points */
function hermite(P0, u0, P1, u1, n) {
  const L = len(sub(P1, P0)), out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    out.push(add(add(scaled(P0, h00), scaled(u0, h10 * L)), add(scaled(P1, h01), scaled(u1, h11 * L))));
  }
  return out;
}
/* a polyline resampled to n points evenly along it */
function resample(pts, n) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
  const L = cum[cum.length - 1], out = [];
  for (let k = 0, i = 1; k < n; k++) {
    const want = L * k / (n - 1);
    while (i < pts.length - 1 && cum[i] < want) i++;
    const f = cum[i] > cum[i - 1] ? (want - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0;
    out.push(add(pts[i - 1], scaled(sub(pts[i], pts[i - 1]), Math.max(0, Math.min(1, f)))));
  }
  return out;
}
/* the sleeve's inside sits this far off the parts (mm): more than its facets' sag between
 * rows (sleeveRows sets their spacing from it), so the mesh never cuts into a part */
const SLACK_COLS = 24, LEVER_COST = 0.1;
const SLEEVE_GAP = 0.1;
/* the rim's outer edge is rounded by the lower radius, and by 1 mm at least, so the sleeve
 * never wraps a sharp edge (rows would have to be packed too close to stay off it) */
const RIM_ROUND_MIN = 1, SLEEVE_R = 3;     /* mm */
const rimRound = sv => Math.max(RIM_ROUND_MIN, sv.rLow);
/* round the oval the sleeve's mesh has at least this many columns; where it crosses the
 * rounded rim on a slant (twisted) a facet can span two of them, so off that edge the gap
 * grows by such a facet's sag over the edge's radius */
const SLEEVE_COLS_MIN = 48;
const cornerGap = (g, rr) => SLEEVE_GAP + (2 * Math.PI * Math.max(g.a, g.b) / SLEEVE_COLS_MIN) ** 2 / (8 * rr);
/* a point of the sleeve kept out of the parts, as the sleeve wraps them: out of the socket,
 * whose rim's outer edge is rounded by the lower radius, and out of the head (its tube, then
 * its dome), each grown by the gap. Worked in the oval's own scale (S = the radius it would
 * have at a = width / 2: x / a, y / b), as the parts are built: turned round z, then squeezed
 * in y. Points move out across the nearest surface */
function keepOut(g, T, q, rr) {
  const gap = SLEEVE_GAP, Sof = (x, y) => hypot(x / g.a, y / g.b) * g.a;
  const to = (x, y, Sn) => { const S0 = Sof(x, y), k = S0 > 1e-12 ? Sn / S0 : 1; return [x * k, y * k]; };
  for (let pass = 0; pass < 2; pass++) {
    /* the socket */
    const S0 = Sof(q[0], q[1]), zc = g.hs - rr, sc = g.a - rr;
    if (q[2] <= zc) { const side = g.a * sideScale(g, "socket", q[2]); if (S0 < side + gap) { const o = to(q[0], q[1], side + gap); q = [o[0], o[1], q[2]]; } }
    else if (q[2] < g.hs + gap) {
      if (S0 > sc) {
        /* the extra gap comes in round the edge (sin^2 of the way round from the side), so a
         * sleeve running straight down the side at rest keeps its plain gap */
        const dS = S0 - sc, dz = q[2] - zc, d = hypot(dS, dz), up = Math.max(0, dz) / Math.max(d, 1e-12);
        const gc = gap + (cornerGap(g, rr) - gap) * up * up;
        if (d < rr + gc) { const k = (rr + gc) / Math.max(d, 1e-12), o = to(q[0], q[1], sc + dS * k); q = [o[0], o[1], zc + dz * k]; }
      } else q = [q[0], q[1], g.hs + gap];
    }
    /* the head, in its own frame */
    const d0 = sub(q, T.t), h = [T.R[0][0] * d0[0] + T.R[1][0] * d0[1] + T.R[2][0] * d0[2], T.R[0][1] * d0[0] + T.R[1][1] * d0[1] + T.R[2][1] * d0[2], T.R[0][2] * d0[0] + T.R[1][2] * d0[1] + T.R[2][2] * d0[2]];
    const Sh = Sof(h[0], h[1]);
    if (h[2] >= g.c) { const side = g.a * sideScale(g, "head", h[2]); if (Sh < side + gap) { const o = to(h[0], h[1], side + gap); q = apply(T, [o[0], o[1], h[2]]); } }
    else {
      const u = Sh / (g.a + gap), v = (h[2] - g.c) / (g.c + gap), m = hypot(u, v);
      if (m < 1) { const k = 1 / Math.max(m, 1e-12), o = to(h[0], h[1], Sh * k); q = apply(T, [o[0], o[1], g.c + (h[2] - g.c) * k]); }
    }
  }
  return q;
}
/* the outward normal of the part surface a sleeve point lies on (within 2 gaps of it), or
 * null where it lies on neither part: the sleeve's thickness goes out along it there */
/* a side's outward normal at q (in its part's frame): the oval's, tipped by the bevel's slope */
function sideNormal(g, part, q) {
  const n = unit([q[0] / (g.a * g.a), q[1] / (g.b * g.b), 0]), S = hypot(q[0] / g.a, q[1] / g.b) * g.a;
  return unit([n[0], n[1], -sideSlope(g, part, q[2]) * S / Math.max(1e-9, sideScale(g, part, q[2]))]);
}
function contacts(g, T, q, rr) {
  const gap = SLEEVE_GAP, near = 2 * gap + 1e-9, Sof = (x, y) => hypot(x / g.a, y / g.b) * g.a;
  const across = (x, y) => unit([x / (g.a * g.a), y / (g.b * g.b), 0]);   /* the oval's normal */
  const S0 = Sof(q[0], q[1]), zc = g.hs - rr, sc = g.a - rr, out = {socket: null, head: null};
  if (q[2] <= zc && S0 < g.a * sideScale(g, "socket", q[2]) + near) out.socket = sideNormal(g, "socket", q);
  else if (q[2] > zc && q[2] < g.hs + near) {
    if (S0 > sc) { const dS = S0 - sc, dz = q[2] - zc; if (hypot(dS, dz) < rr + cornerGap(g, rr) + gap + 1e-9) { const n = across(q[0], q[1]); out.socket = unit([n[0] * dS, n[1] * dS, dz]); } }
    else out.socket = [0, 0, 1];
  }
  const d0 = sub(q, T.t), h = [T.R[0][0] * d0[0] + T.R[1][0] * d0[1] + T.R[2][0] * d0[2], T.R[0][1] * d0[0] + T.R[1][1] * d0[1] + T.R[2][1] * d0[2], T.R[0][2] * d0[0] + T.R[1][2] * d0[1] + T.R[2][2] * d0[2]];
  const Sh = Sof(h[0], h[1]);
  if (h[2] >= g.c && Sh < g.a * sideScale(g, "head", h[2]) + near) out.head = mul(T.R, sideNormal(g, "head", h));
  else if (h[2] < g.c && hypot(Sh / (g.a + near), (h[2] - g.c) / (g.c + near)) < 1) out.head = mul(T.R, unit([h[0] / (g.a * g.a), h[1] / (g.b * g.b), (h[2] - g.c) / (g.c * g.c)]));
  return out;
}
const contactNormal = (g, T, q, rr) => { const k = contacts(g, T, q, rr); return k.socket || k.head; };
/* rows along the sleeve's free part: spaced so a facet's sag over the tightest bend it wraps
 * stays under half the gap: s = sqrt(4 r gap). Squeezed in y, the rounded rim bends at r
 * (b / a)^2 and the gap shrinks to gap b / a; the dome bends at c^2 / a or b^2 / c at least */
const sleeveRows = S => {
  const sv = S.sleeve, g = S.geo, k = g.b / g.a, r = Math.min(rimRound(sv) * k * k, g.c * g.c / g.a, g.b * g.b / g.c);
  return Math.max(12, Math.ceil(2 * (g.c - g.hs + 2 * sv.e) / Math.sqrt(4 * r * SLEEVE_GAP * k)) + 1);
};
/* the sleeve at pose T: rows up the limb by columns round it, inner and outer points. Where
 * the joint folds a side shorter than the sleeve's free length, that side bows out */
function sleeveSurface(S, T, cols, free) {
  const inner = [], outer = [];
  free = free || sleeveRows(S);
  for (let j = 0; j < cols; j++) { const col = sleeveColumn(S, T, 2 * Math.PI * j / cols, free); inner.push(col.inner); outer.push(col.outer); }
  return {inner, outer};
}
/* the taut line of one column at angle th round the limb: tangent ends with the set radii
 * (a cubic with the same end tangents where they don't fit), pulled out of the parts and
 * evened out so it spans the valley between the rim and the head rather than following it
 * in. n points; returns them and their length */
function sleeveTaut(S, T, th, n) {
  const g = S.geo, sv = S.sleeve, zs = g.hs - sv.e, zh = g.c + sv.e, rr = rimRound(sv);
  const cs = Math.cos(th), sn = Math.sin(th), ends = sleeveEnds(S, T, th), uLow = ends.uLow, uHead = ends.uHigh;
  /* the column's ends: on each part's side at the clamps, the gap off it (in the oval's own scale) */
  const r = ends.rAt(zs, "socket"), rh = ends.rAt(zh, "head");
  const f = filletPath([r * cs, r * sn, zs], uLow, apply(T, [rh * cs, rh * sn, zh]), uHead, sv.rLow, sv.rUp);
  let pts = resample(f.scale < 1 ? hermite(f.pts[0], uLow, f.pts[f.pts.length - 1], uHead, 24) : f.pts, 24).map(q => keepOut(g, T, q, rr));
  pts = relaxOut(g, T, rr, resample(pts, 24), 40);
  /* pulling taut straightens the set radii away, so round each end's corner again: tangent
   * to the part's side, radius as set, the arc's far end on the taut line */
  pts = roundEnd(pts, uLow, sv.rLow, zs - sv.zLow);
  pts = roundEnd(pts.slice().reverse(), scaled(uHead, -1), sv.rUp, sv.zHigh - zh).reverse();
  pts = resample(pts.map(q => keepOut(g, T, q, rr)), n);
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += len(sub(pts[i], pts[i - 1]));
  return {pts, L, r, cs, sn, ends};
}
/* where a sleeve column at angle th meets the parts at its clamps: its radius at height z on
 * either part (the side there plus the gap, in the oval's own scale), and its way up the limb
 * along each side there (up the socket's, and the head's turned with it) */
function sleeveEnds(S, T, th) {
  const g = S.geo, sv = S.sleeve, cs = Math.cos(th), sn = Math.sin(th), o = ovalRadius(g.a, g.b, th) / g.a;
  const rAt = (z, part) => o * (g.a * sideScale(g, part, z) + SLEEVE_GAP);
  const way = (z, part) => unit([cs * o * g.a * sideSlope(g, part, z), sn * o * g.a * sideSlope(g, part, z), 1]);
  return {rAt, uLow: way(g.hs - sv.e, "socket"), uHigh: mul(T.R, way(g.c + sv.e, "head"))};
}
/* the corner where a line comes along u to its first point and leaves along the rest:
 * rounded at radius R, the arc starting back along u (at most room back), ending on the line */
function roundEnd(pts, u, R, room) {
  if (!(R > 0) || pts.length < 3) return pts;
  const P = pts[0];
  /* the line's way out: the chord to a point about 2R along it */
  let k = 1, acc = 0;
  while (k < pts.length - 1 && acc + len(sub(pts[k], pts[k - 1])) < 2 * R) { acc += len(sub(pts[k], pts[k - 1])); k++; }
  const d = unit(sub(pts[k], P)), ang = Math.acos(Math.max(-1, Math.min(1, dot(u, d))));
  if (ang < 1e-3) return pts;
  const tl = Math.min(R * Math.tan(ang / 2), Math.max(0, room), 0.9 * len(sub(pts[pts.length - 1], P)));
  const Rk = tl / Math.tan(ang / 2), A = sub(P, scaled(u, tl)), arc = [];
  for (let i = 0; i <= 8; i++) arc.push(add(A, arcAt(u, d, Rk, ang * i / 8)));
  /* keep the line past the arc's end */
  let cum = 0, j = 1;
  while (j < pts.length && cum + len(sub(pts[j], pts[j - 1])) <= tl) { cum += len(sub(pts[j], pts[j - 1])); j++; }
  return arc.concat(pts.slice(j));
}
/* rounds of evening out and out of the parts again, so no stretch of it folds back where
 * neighbours were pushed out different ways */
function relaxOut(g, T, rr, pts, n) {
  /* (coarse first: a few points settle the span in few rounds, then finer ones the detail) */
  if (pts.length > 13 && n >= 20) { const m = pts.length; pts = resample(relaxOut(g, T, rr, resample(pts, Math.ceil(m / 2)), n), m); }
  for (let it = 0; it < n; it++) pts = pts.map((q, i) => (i === 0 || i === pts.length - 1 ? q : keepOut(g, T, add(scaled(q, 0.5), scaled(add(pts[i - 1], pts[i + 1]), 0.25)), rr)));
  return pts;
}
/* the sleeve's free length: its rest length less its stretch */
const sleeveFree = sv => (sv.rest > 0 ? sv.rest : 2 * sv.e + sv.span0) / (1 + sv.stretch);
/* one column of the sleeve at angle th: taut where the joint keeps it as long as its free
 * length, else it bows out by the rest */
function sleeveColumn(S, T, th, free) {
  const g = S.geo, sv = S.sleeve, rr = rimRound(sv), Lf = sleeveFree(sv);
  const tt = sleeveTaut(S, T, th, 2 * free), cs = tt.cs, sn = tt.sn;
  const outS = [cs, sn, 0], outH = mul(T.R, outS), dirAt = w => unit(add(scaled(outS, 1 - w), scaled(outH, w)));
  let mid = tt.pts;
  if (tt.L < Lf) {
    /* a sin^2 bow keeps the ends tangent; its added length is about (pi h)^2 / (4 L). It
     * bows square to the chord, at most half the chord high, so it never loops back on
     * itself (past that the sleeve is taken to squash along its length) */
    const chord = unit(sub(mid[mid.length - 1], mid[0])), Lc = len(sub(mid[mid.length - 1], mid[0]));
    const hb = Math.min(Lc / 2, 2 / Math.PI * Math.sqrt(tt.L * (Lf - tt.L)));
    mid = mid.map((q, i) => {
      const w = i / (mid.length - 1), d = dirAt(w), across = unit(sub(d, scaled(chord, dot(d, chord))));
      return add(q, scaled(across, hb * Math.sin(Math.PI * w) ** 2));
    });
  }
  mid = resample(relaxOut(g, T, rr, mid.map(q => keepOut(g, T, q, rr)), 4), free);
  const rl = tt.ends.rAt(sv.zLow, "socket"), rhi = tt.ends.rAt(sv.zHigh, "head");
  const rows = [keepOut(g, T, [rl * cs, rl * sn, sv.zLow], rr)].concat(mid, [keepOut(g, T, apply(T, [rhi * cs, rhi * sn, sv.zHigh]), rr)]);
  const ws = rows.map((q, k) => (k === 0 ? 0 : k === rows.length - 1 ? 1 : (k - 1) / (free - 1)));
  /* out radially, or square off the part where the sleeve lies on one */
  return {inner: rows, ends: tt.ends, outer: rows.map((q, k) => add(q, scaled(contactNormal(g, T, q, rr) || dirAt(ws[k]), sv.t)))};
}
/* how far the sleeve bulges at pose T: along each column, its inner line against a cubic
 * between its clamp ends with their tangents (up the socket, up the head), the mean offset
 * taken out; the largest left, mm. A taut sleeve hugs the cubic, a fold kicks away from it */
function sleeveBulge(S, T, cols, free, th0) {
  free = free || 12;
  let worst = 0;
  for (let j = 0; j < cols; j++) {
    const th = (th0 || 0) + 2 * Math.PI * j / cols, col = sleeveColumn(S, T, th, free), rows = col.inner;
    const ref = hermite(rows[0], col.ends.uLow, rows[rows.length - 1], col.ends.uHigh, 64), out = mul(T.R, [Math.cos(th), Math.sin(th), 0]);
    const offs = rows.map(q => {
      let best = Infinity, k0 = 0;
      for (let k = 0; k < ref.length; k++) { const d = len(sub(q, ref[k])); if (d < best) { best = d; k0 = k; } }
      const w = k0 / (ref.length - 1), dir = unit(add(scaled([Math.cos(th), Math.sin(th), 0], 1 - w), scaled(out, w)));
      return Math.sign(dot(sub(q, ref[k0]), dir)) * best;
    });
    const mean = offs.reduce((s0, v) => s0 + v, 0) / offs.length;
    /* where it lies on a part, the part sets its shape: only the free sleeve can fold out */
    offs.forEach((v, k) => { if (!contactNormal(S.geo, T, rows[k], rimRound(S.sleeve))) worst = Math.max(worst, v - mean); });
  }
  return worst;
}
function sleeveMesh(S, T, cols, free) {
  const sf = sleeveSurface(S, T, Math.max(SLEEVE_COLS_MIN, cols || 96), free), C = sf.inner.length, R = sf.inner[0].length, pos = [];
  const I = (j, k) => (j % C) * R + k, O = (j, k) => C * R + (j % C) * R + k, tri = [];
  for (const side of [sf.inner, sf.outer]) for (const col of side) for (const q of col) pos.push(q[0], q[1], q[2]);
  for (let j = 0; j < C; j++) {
    for (let k = 0; k + 1 < R; k++) {
      tri.push(O(j, k), O(j + 1, k), O(j + 1, k + 1), O(j, k), O(j + 1, k + 1), O(j, k + 1));
      tri.push(I(j, k), I(j + 1, k + 1), I(j + 1, k), I(j, k), I(j, k + 1), I(j + 1, k + 1));
    }
    tri.push(I(j, 0), I(j + 1, 0), O(j + 1, 0), I(j, 0), O(j + 1, 0), O(j, 0));
    tri.push(I(j, R - 1), O(j + 1, R - 1), I(j + 1, R - 1), I(j, R - 1), O(j, R - 1), O(j + 1, R - 1));
  }
  return {positions: pos, triangles: tri};
}
/* the view's sleeve as the joint turns, without rebuilding it in CAD each frame: the CAD
 * sleeve at rest (positions, x y z per vertex, mm) is tied once to the rest grid
 * (sleeveSurface at cols columns): each point's column (angle round the oval), row (along
 * the limb) and how far it sits from the inner skin to the outer (0 to 1). move(T) puts each
 * point at the same place in the grid at pose T. Points under the inner skin by more than a
 * hair (a strap in a part's slot) move with their part: the socket's stay, the head's turn
 * with it. Tested against a CAD rebuild at a pose in the STEP library trial: within 1 mm,
 * most of it at the fold */
function sleeveBender(S, positions, cols) {
  const g = S.geo, rest = sleeveSurface(S, IDENTITY, cols), C = rest.inner.length, R = rest.inner[0].length, n = positions.length / 3;
  const ovalScale = (x, y) => Math.hypot(x / g.a, y / g.b) * g.a, zMid = (S.sleeve.zLow + S.sleeve.zHigh) / 2;
  const column = new Float64Array(n), row = new Float64Array(n), across = new Float64Array(n), part = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    const x = positions[3 * i], y = positions[3 * i + 1], z = positions[3 * i + 2];
    /* (column j lies in the plane through the axis at 2 pi j / C) */
    let th = Math.atan2(y, x);
    if (th < 0) th += 2 * Math.PI;
    let c = th / (2 * Math.PI) * C, j0 = 0, j1 = 0, f = 0;
    const blend = (side, k, fk) => [0, 1, 2].map(m => (1 - f) * ((1 - fk) * side[j0][k][m] + fk * side[j0][k + 1][m]) + f * ((1 - fk) * side[j1][k][m] + fk * side[j1][k + 1][m]));
    /* the column, row and depth together: the outer skin sits off the inner's column and row
     * where the side slopes or curves, so each is found again at the others last found (each
     * column climbs the limb at rest), a few rounds */
    let k = 0, fk = 0, t = 0;
    for (let round = 0; round < 4; round++) {
      c = ((c % C) + C) % C; j0 = Math.floor(c) % C; j1 = (j0 + 1) % C; f = c - Math.floor(c);
      const zAt = kk => (1 - t) * ((1 - f) * rest.inner[j0][kk][2] + f * rest.inner[j1][kk][2]) + t * ((1 - f) * rest.outer[j0][kk][2] + f * rest.outer[j1][kk][2]);
      k = 0;
      while (k < R - 2 && zAt(k + 1) < z) k++;
      const z0 = zAt(k), z1 = zAt(k + 1);
      fk = Math.max(0, Math.min(1, z1 > z0 ? (z - z0) / (z1 - z0) : 0));
      const inner = blend(rest.inner, k, fk), outer = blend(rest.outer, k, fk), si = ovalScale(inner[0], inner[1]), so = ovalScale(outer[0], outer[1]);
      t = so > si ? (ovalScale(x, y) - si) / (so - si) : 0;
      if (t < -0.05) break;
      const at = [0, 1].map(m => (1 - t) * inner[m] + t * outer[m]);
      c += Math.atan2(Math.sin(th - Math.atan2(at[1], at[0])), Math.cos(th - Math.atan2(at[1], at[0]))) / (2 * Math.PI) * C;
    }
    c = ((c % C) + C) % C;
    column[i] = c; row[i] = k + fk; across[i] = t;
    part[i] = across[i] < -0.05 ? (z > zMid ? 2 : 1) : 0;
  }
  function move(T, out) {
    const grid = sleeveSurface(S, T, cols);
    out = out || new Float32Array(positions.length);
    for (let i = 0; i < n; i++) {
      if (part[i] === 1) { out[3 * i] = positions[3 * i]; out[3 * i + 1] = positions[3 * i + 1]; out[3 * i + 2] = positions[3 * i + 2]; continue; }
      if (part[i] === 2) {
        const p = [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
        for (let m = 0; m < 3; m++) out[3 * i + m] = T.R[m][0] * p[0] + T.R[m][1] * p[1] + T.R[m][2] * p[2] + T.t[m];
        continue;
      }
      const c = column[i], j0 = Math.floor(c) % C, j1 = (j0 + 1) % C, f = c - Math.floor(c);
      const k = Math.min(R - 2, Math.floor(row[i])), fk = row[i] - k, t = across[i];
      for (let m = 0; m < 3; m++) {
        const at = side => (1 - f) * ((1 - fk) * side[j0][k][m] + fk * side[j0][k + 1][m]) + f * ((1 - fk) * side[j1][k][m] + fk * side[j1][k + 1][m]);
        out[3 * i + m] = (1 - t) * at(grid.inner) + t * at(grid.outer);
      }
    }
    return out;
  }
  return {move, count: n};
}
/* where lines or ties are missing, as angles (deg) to add: a line turns the head toward its
 * own side, so turning toward m wants one near m - 90 deg (its arm about that way's axis goes
 * as sin(m - th)); a tie pulls back from the side it's on, near m + 90. Each way round the
 * circle wants one within 60 deg of that (half its arm or better). The default layout's
 * angles (lines square on, ties at the diagonals) are tried, each pick the one that serves
 * the most ways left over, so an empty list gets the default and a gap gets what fills it */
function missingAngles(kind, angles) {
  const sign = kind === "tie" ? -1 : 1, have = angles.map(a0 => a0 * DEG), ways = [];
  for (let i = 0; i < 72; i++) ways.push(2 * Math.PI * i / 72);
  const serves = (th, m) => sign * Math.sin(m - th) >= 0.5 - 1e-9;
  const base = kind === "tie" ? [45, 135, 225, 315] : [0, 90, 180, 270], other = kind === "tie" ? [0, 90, 180, 270] : [45, 135, 225, 315];
  const add = [];
  let open = ways.filter(m => !have.some(th => serves(th, m)));
  for (let n = 0; n < 8 && open.length; n++) {
    let best = null, bestN = 0;
    for (const d of base.concat(other)) {
      if (have.concat(add.map(a0 => a0 * DEG)).some(th => Math.abs(Math.atan2(Math.sin(th - d * DEG), Math.cos(th - d * DEG))) < 10 * DEG)) continue;
      const k = open.filter(m => serves(d * DEG, m)).length;
      if (k > bestN) { best = d; bestN = k; }
    }
    if (best === null) break;
    add.push(best);
    open = open.filter(m => !serves(best * DEG, m));
  }
  return add;
}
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
  const fl = flexDeg * DEG, sd = sideDeg * DEG, phi = hypot(fl, sd);
  if (phi < 1e-9) return IDENTITY;
  const al = Math.atan2(sd, fl), P = poseOf(S.geo, al, phi), lift = liftOf(P, headPoints(S.geo).dome, S.socket);
  return {R: P.R, t: add(P.t, [0, 0, lift]), lift};
}
const api = {sleeveSurface, sleeveMesh, sleeveBender, strapEnds, sleeveBulge, sleeveTaut, sleeveRows, filletPath, SLEEVE_GAP, rimRound, largest, smallest, MAX_STEPS,
  design, viewRoutes, missingAngles, WAYS, HUMAN, capMaterial, CAP_NAMES, PTFE, frictionOf, hertz, ovalRadius, pivotRadius, poseOf, posesOf, rangeAt, liftOf, riseOf, headPoints, socketOf, viewPose, apply, rot, inFoot, corners, ovalRing, DEG, HOLE_EXTRA};
root.gbox = root.gbox || {};
root.gbox.joint = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
