/* node --test tests/*.test.js : small gearboxes (a 130 motor in a 25 mm body): auto
 * teeth limits from the max diameter and tool, tool-aware shifts, screws down to M1 */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SR = require("../split_ring/split_ring_calc.js");
const SH = require("../split_ring/split_ring_housing.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");
const FW = {inp: "s1", fix: "r1", out: "r2"};
/* the housing test's layout */
const G0 = {S1: 12, P1: 8, S2: 22, P2: 14, N: 4, m1: 2, m2: 2 * 20 / 36, pinCircleRadius: 20, h: 8, t: 3, pin: 3};
const torque = T => ({r1: -T, r2: T});   /* N*m on ring 1 and ring 2 */

test("teeth range: fewest teeth from the tool shape, most from the max diameter", () => {
  const print = SR.teethRange({method: "print", tool: 0.4}), cnc = SR.teethRange({method: "cnc", tool: 1});
  assert.deepStrictEqual([print.lo, print.hi, cnc.lo, cnc.hi], [12, 40, 9, 40], "no diameter: 40 at most");
  const fit = SR.teethRange({method: "print", tool: 0.25, maxDiameter: 25, build: 2});
  assert.strictEqual(fit.rootDiameter, 21);
  assert.strictEqual(fit.ringMax, Math.floor(21 / fit.mMin - 2.5));
  assert.strictEqual(fit.hi, fit.ringMax - 2 * fit.lo);
  assert.strictEqual(fit.problem, null);
  const tight = SR.teethRange({method: "print", tool: 0.4, maxDiameter: 25, build: 2});
  assert.match(tight.problem, /^Max diameter 25 mm is under the 26\.86 mm the smallest gears need: 12 teeth at the 0\.594 mm module a 0\.4 mm nozzle/);
});

test("smallest module: bigger tool, bigger module; a sharp-tip shift fits no tool", () => {
  const p = {S1: 16, P1: 21, S2: 16, P2: 19, shift: {s1: 0, p1: 0, p2: 0}};
  const small = SR.smallestModule(p, "print", 0.25), big = SR.smallestModule(p, "print", 0.4);
  assert.ok(small > 0 && Math.abs(big / small - 1.6) < 1e-9, small + " and " + big + " mm");
  assert.strictEqual(SR.smallestModule(p, "print", 0), 0, "no tool, no limit");
  assert.strictEqual(SR.smallestModule(Object.assign({}, p, {shift: {s1: 0.7, p1: 0.7, p2: 0.7}}), "print", 0.25), 0, "no nozzle fits");
  const least = SR.toolModuleOf(16, 21, 16, 19, "print", 0.25, false, 2);
  assert.ok(least > 0 && least < 1, "the least valid shifts: " + least + " mm");
});

test("best shift with a tool need: the most efficient shift a tool can make", () => {
  const p = {S1: 16, P1: 21, S2: 16, P2: 19};
  const need = x => SR.smallestModule(Object.assign({shift: x}, p), "print", 0.25) / 0.3 || Infinity;   /* module 0.3 mm */
  const free = SR.bestShifts(16, 21, 16, 19, FW, 0.1, false, 2), made = SR.bestShifts(16, 21, 16, 19, FW, 0.1, false, 2, need);
  assert.ok(need(free.x) > 1, "the best-efficiency shift is too sharp for a 0.25 mm nozzle");
  assert.ok(made.need <= 1 && !made.toolShort, "a shift that fits: " + JSON.stringify(made.x));
  assert.ok(made.fw <= free.fw);
  const none = SR.bestShifts(16, 21, 16, 19, FW, 0.1, false, 2, () => 5);
  assert.ok(none.toolShort && none.need === 5, "none fits: the closest, marked short");
  assert.deepStrictEqual(SR.bestShifts(16, 21, 16, 19, FW, 0.1, false, 2), free, "no need: unchanged");
});

test("carrier plate rim follows the pin, and pins start at 1 mm", () => {
  assert.deepStrictEqual(SR.PIN_SIZES.slice(0, 3), [1, 1.2, 1.5]);
  assert.deepStrictEqual([SR.plateRimOf(1), SR.plateRimOf(1.5), SR.plateRimOf(3), SR.plateRimOf(0)], [1, 1.5, 2, 2]);
});

