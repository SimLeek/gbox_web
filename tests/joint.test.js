/* node --test tests/ : the oval joint (joint/): pivots and lift, the rim and the
 * spans the auto sizing picks, the lines' torque and speed, Hertz at the socket, the tie-in's
 * hold, the parts as closed solids (manifold-3d, the same version the page loads), and the
 * page mounted from the landing page without a browser. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const J = require("../joint/joint_calc.js");
const JS = require("../joint/joint_solids.js");
const KN = require("../lib/kernel.js");
const ST = require("../lib/stl.js");
const {load} = require("./page_shim.js");
const {loadCad} = require("./cad_shim.js");
const DEG = Math.PI / 180;
let wasm = null;
const kernel = async () => {
  if (!wasm) { const M = (await import("manifold-3d")).default; wasm = await M(); wasm.setup(); }
  return wasm;
};
const base = over => Object.assign({width: 36, depth: 26, dome: 0, wall: 0, rim: 0, gap: 0.2, cap: null, mat: "PETG (Ultimaker)", make: {method: "print", tool: 0.4}, target: 1.5,
  flexRange: 60, sideRange: 25, mu: 0.04, lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 100, speed: 50, anchor: "tie"})),
  lineDia: 0.5, lineBreak: 0, ties: [45, 135, 225, 315].map(a => ({angle: a, anchor: "tie", span: 0})), tieMat: "Pebax 2533 (77A)", tieE: 0, tieUts: 0,
  cordDia: 2, stretch: 0.1, screw: null, cover: false, loads: {push: 50, pull: 10, twist: 0, twistMult: 1, torque: 0}}, over || {});
/* the socket's inside at height z along th (its hollow, then the bore), as the calc keeps
 * its anchors clear of */
const insideAt = (g, z, th) => {
  if (z >= -g.gap) { const q = Math.sqrt(Math.max(0, 1 - ((z - g.c) / (g.c + g.gap)) ** 2)); return J.ovalRadius((g.a + g.gap) * q, (g.b + g.gap) * q, th); }
  return J.ovalRadius(g.a - g.t, g.b - g.t, th);
};
const clearOfHollow = (g, an) => { for (let k = 0; k <= 12; k++) { const z = an.z0 + (an.z1 - an.z0) * k / 12; if (an.r - an.depth < insideAt(g, z, an.th) + 1 - 1e-9) return false; } return true; };

test("pivots: flex turns about the tip's curvature b^2/c, side about a^2/c (Euler between)", () => {
  const g = {a: 18, b: 13, c: 10};
  assert.ok(Math.abs(J.pivotRadius(g, 0) - 13 * 13 / 10) < 1e-12);
  assert.ok(Math.abs(J.pivotRadius(g, Math.PI / 2) - 18 * 18 / 10) < 1e-12);
  const al = 30 * DEG, k = 10 * (Math.sin(al) ** 2 / 324 + Math.cos(al) ** 2 / 169);
  assert.ok(Math.abs(J.pivotRadius(g, al) - 1 / k) < 1e-12);
  /* range: an ellipse in angles */
  const p = {flexRange: 60, sideRange: 25};
  assert.ok(Math.abs(J.rangeAt(p, 0) / DEG - 60) < 1e-9 && Math.abs(J.rangeAt(p, Math.PI / 2) / DEG - 25) < 1e-9);
});

test("lift: a round head (a = b = c) turns in its socket without rising; an oval rises", () => {
  const round = {a: 13, b: 13, c: 13, gc: 0.2, Ao: 15, Bo: 15};
  const sk = J.socketOf(round, 6), pts = J.headPoints(round).dome;
  for (const al of [0, 1, 2.5]) assert.ok(J.liftOf(J.poseOf(round, al, 40 * DEG), pts, sk) < 1e-9, "round, axis " + al);
  /* no clearance: flex with c = b runs on a circle; a side turn lifts it, more with a deeper rim */
  const oval = {a: 18, b: 13, c: 13, gc: 0, Ao: 20, Bo: 15}, ptso = J.headPoints(oval).dome;
  const at = (hs, al, deg) => J.liftOf(J.poseOf(oval, al, deg * DEG), ptso, J.socketOf(oval, hs));
  assert.ok(at(6, 0, 30) < 1e-9, "flex: c = b runs on a circle");
  assert.ok(at(3, Math.PI / 2, 20) > 0.1, "side: the oval rides up");
  assert.ok(at(6, Math.PI / 2, 20) > at(3, Math.PI / 2, 20), "deeper rim, more lift");
});

test("Hertz (Hamrock and Brewe): equal radii give the round contact's p_max", () => {
  /* a 10 mm ball on a flat (socket radius huge), 100 N, steel on steel */
  const E = 200e9, nu = 0.3, W = 100, R = 10e-3;
  const h = J.hertz(W, [10, 10], [1e12, 1e12], E, nu, E, nu);
  const Estar = E / (2 * (1 - nu * nu)), a = Math.cbrt(3 * W * R / (4 * Estar)), p0 = 3 * W / (2 * Math.PI * a * a);
  assert.ok(Math.abs(h.pmax / p0 - 1) < 0.01, h.pmax + " vs " + p0);
  /* conforming: a socket a hair bigger spreads the load far wider */
  const conf = J.hertz(W, [10, 10], [10.2, 10.2], E, nu, E, nu);
  assert.ok(conf.pmax < h.pmax / 10);
});

