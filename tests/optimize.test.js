/* node --test tests/ : the Max efficiency search over module and face width */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SR = require("../split_ring/split_ring_calc.js");
const M = require("../lib/materials.js");
const UN = require("../lib/units.js");
const {load} = require("./page_shim.js");

/* 4 planets, PETG, oiled, 1000 rpm: friction on the pins falls as the gears grow */
const base = o => Object.assign({S1: 23, P1: 39, S2: 25, P2: 37, N: 4, sun2: true, carrier: "pin", drive: {inp: "s1", fix: "r1", out: "r2"},
  m1: 1, b: 8, t: 3, Tout: 5, rpm: 1000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG"), target: 1.5}, o || {});
const passes = (r, target) => !r.eff.lockFw && r.checks.every(c => c.kind === "wall" || c.sf >= target);

test("optimize raises efficiency, keeps every check at the target, never ends below the start", () => {
  const p = base(), lock = {m1: false, b: true, t: false};
  const s = SR.size(p, lock, 1.5), o = SR.optimize(p, lock, 1.5);
  assert.ok(o.found && passes(o.result, 1.5) && !o.result.wallUnreachable);
  assert.ok(o.result.eff.forward >= s.result.eff.forward - 1e-9);
  assert.ok(o.result.eff.forward > s.result.eff.forward + 0.05, "gain " + s.result.eff.forward + " -> " + o.result.eff.forward);
  assert.equal(o.params.b, 8);  /* a locked face width stays */
  /* no point on a fine module grid inside the search range beats it by more than 0.2% */
  for (let i = 0; i <= 80; i++) {
    const m1 = s.params.m1 / 5 * Math.pow(25, i / 80), r = SR.analyse(Object.assign({}, s.params, {m1}));
    if (passes(r, 1.5)) assert.ok(r.eff.forward <= o.result.eff.forward + 0.002, m1 + " mm gives " + r.eff.forward);
  }
  /* the curve of best efficiency for each outer diameter only rises */
  const F = o.frontier;
  assert.ok(F.length > 3);
  for (let i = 1; i < F.length; i++) assert.ok(F[i].od >= F[i - 1].od && F[i].eff > F[i - 1].eff);
});

test("optimize with nothing free returns null; with nothing passing reports not found", () => {
  assert.equal(SR.optimize(base(), {m1: true, b: true, t: false}, 1.5), null);
  const o = SR.optimize(base({rpm: 30000, mu: 0.3, S1: 10, P1: 38, S2: 12, P2: 39, N: 3}), {m1: false, b: false, t: false}, 1.5);
  assert.ok(o && !o.found && o.frontier.length === 0);
});

test("page: Max efficiency changes only unlocked sizes, draws the curve, a tap picks a size", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  ctx.splitRing.refresh();
  const e0 = ctx.splitRing.strength().result.eff.forward;
  const F = ctx.splitRing.optimize(), S = ctx.splitRing.strength();
  assert.ok(F.pts.length > 2 && !els.optbox.hidden && /polyline/.test(els.effchart.innerHTML));
  assert.ok(S.result.eff.forward >= e0 && passes(S.result, S.params.target));
  assert.match(els.optmsg.textContent, /^[0-9.]+% → [0-9.]+%, OD [0-9.]+ → [0-9.]+ mm\./);
  /* the locks are as they were: module free, face width locked at 8 mm */
  assert.equal(els["lock-m1"].attrs["aria-pressed"], "false");
  assert.equal(els["lock-h"].attrs["aria-pressed"], "true");
  assert.equal(S.params.b, 8);
  /* the chosen module holds through a plain refresh */
  ctx.splitRing.refresh();
  assert.ok(Math.abs(ctx.splitRing.strength().params.m1 - S.params.m1) < 1e-9);
  ctx.splitRing.pickFront(0);
  const P = ctx.splitRing.strength();
  assert.ok(Math.abs(P.params.m1 - F.pts[0].m1) < 1e-9 && Math.abs(P.result.eff.forward - F.pts[0].eff) < 0.01);
  /* any other change hides the curve and sizes as before */
  els.rpm.value = "2000 rpm"; els.rpm.fire("input"); els.rpm.fire("change"); ctx.splitRing.refresh();
  assert.ok(els.optbox.hidden);
});

test("page: with module and face width both locked it changes nothing and says so", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  ctx.splitRing.refresh();
  els["lock-m1"].onclick();
  const m = ctx.splitRing.strength().params.m1;
  ctx.splitRing.optimize();
  assert.equal(els.optmsg.textContent, "Module and face width are both locked. Unlock one.");
  assert.equal(ctx.splitRing.strength().params.m1, m);
  assert.equal(els["lock-m1"].attrs["aria-pressed"], "true");
});

/* the design from the user's browser test: housed, 10,000 rpm, 0.01 Nm in, all sizes free.
 * Its smallest module was the old 0.8 mm default, saved, so it stays locked */
const USER = JSON.stringify({s1: "23", p1: "39", s2: "25", p2: "37", n: "4", xbest: false, xs1: "0.6", xp1: "0.7", xp2: "0.7",
  tin: "0.01 Nm", rpm: "10000 rpm", mmin: "0.8", mv: 2, locks: {tin: true, tout: false, m1: false, od: false, h: false, t: false}});