test("screws: M1 for a tiny torque, bigger with torque, M12 at the top", () => {
  assert.deepStrictEqual([SH.SCREWS[0].name, SH.SCREWS[SH.SCREWS.length - 1].name], ["M1", "M12"]);
  const pick = T => { const d = SH.design(G0, torque(T), 1.5); return d.screws.ear.s.d + d.screws.out.s.d; };
  assert.strictEqual(SH.design(G0, torque(1), 1.5).screws.ear.s.name, "M1");
  assert.ok(pick(1) < pick(20) && pick(20) < pick(50), "size grows with torque");
  for (const T of [1, 20, 50]) {
    const d = SH.design(G0, torque(T), 1.5);
    assert.ok(d.screws.ear.sf >= 1.5 && d.screws.out.sf >= 1.5 && !d.problems.length, T + " N*m");
  }
});

test("screws: a locked size stays, and one too small says so with its selector", () => {
  const free = SH.design(G0, torque(20), 1.5);
  const same = SH.design(Object.assign({}, G0, {screws: {ear: free.screws.ear.s.name}}), torque(20), 1.5);
  assert.ok(same.screws.ear.locked && !same.screws.out.locked && same.screws.ear.sf === free.screws.ear.sf);
  const weak = SH.design(Object.assign({}, G0, {screws: {ear: "M1", out: "M1"}}), torque(20), 1.5);
  assert.strictEqual(weak.screws.ear.s.name, "M1");
  assert.match(weak.holeProblems.join(" "), /^Ring 1 ear screws: M1 holds SF 0\.68, under the target 1\.5: pick a bigger screw or unlock it\. Output screws: M1 holds SF 0\.55/);
});

test("screw edge: 2/3 of the screw size unless set, never under the smallest wall", () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + " vs " + b);
  close(SH.screwEdgeOf(SH.screwNamed("M3"), {smallestWall: 0.4}), 2);
  close(SH.screwEdgeOf(SH.screwNamed("M1"), {smallestWall: 0.4}), 2 / 3);
  close(SH.screwEdgeOf(SH.screwNamed("M1"), {smallestWall: 1}), 1);
  close(SH.screwEdgeOf(SH.screwNamed("M3"), {screwEdge: 1.5}), 1.5);
});

/* a 130 motor (FA-130RA, 3 V: 9710 rpm and 0.74 mN*m at best efficiency) to 60 rpm,
 * direct or after a 1:4 stage, in a 25 mm body with a 2 mm D shaft and a 0.25 mm nozzle */
function motor130(target, tin, rpm) {
  const {ctx, els} = load(PAGE);
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  els.tgt.value = String(target); els.sn.value = "2"; els.cnt.value = "40"; els.wt.value = "50";
  set("make", "print");
  set("dmax", "25"); set("tool", "0.25");
  set("shp", "d"); set("shs", "2");
  for (const i of ["hs1", "hs2", "hr2", "hcar"]) els[i].checked = false;
  els.hr1.checked = true;
  const best = ctx.splitRing.search(), i = best.findIndex(b => b.d.inp === "s1" && b.d.fix === "r1" && b.d.out === "r2");
  assert.ok(i >= 0, "a result: " + els.msg.textContent + " " + els.searcherr.textContent);
  ctx.splitRing.loadResult(i);
  set("tin", tin); set("rpm", rpm);
  return {ctx, els, S: ctx.splitRing.strength(), d: ctx.splitRing.designData()};
}
for (const [target, tin, rpm] of [[161.8, "0.00074 Nm", "9710 rpm"], [40.5, "0.00296 Nm", "2428 rpm"]]) {
  test("page: a 130 motor to 60 rpm at " + target + ":1 fits 25 mm with no problems", () => {
    const {els, S, d} = motor130(target, tin, rpm);
    assert.ok(S, "sized: " + els.sizemsg.textContent);
    const shown = d.errors.filter(e => e);   /* bars the shim never touched read empty */
    assert.strictEqual(shown.length, 0, "red bars: " + shown.join(" | "));
    assert.strictEqual(els.searcherr.textContent, "");
    assert.ok(Math.abs(1 / (S.result.ratio * target) - 1) < 0.02, "ratio " + 1 / S.result.ratio + ":1");   /* ratio is out / in */
    assert.ok(2 * S.housing.layout.sleeveOuterRadius <= 25 + 1e-9, "body " + 2 * S.housing.layout.sleeveOuterRadius + " mm");
    assert.ok(S.result.worst.sf >= 1.5, "SF " + S.result.worst.sf);
  });
}

test("page: a 0.4 mm nozzle can't make gears for 25 mm, and says so in the search box", () => {
  const {ctx, els} = load(PAGE);
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  set("make", "print"); set("dmax", "25"); set("tool", "0.4");
  ctx.splitRing.search();
  assert.match(els.searcherr.textContent, /Max diameter 25 mm is under the [\d.]+ mm the smallest gears need/);
});
