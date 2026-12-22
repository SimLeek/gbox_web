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
  flexRange: 60, sideRange: 25, mu: 0.04, lines: [45, 135, 225, 315].map(a => ({angle: a, offset: 22, distance: 25, pull: 100, speed: 50, anchor: "tie"})),
  lineDia: 0.5, lineBreak: 0, ties: [0, 90, 180, 270].map(a => ({angle: a, anchor: "tie", span: 0})), tieMat: "Pebax 2533 (77A)", tieE: 0, tieUts: 0,
  cordDia: 2, stretch: 0.1, screw: null}, over || {});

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
  /* torque = pull x arm; at centre two lines at 45 deg work each way */
  assert.ok(Math.abs(S.lines[0].torque - 100 * 22e-3) < 1e-12);
  assert.ok(Math.abs(S.motion.flexUp.torque - 2 * 100 * 22e-3 * Math.SQRT1_2) < 1e-9);
  /* speed = line speed / arm */
  assert.ok(Math.abs(S.motion.flexUp.rpm - 50 / (22 * Math.SQRT1_2) * 60 / (2 * Math.PI)) < 1e-9);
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

test("tie-in: the post grows to hold the pull at the target (0.577 x yield x height x width)", () => {
  const S = J.design(base({lines: [45, 135, 225, 315].map(a => ({angle: a, offset: 22, distance: 25, pull: 400, speed: 50, anchor: "tie"}))}));
  const e = S.lines[0].ear, yieldPa = 46.2e6, l = 2 * e.dh;
  assert.ok(e.post > 2 * e.dh, "post grew: " + e.post);
  assert.ok(Math.abs(e.capacity - 0.577 * yieldPa * e.post * l * 1e-6) < 1e-6);
  assert.ok(e.capacity / 400 >= 1.5 - 1e-9);
});

test("problems: a line too close in, ears that overlap, and too little pull all show", () => {
  const near = J.design(base({lines: [{angle: 45, offset: 12, distance: 25, pull: 100, speed: 50, anchor: "tie"}]}));
  assert.ok(near.problems.lines.some(t => /runs in the socket wall; at least/.test(t)));
  const crowd = J.design(base({lines: [{angle: 0, offset: 25, distance: 25, pull: 100, speed: 50, anchor: "tie"}, {angle: 2, offset: 25, distance: 25, pull: 100, speed: 50, anchor: "tie"}]}));
  assert.ok(crowd.problems.shape.some(t => /overlap/.test(t)));
  const weak = J.design(base({lines: [45, 135, 225, 315].map(a => ({angle: a, offset: 22, distance: 25, pull: 0.5, speed: 50, anchor: "tie"}))}));
  assert.ok(weak.problems.lines.some(t => /Lines can't turn it/.test(t)));
});

test("weak lines: auto spans grow so the lines win", () => {
  const strong = J.design(base()), weaker = J.design(base({lines: [45, 135, 225, 315].map(a => ({angle: a, offset: 22, distance: 25, pull: 25, speed: 50, anchor: "tie"}))}));
  assert.ok(weaker.ties[1].L0 > strong.ties[1].L0, weaker.ties[1].L0 + " vs " + strong.ties[1].L0);
  assert.ok(weaker.worstDrive >= 1);
});

test("parts: head, socket and cap are each one closed solid, ties and screws both", async () => {
  const w = await kernel();
  for (const anchor of ["tie", "screw"]) {
    const S = J.design(base({cap: {name: J.PTFE, t: 1}, lines: [45, 135, 225, 315].map(a => ({angle: a, offset: 22, distance: 25, pull: 100, speed: 50, anchor})),
                             ties: [0, 90, 180, 270].map(a => ({angle: a, anchor, span: 0}))}));
    assert.deepEqual(S.problems, {shape: [], lines: [], ties: []}, anchor);
    const P = JS.build(w, S);
    for (const k of ["head", "socket", "cap"]) {
      const c = ST.check(KN.cornersOf(P[k]));
      assert.ok(c.closed && c.shells === 1 && c.volume > 0, anchor + " " + k + ": " + JSON.stringify(c));
    }
    /* tie-in: each U is one tunnel through the ear (a handle); guides go straight through */
    if (anchor === "tie") { assert.equal(P.genus.head, 8); assert.equal(P.genus.socket, 8); } else { assert.equal(P.genus.head, 0); assert.equal(P.genus.socket, 4); }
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
  assert.match(els.ln0out.textContent, /N.?m, .* rpm at centre/);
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
  assert.equal(ctx.jointPage.lists().lines[4].angle, "90 deg", "new line in the first widest gap");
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