test("design: the default wrist sizes with no problems, and its numbers hold together", () => {
  const S = J.design(base());
  assert.deepEqual(S.problems, {shape: [], lines: [], ties: []});
  /* a line runs on the head's side, so its arm is the oval's radius there: torque = pull x
   * arm. Direct drive: at centre the line at 90 deg flexes it (arm b), the one at 0 deg
   * turns it to the side (arm a), and the lines on the axis add nothing */
  assert.ok(Math.abs(S.lines[0].offset - 18) < 1e-12 && Math.abs(S.lines[1].offset - 13) < 1e-12);
  assert.ok(Math.abs(S.lines[1].torque - 100 * 13 * 1e-3) < 1e-12);
  /* (the line itself runs half its thickness out from the side) */
  const half = S.p.lineDia / 2;
  assert.ok(Math.abs(S.motion.flexUp.torque - 100 * (13 + half) * 1e-3) < 1e-9 && Math.abs(S.motion.sideUp.torque - 100 * (18 + half) * 1e-3) < 1e-9, S.motion.flexUp.torque + " " + S.motion.sideUp.torque);
  /* speed = line speed / arm */
  assert.ok(Math.abs(S.motion.flexUp.rpm - 50 / (13 + half) * 60 / (2 * Math.PI)) < 1e-9);
  /* no tabs: every anchor is cut into a part's side, the wall deep enough for it; the
   * socket's outside is the head's oval, so lines and cords run straight down one side */
  assert.ok(S.geo.Ao === 18 && S.geo.Bo === 13);
  for (const l of S.lines) assert.ok(l.ear.depth + 1 <= S.geo.t + 1e-9 && l.ear.part === "head", "line " + l.i + " fits the head's wall");
  for (const t of S.ties) {
    assert.ok(t.head.depth + 1 <= S.geo.t + 1e-9 && t.head.z0 >= S.geo.c, "tie " + t.j + ": head anchor above the dome's base");
    assert.ok(t.base.z1 <= S.geo.hs && t.base.holes.every(h => h.axis !== "z" || h.z1 <= S.geo.hs), "tie " + t.j + ": socket anchor in its side, below the rim");
    assert.ok(clearOfHollow(S.geo, t.base), "tie " + t.j + ": socket anchor clear of the hollow");
    assert.ok(Math.abs(t.L0 - (S.geo.c - S.geo.hs + 2 * t.e)) < 1e-9, "straight down the side at rest");
  }
  /* ties nearest the joint, lines past them: a full cover over the ties never crosses a line */
  const tieTop = Math.max(...S.ties.map(t => t.head.z1));
  for (const l of S.lines) assert.ok(l.auto && l.ear.z0 > tieTop, "line " + l.i + " past the ties");
  assert.ok(S.worstDrive >= 1, "lines win everywhere: " + S.worstDrive);
  for (const c of S.checks) assert.ok(c.sf >= 1.5 - 1e-6, c.name + " SF " + c.sf);
  /* the rim never lets the head's tube rest on it, and is the deepest that does */
  const g = S.geo, poses = J.posesOf(S.p), pts = J.headPoints(g);
  const sets = hs => { const sk = J.socketOf(g, hs); return poses.some(q => { const T = J.poseOf(g, q.al, q.phi); return J.liftOf(T, pts.neck, sk) > J.liftOf(T, pts.dome, sk) + 1e-6; }); };
  assert.ok(!sets(g.hs) && sets(g.hs + 0.05), "rim " + g.hs);
  /* ties at rest: E A x stretch */
  const t = S.ties[0];
  assert.ok(Math.abs(t.k * (t.L0 - t.Lf) - 12e6 * Math.PI * 1e-6 * 0.1) < 1e-9);
  /* every tie's cord stays under break / target over the range */
  assert.ok(S.tie.breakN / S.edgeTension >= 1.5 - 1e-6);
});

test("tie-in: the U is one round arc that grows to hold the pull at the target (0.577 x yield x skin area)", () => {
  const at = pull => J.design(base({lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull, speed: 50, anchor: "tie"}))})).lines[0].ear;
  const e = at(400), small = at(100), yieldPa = 46.2e6, h = e.dh / 2;
  assert.ok(e.arcRadius > small.arcRadius && small.arcRadius >= 2 * small.dh - 1e-9, e.arcRadius + " vs " + small.arcRadius);
  /* the skin over the arc, by sums: depth sqrt(R^2 - z^2) - h along the arc's chord */
  let A = 0;
  const R = e.arcRadius, N = 20000;
  for (let i = 0; i < N; i++) { const z = -R + 2 * R * (i + 0.5) / N; A += Math.max(0, Math.sqrt(R * R - z * z) - h) * 2 * R / N; }
  assert.ok(Math.abs(e.capacity - 0.577 * yieldPa * A * 1e-6) / e.capacity < 1e-4);
  assert.ok(e.capacity / 400 >= 1.5 - 1e-9);
  /* one arc hole, no straight tunnel or square turn */
  assert.deepEqual(e.holes.map(x => x.axis), ["arc"]);
});

test("problems: a locked wall too thin for the anchors, crowded holes and too little pull all show", () => {
  const thin = J.design(base({wall: 2}));
  assert.ok(thin.problems.shape.some(t => /too thin for the anchors; at least|too thin for the anchors: at least/.test(t)), JSON.stringify(thin.problems));
  const crowd = J.design(base({lines: [{angle: 0, distance: 25, pull: 100, speed: 50, anchor: "tie"}, {angle: 2, distance: 25, pull: 100, speed: 50, anchor: "tie"}]}));
  assert.ok(crowd.problems.shape.some(t => /overlap/.test(t)));
  const weak = J.design(base({lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 0.5, speed: 50, anchor: "tie"}))}));
  assert.ok(weak.problems.lines.some(t => /Lines can't turn it/.test(t)));
});

test("a line anchored among the ties: a warning, and with a full cover a problem", () => {
  const among = cover => J.design(base({cover, lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 5, pull: 100, speed: 50, anchor: "tie"}))}));
  const cords = among(false), covered = among(true);
  assert.ok(cords.flags.some(t => /among the ties/.test(t)) && !cords.problems.lines.some(t => /among the ties/.test(t)), JSON.stringify(cords.flags));
  assert.ok(covered.problems.lines.some(t => /among the ties, so it crosses the cover: Dist at least/.test(t)), JSON.stringify(covered.problems));
});

test("with a cap and screws, the socket's anchors stay in its side below the rim, clear of the hollow", () => {
  const S = J.design(base({cap: {name: J.PTFE, t: 1}, ties: [45, 135, 225, 315].map(a => ({angle: a, anchor: "screw", span: 0})),
                           lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 100, speed: 50, anchor: "screw"}))}));
  assert.deepEqual(S.problems, {shape: [], lines: [], ties: []});
  for (const t of S.ties) assert.ok(t.base.z1 <= S.geo.hs && clearOfHollow(S.geo, t.base), "tie " + t.j);
  /* the rim's edge, the oval less the hollow, stays at least the smallest wall */
  const g = S.geo, q = Math.sqrt(1 - ((g.hs - g.c) / (g.c + g.gap)) ** 2);
  assert.ok(g.b - (g.b + g.gap) * q >= 1 - 1e-6 && g.a - (g.a + g.gap) * q >= 1 - 1e-6);
});

test("a cord pulled past the rim wraps over its edge: its path bends there and is longer than straight", () => {
  const S = J.design(base()), t = S.ties[1], T = J.viewPose(S, 60, 0);
  const path = S.tieRoute(T, t), L = path.slice(1).reduce((s, P, k) => s + Math.hypot(P[0] - path[k][0], P[1] - path[k][1], P[2] - path[k][2]), 0);
  const straight = Math.hypot(...[0, 1, 2].map(k => path[path.length - 1][k] - path[0][k]));
  assert.ok(path.length >= 3 && L > straight + 1e-6, JSON.stringify(path));
  assert.ok(S.tieRoute(J.viewPose(S, 0, 0), t).length === 2, "straight at rest");
});