test("page: Max efficiency line starts from the design shown and ends at the one shown, housing wall included", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"), USER);
  ctx.splitRing.refresh();
  const s0 = ctx.splitRing.strength();
  assert.ok(s0.params.housingMinWall > 0, "housed: the wall is raised for the sleeve groove");
  const F = ctx.splitRing.optimize(), s1 = ctx.splitRing.strength();
  assert.ok(Math.abs(F.before.od - s0.result.outerDiameter) < 1e-9 && Math.abs(F.before.eff - s0.result.eff.forward) < 1e-12);
  assert.ok(Math.abs(F.best.od - s1.result.outerDiameter) < 1e-9 && Math.abs(F.best.eff - s1.result.eff.forward) < 1e-12);
  assert.ok(s1.result.eff.forward >= s0.result.eff.forward - 1e-9);
  /* the module sits on its 0.8 mm floor, so only a sliver is left to gain: 4 digits show it */
  assert.ok(Math.abs(s1.params.m1 - 0.8) < 1e-9);
  const pct = x => UN.fmt(100 * x, 4) + "%", od = x => UN.fmt(x, 4);
  assert.equal(els.optmsg.textContent, pct(s0.result.eff.forward) + " \u2192 " + pct(s1.result.eff.forward) + ", OD " + od(s0.result.outerDiameter) +
                                       " \u2192 " + od(s1.result.outerDiameter) + " mm. No smaller size passes, so the smallest is also the most efficient.");
  /* face width alone does not move the OD: one OD, so no curve to pick from */
  assert.equal(F.pts.length, 1);
  assert.equal(els.effchart.style.display, "none");
  /* a second press finds nothing more and says so */
  ctx.splitRing.optimize();
  assert.match(els.optmsg.textContent, /^Already the most efficient size that passes: [0-9.]+%, OD [0-9.]+ mm\.$/);
});

test("page: module typed at 0.9 mm, then unlocked: Max efficiency goes back to the 0.8 mm floor and says no smaller size passes", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"), USER);
  ctx.splitRing.refresh();
  els.m1.value = "0.9 mm"; els.m1.fire("change");
  assert.equal(els["lock-m1"].attrs["aria-pressed"], "true");
  ctx.splitRing.optimize();
  assert.ok(Math.abs(ctx.splitRing.strength().params.m1 - 0.9) < 1e-9, "a locked module stays");
  els["lock-m1"].onclick();
  const s0 = ctx.splitRing.strength();
  assert.ok(s0.params.m1 > 0.85, "auto sizing starts from the face width shown");
  ctx.splitRing.optimize();
  const s1 = ctx.splitRing.strength();
  assert.ok(Math.abs(s1.params.m1 - 0.8) < 1e-9 && s1.result.outerDiameter < s0.result.outerDiameter - 5);
  assert.match(els.optmsg.textContent, /OD [0-9.]+ \u2192 [0-9.]+ mm\. No smaller size passes/);
});

test("page: the curve's axes hold the start and the now dots", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  ctx.splitRing.refresh();
  ctx.splitRing.optimize();
  const svg = els.effchart.innerHTML;
  assert.match(svg, /polyline/);
  for (const m of svg.matchAll(/<circle[^>]* cx="([0-9.-]+)" cy="([0-9.-]+)"/g)) {
    const x = +m[1], y = +m[2];
    assert.ok(x >= 40 - 1e-6 && x <= 290 + 1e-6 && y >= 10 - 1e-6 && y <= 125 + 1e-6, "dot inside the plot: " + x + ", " + y);
  }
});

test("size finds a passing module even when the window is narrower than one grid step", () => {
  /* the user's design at 10000 rpm, face 6.662 mm: the teeth get the input torque less the drag,
   * pass from 0.83 mm of module, and pin heat fails past 1.0 mm */
  const {ctx} = load(path.join(__dirname, "..", "split_ring_viewer.html"), USER);
  ctx.splitRing.refresh();
  const p = Object.assign({}, ctx.splitRing.strength().params, {m1: 0.8, b: 6.662, t: 2});
  const s = SR.size(p, {m1: false, b: true, t: true}, 1.5);
  const worst = Math.min(...s.result.checks.filter(c => c.kind !== "wall").map(c => c.sf));
  assert.ok(!s.result.gearUnreachable && worst >= 1.5 - 1e-9, "module " + s.params.m1 + ", worst SF " + worst);
  assert.ok(s.params.m1 > 0.82 && s.params.m1 < 1.01);
});

test("optimize with the wall locked keeps the wall at the target too", () => {
  /* a 0.8 mm wall fails at module 1.93 mm and face 6 mm; the search must find a size it holds */
  const p = Object.assign(base({S1: 11, P1: 40, S2: 14, P2: 34, N: 3, bearing: "needle", m1: 2.26}), {t: 0.8});
  const o = SR.optimize(p, {m1: false, b: false, t: true}, 1.5);
  assert.ok(o.found);
  assert.equal(o.params.t, 0.8);
  for (const c of o.result.checks) assert.ok(c.sf >= 1.5 - 1e-9, c.name + " SF " + c.sf);
});
