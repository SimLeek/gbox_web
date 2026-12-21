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

test("page: max diameter caps the auto size: too much torque for 25 mm sizes at 25 mm and shows what fails", () => {
  const {els, S} = motor130(161.8, "0.05 Nm", "9710 rpm");
  const body = 2 * S.housing.layout.sleeveOuterRadius;
  assert.ok(Math.abs(body - 25) < 1e-3, "body " + body + " mm");
  assert.strictEqual(els.odcap.hidden, false);
  assert.match(els.odcap.textContent, /25 mm max diameter/);
  assert.ok(S.result.worst.sf < 1.5, "a check fails at 25 mm: SF " + S.result.worst.sf);
  assert.strictEqual(els.searcherr.textContent, "");
});

test("page: the 130 motor steps work from older locks (smallest module 0.8 mm, a trilobe shaft)", () => {
  const {ctx, els} = load(PAGE);
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  set("make", "print+cnc"); set("mmin", "0.8"); set("swall", "0.8"); set("sedge", "2"); set("shp", "ptrilobe"); set("shs", "2"); set("tin", "0.01 Nm");
  /* the steps: unlock what fits big gears, lock the motor's shaft, search in 25 mm */
  for (const f of ["mmin", "swall", "sedge"]) { els[f].value = ""; els[f].fire("change"); }
  set("make", "print"); set("shp", "d"); set("shs", "2");
  els.tgt.value = "161.8"; els.sn.value = "2";
  for (const i of ["hs1", "hs2", "hr2", "hcar"]) els[i].checked = false;
  els.hr1.checked = true;
  set("dmax", "25"); set("tool", "0.4"); set("tin", "0.74 mN*m"); set("rpm", "9710");
  ctx.splitRing.search();
  ctx.splitRing.loadResult(0);
  const S = ctx.splitRing.strength(), shown = ctx.splitRing.designData().errors.filter(e => e);
  assert.strictEqual(shown.length, 0, "red bars: " + shown.join(" | "));
  assert.ok(2 * S.housing.layout.sleeveOuterRadius <= 25 + 1e-3);
  assert.ok(S.result.worst.sf >= 1.5, "SF " + S.result.worst.sf);
  assert.ok(Math.abs(1 / (S.result.ratio * 161.8) - 1) < 0.02);
});

test("sag: beam formulas, and the face load factor they give", () => {
  const mat = require("../lib/materials.js").resolve("PLA (Ultimaker)"), d = {inp: "s1", fix: "r1", out: "r2"};
  const at = b => SR.analyse({S1: 16, P1: 21, S2: 16, P2: 19, N: 2, sun2: true, carrier: "pin", drive: d, Tin: 0.00074, m1: 0.3, b, t: 1, gearMat: mat, rpm: 9710});
  const short = at(8), long = at(100);
  assert.ok(short.sag.sideways < 1e-7, "8 mm face: " + short.sag.sideways * 1e6 + " um");   /* well under a micrometre */
  assert.ok(long.sag.sideways > 1e3 * short.sag.sideways);
  const bendSf = r => Math.min(...r.checks.filter(c => c.kind === "bend").map(c => c.sf));
  assert.ok(bendSf(long) < bendSf(short), "a 100 mm face bends worse once it sags");
  assert.ok(long.checks.some(c => c.Ksag > 5));
  /* the factor: full contact up to a tilt of 2 x the teeth's give, then partial */
  const y = 1e-6, w = y * 2e10 * mat.E / 206e9;
  assert.ok(Math.abs(SR.sagFactor(y, w, mat).K - 1.5) < 1e-9);
  assert.ok(Math.abs(SR.sagFactor(8 * y, w, mat).K - 4) < 1e-9);
  /* upright: a strip from the hub, 2 rho g L^3 / (E b) across the face */
  const u = SR.sagOf({S1: 20, P1: 20, S2: 20, P2: 20, R1: 60, R2: 60, m1: 1, m2: 1, b: 10, t: 2, gap: 2, sh: SR.shiftSet(20, 20, 20, 20, null, true), gear: mat});
  assert.ok(Math.abs(u.upright - 2 * 2 * mat.rho * 9.81 * Math.pow(0.01, 3) / (mat.E * 0.01)) < 1e-15);
});