test("weaker lines (30 N): auto spans grow so the lines win", () => {
  const strong = J.design(base()), weaker = J.design(base({lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 30, speed: 50, anchor: "tie"}))}));
  assert.ok(weaker.ties[1].L0 > strong.ties[1].L0, weaker.ties[1].L0 + " vs " + strong.ties[1].L0);
  assert.ok(weaker.worstDrive >= 1);
});

test("lines are guided: each crosses the edges in its own plane, so it keeps its arm at the range's diagonal edges", () => {
  /* a big joint, strong lines and long cords: unguided, the far line slid round the head's
   * edge at full flex and lost its arm (0 N m) */
  const S = J.design(base({width: 50, depth: 38, flexRange: 65, cordDia: 4, lineDia: 1.5, loads: {push: 1400, pull: 785, twist: 9, twistMult: 1},
                           lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 1000, speed: 50, anchor: "tie"}))}));
  assert.ok(S.worstDrive > 1, JSON.stringify(S.problems.lines));
  for (const [f, sd] of [[65, 0], [-65, 0], [40, 18], [0, 25]]) {
    const T = J.viewPose(S, f, sd);
    for (const l of S.lines) for (const q of S.lineRoute(T, l)) {
      /* across the line's plane (through the limb's axis, then posed with the head above the rim) */
      const across = -Math.sin(l.th) * q[0] + Math.cos(l.th) * q[1];
      if (q[2] < S.geo.hs + 1e-9) assert.ok(Math.abs(across) < 1e-6, l.angle + ": " + across);
    }
  }
});

test("parts: head, socket and cap are each one closed solid, ties and screws both", async () => {
  const w = await kernel();
  for (const anchor of ["tie", "screw"]) {
    const S = J.design(base({cap: {name: J.PTFE, t: 1}, lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 100, speed: 50, anchor})),
                             ties: [45, 135, 225, 315].map(a => ({angle: a, anchor, span: 0}))}));
    assert.deepEqual(S.problems, {shape: [], lines: [], ties: []}, anchor);
    const P = JS.build(w, S);
    for (const k of ["head", "socket", "cap"]) {
      const c = ST.check(KN.cornersOf(P[k]));
      assert.ok(c.closed && c.shells === 1 && c.volume > 0, anchor + " " + k + ": " + JSON.stringify(c));
    }
    /* tie-in: each U is one tunnel through the wall (a handle): lines and ties in the head,
     * ties only in the socket */
    if (anchor === "tie") { assert.equal(P.genus.head, 8); assert.equal(P.genus.socket, 4); } else { assert.equal(P.genus.head, 0); assert.equal(P.genus.socket, 0); }
  }
});

const LOADS = {push: 50, pull: 10, twist: 0, twistMult: 1, torque: 0};
const SLEEVE = {hold: "sleeve", tieMat: "Silicone 30A (cast, Elastosil LR 3003/30)", sleeve: {t: 1.5, rLow: 3, rUp: 3, span: 0}};

test("bisection: a search that can't reach its tol stops at the cap and keeps its safe end", () => {
  let n = 0;
  const x = J.largest(v => { n++; return v < 0.3; }, 0, 1, 0);
  assert.ok(n <= J.MAX_STEPS + 2 && x < 0.3 && x > 0.3 - 1e-12, n + " " + x);
  n = 0;
  const y = J.smallest(v => { n++; return v > 0.3; }, 0, 1, 0);
  assert.ok(n <= J.MAX_STEPS + 2 && y > 0.3 && y < 0.3 + 1e-12);
});

test("loads: push adds to the socket's load and the friction the lines beat; pull past the seat warns", () => {
  const none = J.design(base({loads: {push: 0, pull: 0, twistMult: 1}})), push = J.design(base({loads: {push: 200, pull: 0, twistMult: 1}}));
  assert.ok(Math.abs(push.Nmax - none.Nmax - 200) < 1e-6);
  assert.ok(push.worstDrive < none.worstDrive && push.press > none.press);
  const pull = J.design(base({loads: {push: 0, pull: 40, twistMult: 1}}));
  assert.ok(pull.flags.some(t => /lifts the head off its seat/.test(t)) && pull.hold.seated < 40);
  const c = pull.checks.find(k => /Holds your pull/.test(k.name));
  assert.ok(c && Math.abs(c.sf - pull.hold.pullCap / 40) < 1e-9);
  /* pulled straight out, all four cords stretch alike until one breaks: 4 x its break here */
  assert.ok(Math.abs(pull.hold.pullCap - 4 * pull.ties[0].breakN) / pull.hold.pullCap < 1e-6);
});

test("twist: an oval cams up its socket and holds more than a round head; push helps; it comes back", () => {
  const oval = J.design(base({loads: LOADS})), round = J.design(base({width: 26, depth: 26, flexRange: 30, sideRange: 30, loads: LOADS}));
  assert.ok(oval.ok && round.ok, JSON.stringify([oval.problems, round.problems]));
  /* a round head twists free in its socket (no lift), held by the cords leaning alone */
  assert.ok(round.twistCurve.every(q => q.psi > 0) && J.liftOf({R: J.rot([0, 0, 1], 0.5), t: [0, 0, 0]}, J.headPoints(round.geo).dome, round.socket) < 1e-9);
  const at = (S, deg) => S.twistCurve[deg - 1].torque;
  assert.ok(at(oval, 30) > at(round, 30), at(oval, 30) + " vs " + at(round, 30));
  /* more push, more torque to turn it while it rides up (on average over the turn: the lift
   * rises in steps as other points of the dome take the load) */
  const pushed = J.design(base({loads: Object.assign({}, LOADS, {push: 300})}));
  const mean = S => S.twistCurve.slice(9, 60).reduce((t, q) => t + q.torque, 0) / 51;
  assert.ok(mean(pushed) > mean(oval) * 1.1, mean(pushed) + " vs " + mean(oval));
  /* the auto twist: multiplier x pull x the mean radius; the check is the peak over it */
  assert.ok(Math.abs(oval.twist.load - 10 * Math.sqrt(18 * 13) * 1e-3) < 1e-12);
  assert.ok(Math.abs(oval.twist.sf - oval.twist.peak / oval.twist.load) < 1e-12 && oval.twist.turn > 0);
  assert.ok(oval.twist.returns, "comes back to centre");
  /* the curve runs on smoothly: no jump from one degree to the next past a tenth of its peak */
  for (let k = 1; k < oval.twistCurve.length; k++) assert.ok(Math.abs(oval.twistCurve[k].torque - oval.twistCurve[k - 1].torque) < 0.1 * oval.twist.peak + 0.05, "jump at " + k);
});

