/* node --test tests/ : the oval wrist joint (joint/): pivots and lift, the rim and the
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
const DEG = Math.PI / 180;
let wasm = null;
const kernel = async () => {
  if (!wasm) { const M = (await import("manifold-3d")).default; wasm = await M(); wasm.setup(); }
  return wasm;
};
const base = over => Object.assign({width: 36, depth: 26, dome: 0, wall: 0, rim: 0, gap: 0.2, cap: null, mat: "PETG (Ultimaker)", make: {method: "print", tool: 0.4}, target: 1.5,
  flexRange: 60, sideRange: 25, mu: 0.04, lines: [0, 90, 180, 270].map(a => ({angle: a, distance: 0, pull: 100, speed: 50, anchor: "tie"})),
  lineDia: 0.5, lineBreak: 0, ties: [45, 135, 225, 315].map(a => ({angle: a, anchor: "tie", span: 0})), tieMat: "Pebax 2533 (77A)", tieE: 0, tieUts: 0,
  cordDia: 2, stretch: 0.1, screw: null, cover: false}, over || {});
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
  assert.ok(Math.abs(S.motion.flexUp.torque - 100 * 13 * 1e-3) < 1e-9 && Math.abs(S.motion.sideUp.torque - 100 * 18 * 1e-3) < 1e-9);
  /* speed = line speed / arm */
  assert.ok(Math.abs(S.motion.flexUp.rpm - 50 / 13 * 60 / (2 * Math.PI)) < 1e-9);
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

test("the kernel the page imports is the version the tests run", () => {
  const pkg = require("../package.json");
  assert.equal(pkg.devDependencies["manifold-3d"], KN.VERSION);
  assert.ok(KN.SOURCE.includes("manifold-3d@" + KN.VERSION + "/"));
});

const page = async (saved, before) => {
  const w = await kernel();
  return load(path.join(__dirname, "..", "index.html"), saved, ctx => { ctx.gbox.kernelModule = w; if (before) before(ctx); }, {libraries: true, markup: "jointMarkup", page: "jointPage"});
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
  const r = ctx.jointPage.exportStl();
  assert.ok(r, els.stlerr.textContent);
  assert.deepEqual(r.list.map(p => p.file), ["head", "socket"]);
  for (const p of r.list) assert.ok(p.check.closed && p.check.volume > 0, p.file);
  assert.ok(r.files["assembly.html"] && r.files["design/design.json"]);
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
  lines[1].pull = "lots";
  await ctx.jointPage.setLists(lines);
  assert.ok(!els.lnerr.hidden && /Line 2: pull/.test(els.lnerr.textContent), els.lnerr.textContent);
});

test("page: a cap sets dry PTFE's friction, oiled 0.04, and adds a cap STL", async () => {
  const {ctx, els} = await page();
  els.oil.checked = false; els.cap.value = J.PTFE; els.cap.fire("change");
  assert.equal(els.mu.value, "0.1");
  els.oil.checked = true; els.oil.fire("change");
  assert.equal(els.mu.value, "0.04");
  await ctx.jointPage.built();
  const r = ctx.jointPage.exportStl();
  assert.deepEqual(r.list.map(p => p.file), ["head", "socket", "cap"]);
  assert.equal(r.list[2].folder, "machined");
  assert.ok(r.list.every(p => p.check.closed));
});