test("page: every box with a unit takes units: 28, 28mm, 28 mm and 1.1 in", () => {
  const {ctx, els} = load(PAGE);
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  set("make", "print");
  const his = ["28", "28mm", "28 mm", "1.1023622 in"].map(v => { set("dmax", v); return [els.hi.value, els.searcherr.textContent]; });
  for (const h of his) assert.deepStrictEqual(h, his[0]);
  assert.doesNotMatch(his[0][1], /must be above 0/);
  set("pin", "0.0625 in");
  assert.ok(Math.abs(ctx.splitRing.strength().result.carrier.d - 1.5875) < 1e-9);
  set("tool", "0.01 in"); set("tmin", "0.5 min"); set("life", "2 days"); set("mj", "30 g*cm^2"); set("ov", "32 mm^2/s"); set("ol", "25%");
  for (const id of ["tool", "tmin", "life", "mj", "ov", "ol"]) assert.ok(!els[id].classList.contains("badin"), id);
});

test("housing: carrier plates and ring 1's lip go with the module; the plates' pin pressure is checked", () => {
  assert.strictEqual(SR.plateThicknessOf(1), SR.CARRIER.t);
  assert.strictEqual(SR.plateThicknessOf(3), 3 * SR.CARRIER.t);
  assert.strictEqual(SR.plateThicknessOf(0.17), 0.8);            /* at least the default smallest wall */
  const {S} = motor130(161.8, "0.74 mN*m", "9710 rpm"), P = S.housing.layout;
  assert.ok(Math.abs(P.plateThickness - SR.plateThicknessOf(S.params.m1)) < 1e-12);
  assert.ok(P.lipThickness < 2 && P.lipThickness >= S.housing.layout.limits.smallestWall - 1e-12);
  assert.ok(P.sleeveThickness < 1.5 && P.grooveDepth < 0.75, "sleeve " + P.sleeveThickness + ", groove " + P.grooveDepth);   /* under the M1 screw's own limits */
  const plate = S.result.checks.find(c => c.name === "Carrier plate on pin: bearing pressure");
  assert.ok(plate && plate.sf >= 1.5, "plate check " + (plate && plate.sf));
});

test("page: a locked 200 mm face on a 0.2 mm module fails its sag, and the red bar says so", () => {
  const {ctx, els, S: S0} = motor130(161.8, "0.74 mN*m", "9710 rpm");
  const ok = S0.result.checks.filter(c => c.kind === "sag");
  assert.strictEqual(ok.length, 2);
  assert.ok(ok.every(c => c.sf > 10), "8 mm face: sag far under the tip clearance");
  els.h.value = "200"; els.h.fire("change");
  const S = ctx.splitRing.strength(), sag = S.result.checks.filter(c => c.kind === "sag");
  assert.ok(sag.some(c => c.sf < 0.1), "sag SF " + sag.map(c => c.sf).join(", "));
  assert.strictEqual(els.sizeerr.hidden, false);
  assert.match(els.sizeerr.textContent, /^Fails at this size: .+, SF [0-9.]+ \(target 1\.5\)/);
  assert.match(els.strength.innerHTML, /own-weight sag across the face/);
});

test("page: sun 1's top under sun 2 gets a beveled land like sun 2's cap, on small gears too", () => {
  const {ctx} = motor130(161.8, "0.74 mN*m", "9710 rpm");
  const D = ctx.splitRing.design(), f = D.fit.sun, bevel = D.holes.bevel;
  assert.ok(f && f.hub && f.hub.land && f.land, "hub land and cap land");
  const hub = f.hub.land, cap = f.land;
  assert.ok(hub.rl - hub.r >= 0.25, "hub land flat " + (hub.rl - hub.r) + " mm");
  assert.ok(hub.rl + bevel <= f.hub.rOut + 1e-9, "the bevel stays on the hub");
  assert.ok(hub.up > 0 && cap.up < 0, "hub land rises to sun 2, cap land reaches down to it");
  assert.ok(Math.abs((hub.rl - hub.r) - (cap.rl - cap.r)) < 0.2, "both lands about the same width");
});