test("sleeve: stiffer in twist than cords, holds the pull, and its lines anchor past it", () => {
  const strong = [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 120, speed: 50, anchor: "tie"}));
  const cords = J.design(base({loads: LOADS})), sl = J.design(base(Object.assign({loads: LOADS, lines: strong}, SLEEVE)));
  assert.deepEqual(sl.problems, {shape: [], lines: [], ties: []});
  const at = (S, deg) => S.twistCurve[deg - 1].torque;
  assert.ok(at(sl, 5) > 2 * at(cords, 5), at(sl, 5) + " vs " + at(cords, 5));
  assert.ok(sl.ties.every(cl => cl.anchor === "clamp" && cl.head.holes.length === 1) && sl.fibers.length > 0);
  for (const l of sl.lines) assert.ok(l.ear.z0 > sl.sleeve.zHigh, "line " + l.i + " past the sleeve");
  /* a line put under the sleeve is a problem, the sleeve being a full cover */
  const under = J.design(base(Object.assign({loads: LOADS, lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 5, pull: 100, speed: 50, anchor: "tie"}))}, SLEEVE)));
  assert.ok(under.problems.lines.some(t => /under the sleeve/.test(t)));
});

test("sleeve shape: straight at rest, tangent to each part at its ends as the joint turns, closed", () => {
  const S = J.design(base(Object.assign({loads: LOADS}, SLEEVE))), I = {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]};
  const rest = J.sleeveSurface(S, I, 16);
  for (let j = 0; j < 16; j++) for (const q of rest.inner[j]) assert.ok(Math.abs(Math.hypot(q[0] / 18, q[1] / 13) * 18 - 18 - J.SLEEVE_GAP) < 1e-9, "on the oval, a gap off, at rest");
  const T = J.viewPose(S, 40, 0), bent = J.sleeveSurface(S, T, 16);
  for (let j = 0; j < 16; j++) {
    const col = bent.inner[j], d0 = [0, 1, 2].map(k => col[2][k] - col[1][k]), n0 = Math.hypot(...d0);
    assert.ok(d0[2] / n0 > 0.9, "leaves the socket going up its side, column " + j + ": " + d0[2] / n0);
  }
  for (const T2 of [I, T]) {
    const m = J.sleeveMesh(S, T2, 48), P = m.positions, corners = [];
    for (const v of m.triangles) corners.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
    const c = ST.check(Float32Array.from(corners));
    assert.ok(c.closed && c.shells === 1 && c.volume > 0, JSON.stringify(c));
  }
});

test("sleeve stretch: auto keeps every side taut so none folds out; slack folds and warns", () => {
  const S = J.design(base(Object.assign({loads: LOADS}, SLEEVE, {sleeve: Object.assign({}, SLEEVE.sleeve, {stretch: null})})));
  assert.ok(S.sleeve.auto && S.sleeve.stretch > 0 && S.sleeve.stretch >= S.sleeve.need - 1e-9, JSON.stringify([S.sleeve.stretch, S.sleeve.need]));
  assert.ok(!S.flags.some(f => /slack/.test(f)), S.flags.join(" | "));
  assert.ok(S.sleeve.bulge.mm < 1.5, "taut: bulge " + S.sleeve.bulge.mm);
  const Z = J.design(base(Object.assign({loads: LOADS}, SLEEVE, {sleeve: Object.assign({}, SLEEVE.sleeve, {stretch: 0})})));
  assert.ok(Z.flags.some(f => /slack/.test(f)), Z.flags.join(" | "));
  assert.ok(Z.sleeve.bulge.mm > 2.5 && Z.sleeve.bulge.mm > 2 * S.sleeve.bulge.mm, "slack: bulge " + Z.sleeve.bulge.mm);
  /* every side at least its free length at the range's edge: it never has to bow */
  const free = (2 * S.sleeve.e + S.sleeve.span0) / (1 + S.sleeve.stretch);
  for (const [f, sd] of [[60, 0], [-60, 0], [0, 25], [0, -25]]) {
    const T = J.viewPose(S, f, sd);
    for (let j = 0; j < 24; j++) assert.ok(J.sleeveTaut(S, T, 2 * Math.PI * j / 24, 24).L >= free - 1e-6, f + " " + sd + " column " + j);
  }
});

/* the auto design: human loads scaled to the tube, an end sized for pitting, cords and lines
 * sized for the pull and the torque */
const HUMANLIKE = {mat: "Nylon (Ultimaker)", cordDia: null, lineDia: null, end: null, loads: {push: null, pull: null, twist: 0, twistMult: 0.5},
  lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: null, speed: null, anchor: "tie"}))};

test("auto loads: a human wrist's push, pull and torque, scaled to the tube (area, area, size^3)", () => {
  const S = J.design(base(HUMANLIKE)), sc = 36 * 26 / (37 * 28);
  assert.equal(S.loads.push, Math.round(1400 * sc));
  assert.equal(S.loads.pull, Math.round(785 * sc));
  /* each way its own: a wrist's flexion, extension, radial and ulnar (Delp 1996) */
  for (const [w, v] of Object.entries({flexUp: 12.2, flexDown: 7.1, sideUp: 11, sideDown: 9.5})) assert.ok(Math.abs(S.loads.torques[w] - v * sc ** 1.5) < 0.06, w + " " + S.loads.torques[w]);
  assert.deepEqual(S.problems, {shape: [], lines: [], ties: []});
  const sf = re => S.checks.find(c => re.test(c.name)).sf;
  /* each auto size lands on the target, not far past it */
  assert.ok(sf(/Holds your pull/) >= 1.5 && sf(/Holds your pull/) < 1.8, "cords for the pull: " + sf(/Holds your pull/));
  assert.ok(sf(/Your torque at centre/) >= 1.5 - 1e-9 && sf(/Your torque at centre/) < 1.6, "lines for the torque: " + sf(/Your torque at centre/));
  assert.ok(sf(/Lines turn it every way/) >= 1.5 - 1e-9, "lines beat friction everywhere");
  assert.ok(sf(/Head on socket: pitting/) >= 1.5 - 1e-9 && S.end.k > 1, "end grew for pitting: " + S.end.k);
  /* a line's speed meets your turn speed with its arm: flex for the lines at 90 and 270 deg, side for 0 and 180 */
  for (const l of S.lines) assert.ok(l.speedAuto && l.speed >= (l.angle % 180 ? 300 : 102) * Math.PI / 180 * l.offset * 0.99, l.angle + ": " + l.speed);
  /* light loads: the end stays the tube's size */
  const L = J.design(base({end: null}));
  assert.equal(L.end.k, 1);
});

test("a material too weak for the loads still sizes: the tube goes solid and shows its SF", () => {
  const S = J.design(base(Object.assign({}, HUMANLIKE, SLEEVE, {mat: "PETG (Ultimaker)", sleeve: Object.assign({}, SLEEVE.sleeve, {t: null, stretch: null})})));
  assert.deepEqual(S.problems.shape, []);
  const tube = S.checks.find(c => /Tube/.test(c.name)).sf;
  assert.ok(tube < 1.5 && tube > 1, String(tube));
  assert.ok(S.flags.some(f => /even solid/.test(f)), S.flags.join(" | "));
});