test("page: Max efficiency keeps the body inside the max diameter", () => {
  const {ctx, els} = motor130(161.8, "0.00074 Nm", "9710 rpm");
  els.dmax.value = "40"; els.dmax.fire("change");
  ctx.splitRing.loadResult(0);
  ctx.splitRing.optimize();
  const S = ctx.splitRing.strength(), body = 2 * S.housing.layout.sleeveOuterRadius;
  assert.ok(body <= 40 + 1e-3, "body " + body + " mm");
  assert.strictEqual(els.searcherr.textContent, "");
});

test("page: a 0.4 mm nozzle can't make gears for 25 mm: auto SLA/EDM switches to a resin spot", () => {
  const {ctx, els} = load(PAGE);
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  set("make", "print"); set("dmax", "25"); set("tool", "0.4");
  els.tgt.value = "161.8"; els.sn.value = "2";
  const best = ctx.splitRing.search();
  assert.doesNotMatch(els.searcherr.textContent, /Max diameter/);   /* the default design's body can still be over */
  assert.strictEqual(els.fine.checked, true);
  assert.match(els.finenote.textContent, /^SLA 0\.085 mm: no FDM nozzle fits$/);
  assert.ok(best && best.length > 0, els.msg.textContent + " lo " + els.lo.value + " hi " + els.hi.value);
});

test("page: SLA/EDM locked off keeps the 0.4 mm nozzle, and the search box says it can't fit", () => {
  const {ctx, els} = load(PAGE);
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  els.fine.checked = false; els.fine.fire("change");   /* a click locks it */
  set("make", "print"); set("dmax", "25"); set("tool", "0.4");
  ctx.splitRing.search();
  assert.strictEqual(els.fine.checked, false);
  assert.strictEqual(els.finenote.textContent, "");
  assert.match(els.searcherr.textContent, /Max diameter 25 mm is under the [\d.]+ mm the smallest gears need: 12 teeth at the [\d.]+ mm module a 0\.4 mm nozzle makes/);
});

test("page: CNC with a 1 mm end mill at 15 mm switches to EDM wire, and sizing picks EDM sizes", () => {
  const {ctx, els} = load(PAGE);
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  set("make", "cnc"); set("dmax", "15"); set("tool", "1");
  els.tgt.value = "40"; els.sn.value = "3";
  const best = ctx.splitRing.search();
  assert.strictEqual(els.fine.checked, true);
  assert.match(els.finenote.textContent, /^EDM wire [\d.]+ mm = [\d.]+ mm mill: no end mill fits$/);
  if (best.length) {
    ctx.splitRing.loadResult(0);
    const mill = +els.mill.value;
    assert.ok(SR.EDM_WIRES_MM.some(w => Math.abs(w * SR.EDM_CORNER - mill) < 1e-3), "mill " + mill + " mm is an EDM wire");
  }
});

test("searchToolOf: auto keeps the typed tool when it fits, locked on uses fine sizes, resin walls 0.4 mm", () => {
  const buildOf = t => SH.bodyBuild({smallestWall: SR.smallestWallOf({make: {method: "print", nozzle: t}})}, SH.SCREWS[0]);
  const roomy = SR.searchToolOf({method: "print", tool: 0.4, maxDiameter: 60, buildOf, fine: "auto"});
  assert.strictEqual(roomy.fine, false); assert.strictEqual(roomy.tool, 0.4);
  const on = SR.searchToolOf({method: "print", tool: 0.4, maxDiameter: 60, buildOf, fine: true});
  assert.strictEqual(on.fine, true); assert.strictEqual(on.tool, 0.085); assert.strictEqual(on.name, "SLA 0.085 mm");
  const edm = SR.searchToolOf({method: "cnc", tool: 1, maxDiameter: 0, fine: true});
  assert.strictEqual(edm.name, "EDM wire 0.33 mm"); assert.ok(Math.abs(edm.tool - 0.363) < 1e-9);
  const none = SR.searchToolOf({method: "print", tool: 0.4, maxDiameter: 3, buildOf, fine: "auto"});
  assert.strictEqual(none.tool, SR.SLA_SPOTS_MM[0]); assert.match(none.range.problem, /an SLA 0\.024 mm makes/);
  assert.strictEqual(SR.smallestWallOf({make: {method: "print", nozzle: 0.05}}), 0.4);
  assert.strictEqual(SR.smallestWallOf({make: {method: "print", nozzle: 0.4}}), 0.8);
});