test("parts with a bigger or smaller end: each one closed solid, tapered to the tube", async () => {
  const w = await kernel();
  for (const end of [1.3, 0.85]) {
    const S = J.design(base({end}));
    assert.ok(Math.abs(S.geo.a - 18 * end) < 1e-9 && S.geo.ta === 18, end + ": " + S.geo.a);
    const P = JS.build(w, S);
    for (const k of ["head", "socket"]) {
      const c = ST.check(KN.cornersOf(P[k]));
      assert.ok(c.closed && c.shells === 1 && c.volume > 0, end + " " + k + ": " + JSON.stringify(c));
    }
    assert.equal(P.genus.head, 8); assert.equal(P.genus.socket, 4);
  }
});

test("bevel: auto starts at the joint; a set one moves it; too near the cup is a problem; the sleeve clamps on it", async () => {
  /* at human loads (your torque sets the lines' pull) the head's starts at the dome's base */
  const H = J.design(base(Object.assign({}, HUMANLIKE, {end: 1.3})));
  assert.ok(H.geo.zEndTop < H.geo.c + 0.5, "human: " + H.geo.zEndTop + " vs " + H.geo.c);
  /* with a set pull and no torque, it moves up only as far as keeps the lines within 10 % of the pull they'd need on the full width */
  const L = J.design(base({end: 1.3}));
  assert.ok(L.geo.zEndTop > L.geo.c && L.geo.zEndTop < L.lines[0].zA, "set pull: " + L.geo.zEndTop);
  for (const end of [1.3, 0.85]) {
    const S = J.design(base({end})), g = S.geo;
    /* on the head at or past the dome's base (as near as a wider tube clears the rim); on the socket at or near the rim */
    assert.ok(g.bevelW > 0 && g.zEndTop >= g.c - 1e-9 && g.zEndTop < g.c + 12, end + " head: " + g.zEndTop + " vs " + g.c);
    assert.ok(g.zEndBot <= g.hs + 1e-9 && g.zEndBot > g.hs - 6, end + " socket: " + g.zEndBot + " vs " + g.hs);
    /* the ties anchor past the dome and the rim, the lines past the ties */
    for (const tt of S.ties) assert.ok(tt.head.z0 >= g.c - 1e-9 && tt.base.z1 <= g.hs + 1e-9 && S.lines.every(l => l.ear.z0 > tt.head.z1), end + " tie");
  }
  const g1 = J.design(base({end: 1.3, bevel: 8})).geo;
  assert.ok(Math.abs(g1.zEndTop - g1.c - 8) < 1e-9 && Math.abs(g1.hs - g1.zEndBot - 8) < 1e-9);
  const near = J.design(base({end: 0.85, bevel: 0}));
  assert.ok(near.problems.shape.some(m => /^Bevel: 0 mm/.test(m)), JSON.stringify(near.problems));
  /* no bevel when the end is the tube's size */
  assert.equal(J.design(base({end: 1})).geo.bevelW, 0);
  /* with a sleeve: below the rim's rounded edge on the socket; its clamps on the bevels, on flat seats */
  const sl = J.design(base(Object.assign({loads: LOADS, end: 1.3}, SLEEVE)));
  assert.ok(sl.geo.zEndBot <= sl.geo.hs - J.rimRound(sl.sleeve) + 1e-9 && sl.sleeve.zLow < sl.geo.zEndBot);
  for (const tt of sl.ties) assert.ok(tt.base.holes.length === 2 && tt.base.rTop > tt.base.r, "seat: " + JSON.stringify(tt.base.holes.map(h => h.d)));
});

test("parts with a set bevel, a sleeve, or screws: each one closed solid", async () => {
  const w = await kernel(), screws = [45, 135, 225, 315].map(a => ({angle: a, anchor: "screw", span: 0}));
  for (const o of [{end: 1.3, bevel: 10}, {end: 0.85, bevel: 6}, {end: 0.85, ties: screws}, Object.assign({loads: LOADS, end: 1.3}, SLEEVE)]) {
    const P = JS.build(w, J.design(base(o)));
    for (const k of Object.keys(P).filter(k => P[k] && P[k].positions)) {
      const c = ST.check(KN.cornersOf(P[k]));
      assert.ok(c.closed && c.shells === 1 && c.volume > 0, JSON.stringify(o).slice(0, 30) + " " + k + ": " + JSON.stringify(c));
    }
  }
});