test("page: the search leaves sun 1 room for the motor shaft: shaft + fit + 2 walls each side", () => {
  for (const tool of ["0.25", "0.4"]) {
    const {ctx, els} = load(PAGE);
    const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
    els.tgt.value = "161.8"; els.sn.value = "2"; els.cnt.value = "10"; els.wt.value = "0";
    set("make", "print"); set("dmax", "25"); set("tool", tool);
    for (const i of ["hs1", "hs2", "hr2", "hcar"]) els[i].checked = false;
    els.hr1.checked = true;
    const best = ctx.splitRing.search(), min = parseFloat(els.sroot.value);
    assert.strictEqual(els.sshs.value, "1", "auto: the smallest shaft the tool forms (no list)");
    assert.match(els.srootnote.textContent, /^= 1 shaft \+ 0 fit \+ 2 \u00d7 [0-9.]+ wall$/);
    assert.ok(best.length >= 5, tool + ": " + els.msg.textContent);
    for (let i = 0; i < best.length; i++) {
      ctx.splitRing.loadResult(i); set("tin", "0.74 mN*m"); set("rpm", "9710");
      const S = ctx.splitRing.strength(), x = S.result.shift.x.s1 || 0, root = S.params.m1 * (best[i].S1 - 2.5 + 2 * x);
      assert.ok(root >= min - 1e-6, tool + " result " + i + ": sun 1 root " + root + " mm under " + min);
      assert.strictEqual(S.shaft.problems.length, 0, tool + " result " + i + ": " + S.shaft.problems.join(" "));
    }
  }
});

test("page: the search box's shaft is the input shaft's size, and a root min too big finds none", () => {
  const {ctx, els} = motor130(161.8, "0.74 mN*m", "9710 rpm");
  const set = (id, v) => { els[id].value = v; els[id].fire("change"); };
  assert.strictEqual(els.sshs.value, "2", "locked in the shaft box, shown in the search box");
  const was = parseFloat(els.sroot.value);
  set("sshs", "3 mm");
  assert.strictEqual(els.shs.value, "3 mm");
  assert.ok(parseFloat(els.sroot.value) - was > 0.99, "root min grows with the shaft");
  set("sroot", "15");
  const best = ctx.splitRing.search();
  assert.strictEqual(best.length, 0);
  assert.match(els.msg.textContent, /^None leave sun 1 its 15 mm root min in 25 mm/);
});

test("screws: a chosen size too big to fit steps down to the largest that fits, and inserts that cannot fit give tapped holes", () => {
  const big = SH.design(Object.assign({}, G0, {screws: {out: "M12"}}), torque(1), 1.5);
  assert.strictEqual(big.screws.out.s.name, "M6");
  assert.deepStrictEqual(big.notes, ["Output screws: M12 does not fit, so M6."]);
  assert.ok(!big.problems.length && big.screws.out.locked);
  const tiny = Object.assign({}, G0, {m1: 0.4, m2: 0.4 * 20 / 36, pinCircleRadius: 4, pin: 1, t: 0.8, holes: {ear: {insert: true}, out: {insert: true}}});
  const d = SH.design(tiny, {r1: -0.003, r2: 0.003}, 1.5);
  assert.strictEqual(d.screws.out.s.name, "M1");
  assert.strictEqual(d.holes.out.insert, false);
  assert.deepStrictEqual(d.notes, ["Output screws: no heat-set insert fits, so tapped M1 holes."]);
  assert.ok(!d.problems.some(t => /Output/.test(t)), d.problems.join(" "));
});