test("cords and lines lie on the parts, not through them, as the joint turns", async () => {
  const w = await kernel(), {Manifold} = w, S = J.design(base({end: 1.3, cordDia: 3})), P = JS.build(w, S);
  const man = m => new Manifold(new w.Mesh({numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.triangles)}));
  const head = man(P.head), socket = man(P.socket);
  const rod = (A, B, d) => {
    const v = [0, 1, 2].map(k => B[k] - A[k]), L = Math.hypot(...v), ez = v.map(x => x / L), ref = Math.abs(ez[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let ex = [ref[1] * ez[2] - ref[2] * ez[1], ref[2] * ez[0] - ref[0] * ez[2], ref[0] * ez[1] - ref[1] * ez[0]];
    const nl = Math.hypot(...ex); ex = ex.map(x => x / nl);
    const ey = [ez[1] * ex[2] - ez[2] * ex[1], ez[2] * ex[0] - ez[0] * ex[2], ez[0] * ex[1] - ez[1] * ex[0]];
    return Manifold.cylinder(L, d / 2, d / 2, 12).transform([...ex, 0, ...ey, 0, ...ez, 0, ...A, 1]);
  };
  /* (less a mm at an anchored end, where it goes into its hole) */
  const trim = (P, Q, x) => { const v = [0, 1, 2].map(k => Q[k] - P[k]), L = Math.hypot(...v); return P.map((p0, k) => p0 + v[k] * Math.min(x, L / 2) / L); };
  const along = (path, d, both) => {
    const q = path.slice();
    q[0] = trim(q[0], q[1], 1);
    if (both) q[q.length - 1] = trim(q[q.length - 1], q[q.length - 2], 1);
    return Manifold.union(q.slice(1).map((B, k) => rod(q[k], B, d)));
  };
  const tf = T => [T.R[0][0], T.R[1][0], T.R[2][0], 0, T.R[0][1], T.R[1][1], T.R[2][1], 0, T.R[0][2], T.R[1][2], T.R[2][2], 0, ...T.t, 1];
  for (const [fl, sd] of [[0, 0], [50, 0], [-50, 0], [0, 25], [35, 18]]) {
    const T = J.viewPose(S, fl, sd), h = head.transform(tf(T)), into = m => Manifold.intersection(m, h).volume() + Manifold.intersection(m, socket).volume();
    /* (a straight stretch between the rings that stand for a curved side sags into it a little:
     * under a third of a mm of cord, a quarter of a mm of line) */
    for (const tt of S.ties) assert.ok(into(along(S.tieRoute(T, tt), S.p.cordDia, true)) < Math.PI / 4 * S.p.cordDia ** 2 / 3, "cord at " + tt.th + ", pose " + fl + "/" + sd);
    for (const l of S.lines) { const v = into(along(S.lineRoute(T, l), S.p.lineDia, false)); assert.ok(v < Math.PI / 4 * S.p.lineDia ** 2 / 4 + 1e-6, "line at " + l.th + ", pose " + fl + "/" + sd + ": " + v); }
  }
});

test("parts with a sleeve: head, socket and sleeve closed; the sleeve has a hole per clamp screw", async () => {
  const w = await kernel(), S = J.design(base(Object.assign({loads: LOADS}, SLEEVE))), P = JS.build(w, S);
  for (const k of ["head", "socket", "sleeve"]) {
    const c = ST.check(KN.cornersOf(P[k]));
    assert.ok(c.closed && c.shells === 1 && c.volume > 0, k + ": " + JSON.stringify(c));
  }
  /* the band is one handle; each of 4 clamps, at both ends, adds a hole */
  assert.equal(P.genus.sleeve, 1 + 2 * S.ties.length);
  /* the sleeve never cuts into the head or the socket: at rest, half way and at the range's
   * edge every way, and twisted by your load */
  const {Manifold} = w, man = m => new Manifold(new w.Mesh({numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.triangles)}));
  const head = man(P.head), socket = man(P.socket);
  const tf = T => [T.R[0][0], T.R[1][0], T.R[2][0], 0, T.R[0][1], T.R[1][1], T.R[2][1], 0, T.R[0][2], T.R[1][2], T.R[2][2], 0, T.t[0], T.t[1], T.t[2], 1];
  const poses = [J.viewPose(S, 0, 0)];
  for (let i = 0; i < 8; i++) for (const f of [0.5, 1]) { const al = i * Math.PI / 4, e = f * J.rangeAt(S.p, al) / J.DEG; poses.push(J.viewPose(S, e * Math.cos(al), e * Math.sin(al))); }
  poses.push({R: J.rot([0, 0, 1], S.twist.turn), t: [0, 0, 0]});
  for (const T of poses) {
    const sl = man(J.sleeveMesh(S, T, 96));
    assert.ok(sl.volume() > 0, "a valid sleeve");
    const vh = Manifold.intersection([sl, head.transform(tf(T))]).volume(), vs = Manifold.intersection([sl, socket]).volume();
    assert.ok(Math.abs(vh) < 1e-6 && Math.abs(vs) < 1e-6, "overlap: head " + vh + ", socket " + vs);
  }
});

test("a sleeve's tie-in: a strap of the sleeve through a flat U, as strong as its share; parts and sleeve closed and apart", async () => {
  const straps = [45, 135, 225, 315].map(a => ({angle: a, anchor: "strap", span: 0}));
  const w = await kernel(), S = J.design(base(Object.assign({loads: LOADS, ties: straps}, SLEEVE))), P = JS.build(w, S);
  /* (the lines here are set at 100 N, which a longer reach can leave short: not this test's) */
  assert.deepEqual([S.problems.shape, S.problems.ties], [[], []]);
  const cl = S.ties[0], share = S.ties.length ? S.fibers.reduce((s0, f) => s0 + f.breakN, 0) / S.ties.length : 0;
  for (const an of [cl.head, cl.base]) {
    assert.ok(an.band && !an.screw && an.arcRadius > 0, "a strap, no screw");
    /* two legs of the band carry the clamp's share at the sleeve's own break */
    assert.ok(2 * an.band.w * an.band.t * S.tie.uts * 1e-6 >= share - 1e-6, an.band.w + " x " + an.band.t + " for " + share + " N");
    assert.ok(an.holdSf >= S.p.target - 1e-9, "the U holds: " + an.holdSf);
  }
  for (const k of ["head", "socket", "sleeve"]) {
    const c = ST.check(KN.cornersOf(P[k]));
    assert.ok(c.closed && c.shells === 1 && c.volume > 0, k + ": " + JSON.stringify(c));
  }
  /* each strap is a loop: the band one handle, each strap one more; each slot a handle in its part */
  assert.equal(P.genus.sleeve, 1 + 2 * S.ties.length);
  const {Manifold} = w, man = m => new Manifold(new w.Mesh({numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.triangles)}));
  const sl = man(P.sleeve);
  for (const part of [man(P.head), man(P.socket)]) assert.ok(Math.abs(Manifold.intersection([sl, part]).volume()) < 1e-6, "the strap clears its slot");
});

test("the kernel the page imports is the version the tests run", () => {
  const pkg = require("../package.json");
  assert.equal(pkg.devDependencies["manifold-3d"], KN.VERSION);
  assert.ok(KN.SOURCE.includes("manifold-3d@" + KN.VERSION + "/"));
});

const UNfmt = v => require("../lib/units.js").format(v, "length", "mm", 3);
const page = async (saved, before) => {
  const cad = await loadCad();
  return load(path.join(__dirname, "..", "index.html"), saved, ctx => { ctx.gbox.cadModule = cad; if (before) before(ctx); }, {libraries: true, markup: "jointMarkup", page: "jointPage"});
};
test("page: mounts from the landing page, sizes the default joint, and its STL parts are closed", async () => {
  const {ctx, els} = await page();
  const S = ctx.jointPage.strength();
  assert.ok(S && S.ok, "default joint passes");
  assert.ok(els.shapeerr.hidden && els.lnerr.hidden && els.tieerr.hidden);
  assert.match(els.checks.innerHTML, /Lines turn it everywhere/);
  assert.match(els.strength.innerHTML, /Head on socket/);
  assert.match(els.ln0out.textContent, /^at [0-9.]+ mm \(auto\), arm [0-9.]+ mm: .*N.?m, .* rpm at centre$/);
  await ctx.jointPage.built();
  const r = await ctx.jointPage.exportStl();
  assert.ok(r, els.stlerr.textContent);
  assert.deepEqual(r.list.map(p => p.file), ["head", "socket"]);
  for (const p of r.list) assert.ok(p.check.closed && p.check.volume > 0, p.file);
  assert.ok(r.files["assembly.html"] && r.files["design/design.json"]);
  /* a STEP per part beside its STL, at rest */
  for (const p of r.list) assert.match(Buffer.from(r.files[p.folder + "/" + p.file + ".step"]).toString("utf8", 0, 200), /^ISO-10303-21;/, p.file);
});

test("page: a sleeve swaps in silicone, sizes, and adds a sleeve STL", async () => {
  const {ctx, els} = await page();
  els.hold.value = "sleeve"; els.hold.fire("change");
  assert.match(els.tmat.value, /Silicone 30A/);
  const S = ctx.jointPage.strength();
  assert.ok(S && S.ok && S.sleeve, els.tieerr.textContent + els.lnerr.textContent);
  assert.match(els.checks.innerHTML, /Twist out of socket/);
  /* stretch unlocked: auto, the least that keeps it taut, shown in its box */
  assert.ok(S.sleeve.auto && S.sleeve.stretch > 0.5, String(S.sleeve.stretch));
  assert.match(els.sst.value, /%/);
  assert.match(els.checks.innerHTML, /Most bulge/);
  await ctx.jointPage.built();
  const r = await ctx.jointPage.exportStl();
  assert.ok(r, els.stlerr.textContent);
  assert.deepEqual(r.list.map(p => p.file), ["head", "socket", "sleeve"]);
  assert.ok(r.list.every(p => p.check.closed));
});

test("page: lists add and remove rows; a bad row shows in its red bar", async () => {
  const {ctx, els} = await page();
  els.lnadd.fire("click");
  assert.equal(ctx.jointPage.lists().lines.length, 5);
  assert.equal(ctx.jointPage.lists().lines[4].angle, "45 deg", "new line in the first widest gap");
  els.ln4del.fire("click");
  assert.equal(ctx.jointPage.lists().lines.length, 4);
  els.tieadd.fire("click");
  assert.equal(ctx.jointPage.lists().ties.length, 5);
  const lines = ctx.jointPage.lists().lines;
  lines[1].pull = "lots"; lines[1].locks.pull = true;
  await ctx.jointPage.setLists(lines);
  assert.ok(!els.lnerr.hidden && /Line 2: pull/.test(els.lnerr.textContent), els.lnerr.textContent);
});

test("page: an old save keeps only what you changed; unlocked boxes and row fields are auto and not kept", async () => {
  /* a save from before every box had a lock: lines at the old default 100 N and 50 mm/s, and a material picked */
  const old = {wd: "36 mm", dp: "26 mm", mat: "Aluminum 7075-T6 (milled)", srl: "3 mm", locks: {ld: false},
    lines: [0, 90, 180, 270].map(a => ({angle: a + " deg", distance: "", pull: "100 N", speed: "50 mm/s", anchor: "tie"})), ties: [45, 135, 225, 315].map(a => ({angle: a + " deg", anchor: "tie", span: ""}))};
  const {ctx, els} = await page(JSON.stringify(old));
  const S = ctx.jointPage.strength(), L = ctx.jointPage.lists().lines;
  assert.equal(S.p.mat, "Aluminum 7075-T6 (milled)", "a changed pick is kept, locked");
  assert.ok(L.every(l => !l.locks.pull && !l.locks.speed), "the old default pulls and speeds are auto");
  assert.ok(S.lines.every(l => l.pullAuto && l.speedAuto && l.pull > 100), "lines sized: " + S.lines.map(l => l.pull));
  /* the auto values show in their boxes */
  assert.match(els.ln0f.value, /N$/);
  assert.match(els.ln0v.value, /mm\/s$/);
  /* only locked boxes are saved */
  const kept = JSON.parse(ctx.saved);
  assert.equal(kept.version, 2);
  assert.ok("mat" in kept && !("wd" in kept) && !("ld" in kept), Object.keys(kept).join(","));
});

test("a line too thick for the tube: said, and the parts stay their size", () => {
  const S = J.design(base({lineDia: 10, hold: "sleeve", tieMat: "Silicone 30A (cast, Elastosil LR 3003/30)", sleeve: {t: 1.5, rLow: null, rUp: null, span: 0}}));
  assert.ok(S.problems.shape.some(m => /^Line \d's tie-in needs .* mm of wall/.test(m)), JSON.stringify(S.problems.shape));
  assert.ok(S.geo.t <= Math.min(S.geo.a, S.geo.b) + 1e-9 && S.geo.zTop - S.geo.zBot < 300, "wall " + S.geo.t + ", length " + (S.geo.zTop - S.geo.zBot));
  /* auto radii: the lower one fits the rim's edge */
  assert.ok(S.sleeve.rLowAuto && S.sleeve.rLow <= 3);
});

test("Fix: missing lines and ties are the ones that serve the ways left over", () => {
  assert.deepEqual(J.missingAngles("line", [0, 90, 180]), [270]);
  assert.deepEqual(J.missingAngles("line", []).sort((x, y) => x - y), [0, 90, 180, 270], "none: the default");
  assert.deepEqual(J.missingAngles("line", [0, 90, 180, 270]), []);
  /* bunched on one side: the other three sides */
  assert.deepEqual(J.missingAngles("line", [10, 20, 30]).sort((x, y) => x - y), [90, 180, 270]);
  assert.deepEqual(J.missingAngles("tie", [45, 135, 225]), [315]);
  assert.deepEqual(J.missingAngles("tie", []).sort((x, y) => x - y), [45, 135, 225, 315]);
  assert.deepEqual(J.missingAngles("tie", [45, 135, 225, 315]), []);
});

test("screws: each anchor its own, the smallest that holds its load; one size when you set it", () => {
  const lines = [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: a ? 30 : 400, speed: 50, anchor: "screw"}));
  const S = J.design(base({lines, ties: [45, 135, 225, 315].map(a => ({angle: a, anchor: "screw", span: 0}))}));
  const big = S.lines[0].ear.screw, small = S.lines[1].ear.screw;
  assert.ok(big.d > small.d, big.name + " for 400 N, " + small.name + " for 30 N");
  assert.equal(S.screw.name, S.screws.map(n => n).sort((x, y) => parseFloat(y.slice(1)) - parseFloat(x.slice(1)))[0]);
  const T = J.design(base({lines, screw: small.name}));
  assert.ok(T.lines.every(l => l.ear.screw.name === small.name));
  /* a row's own size wins, for its anchor only */
  const own = lines.map((l, i) => (i === 2 ? Object.assign({}, l, {screw: "M6"}) : l));
  const U = J.design(base({lines: own}));
  assert.deepEqual(U.lines.map(l => l.ear.screw.name), [big.name, small.name, "M6", small.name]);
});

test("page: a saved torque and speeds carry to each way; unlocked screws show the size used", async () => {
  const saved = {version: 2, locks: {ltq: true, sps: true}, ltq: "5 Nm", sps: "90 deg/s",
    lines: [0, 90, 180, 270].map(a => ({angle: a + " deg", distance: "", pull: "", speed: "", anchor: "screw", locks: {anchor: a === 0}}))};
  const {ctx, els} = await page(JSON.stringify(saved));
  const S = ctx.jointPage.strength();
  assert.deepEqual(Object.values(S.p.loads.torques), [5, 5, 5, 5]);
  assert.equal(els.vsu.value, "90 deg/s"); assert.equal(els.vsd.value, "90 deg/s"); assert.equal(els.vfu.value, "300 deg/s");
  /* a screw with its size unlocked: the size the design picked shows in its own row's Size box */
  assert.equal(ctx.jointPage.lists().lines[0].anchor, "screw");
  assert.equal(els.ln0z.value, S.lines[0].ear.screw.name);
  assert.ok(S.lines.slice(1).every(l => l.anchor === "tie" && !l.ear.screw), JSON.stringify(S.lines.map(l => [l.anchor, l.ear.screw && l.ear.screw.name])));
  const options = (ul, id) => (new RegExp('id="' + id + '"[^>]*>(.*?)</select>').exec(ul.innerHTML) || [])[1] || "";
  assert.ok(/Tie-in.*Screw/.test(options(els.lines, "ln0k")) && !/M3/.test(options(els.lines, "ln0k")), "anchor: tie-in or screw");
  assert.ok(!/auto/.test(options(els.lines, "ln0z")) && /M3/.test(options(els.lines, "ln0z")), "size: the screws");
  /* a tie-in's Size is its loop across, auto */
  assert.equal(els.ln1z.value, UNfmt(2 * S.lines[1].ear.arcRadius));
});

test("page: a sleeve's clamp rows show their screw and no anchor or span boxes; the old Screws box goes to its rows", async () => {
  const saved = {version: 2, locks: {hold: true, scr: true}, hold: "sleeve", scr: "M3",
    ties: [45, 135, 225, 315].map(a => ({angle: a + " deg", anchor: a === 45 ? "screw" : "tie", span: "", locks: {anchor: a === 45}}))};
  const {ctx, els} = await page(JSON.stringify(saved));
  const S = ctx.jointPage.strength();
  assert.ok(S.sleeve);
  assert.equal(S.ties[0].head.screw.name, "M3", "the old Screws box's size, on the row that had a screw");
  const options = (ul, id) => (new RegExp('id="' + id + '"[^>]*>(.*?)</select>').exec(ul.innerHTML) || [])[1] || "";
  assert.ok(/M3/.test(options(els.ties, "ti1z")), "clamps: a screw size");
  assert.equal(els.ti1z.value, S.ties[1].head.screw.name);
  assert.ok(!els.scr, "no Screws box");
  assert.match(els.ti1out.textContent, /M[0-9.]+$/);
});

test("page: a sleeve's clamp row can be a tie-in, a strap printed in place", async () => {
  const saved = {version: 2, locks: {hold: true}, hold: "sleeve",
    ties: [45, 135, 225, 315].map(a => ({angle: a + " deg", anchor: a === 45 ? "tie" : "tie", span: "", locks: {anchor: a === 45}}))};
  const {ctx, els} = await page(JSON.stringify(saved));
  const S = ctx.jointPage.strength();
  const options = (ul, id) => (new RegExp('id="' + id + '"[^>]*>(.*?)</select>').exec(ul.innerHTML) || [])[1] || "";
  assert.ok(/Tie-in.*Screw/.test(options(els.ties, "ti1k")), "sleeve rows: tie-in or screw");
  assert.ok(S.ties[0].head.band && !S.ties[0].head.screw, "the tie-in row: a strap");
  assert.ok(S.ties[1].head.screw, "unlocked: a screw");
  assert.equal(els.ti0z.value, UNfmt(2 * S.ties[0].head.arcRadius), "its Size: the loop across");
  assert.match(els.ti0out.textContent, /strap [0-9.]+ x [0-9.]+ mm$/);
});

test("page: a tie-in's loop, set and locked, sizes its U; too small for its holes is said", async () => {
  const lines = [0, 90, 180, 270].map(a => ({angle: a + " deg", distance: "", pull: "", speed: "", anchor: "tie", loop: a === 90 ? "9 mm" : "", screw: "", locks: {loop: a === 90}}));
  /* (and a row saved with a size in its anchor box: a screw of that size, locked) */
  const saved = lines.map((l, i) => (i === 2 ? Object.assign({}, l, {anchor: "M3", locks: {anchor: true}}) : l));
  const {ctx} = await page(JSON.stringify({version: 2, locks: {}, lines: saved}));
  const S = ctx.jointPage.strength();
  assert.equal(S.lines[2].ear.screw.name, "M3");
  assert.ok(ctx.jointPage.lists().lines[2].locks.screw);
  assert.equal(S.lines[1].ear.arcRadius, 4.5);
  assert.notEqual(S.lines[0].ear.arcRadius, 4.5, "the others stay auto");
  lines[1].loop = "0.5 mm";
  const T = ctx.jointPage.setLists(lines, null) && ctx.jointPage.strength();
  assert.ok(T.problems.lines.some(t => /^Line 2's loop: at least/.test(t)), JSON.stringify(T.problems.lines));
});

test("page: Fix adds the missing line, or the default four with none, and the missing tie", async () => {
  const {ctx, els} = await page();
  const P = ctx.jointPage, L = () => P.lists().lines.map(l => parseFloat(l.angle0 || l.angle)).sort((x, y) => x - y);
  P.setLists(P.lists().lines.slice(0, 3), P.lists().ties.slice(0, 3));
  assert.ok(P.strength().problems.lines.some(t => /can't turn it/.test(t)), JSON.stringify(P.strength().problems));
  assert.equal(els.lnfix.hidden, false);
  P.fixLines();
  assert.deepEqual(L(), [0, 90, 180, 270]);
  assert.ok(!P.strength().problems.lines.some(t => /can't turn it/.test(t)), JSON.stringify(P.strength().problems.lines));
  const back = () => P.strength().problems.ties.some(t => /pull it back/.test(t));
  assert.ok(back() && !els.tiefix.hidden, "three ties: not back from the open side");
  P.fixTies();
  assert.ok(!back(), JSON.stringify(P.strength().problems.ties));
  assert.deepEqual(P.lists().ties.map(t => parseFloat(t.angle0 || t.angle)).sort((x, y) => x - y), [45, 135, 225, 315]);
  P.setLists([], null);
  assert.equal(els.lnfix.hidden, false, "no lines: Fix shows");
  P.fixLines();
  assert.deepEqual(L(), [0, 90, 180, 270]);
});

test("page: a cap sets dry PTFE's friction, oiled 0.04, and adds a cap STL", async () => {
  const {ctx, els} = await page();
  els.oil.checked = false; els.cap.value = J.PTFE; els.cap.fire("change");
  assert.equal(els.mu.value, "0.1");
  els.oil.checked = true; els.oil.fire("change");
  assert.equal(els.mu.value, "0.04");
  await ctx.jointPage.built();
  const r = await ctx.jointPage.exportStl();
  assert.deepEqual(r.list.map(p => p.file), ["head", "socket", "cap"]);
  assert.equal(r.list[2].folder, "machined");
  assert.ok(r.list.every(p => p.check.closed));
});
