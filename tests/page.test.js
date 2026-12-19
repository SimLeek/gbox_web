/* node --test tests/ : the page's size and strength panel, run without a browser */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

test("page sizes the default design to the target and lists the checks", () => {
  const {ctx, els} = load(PAGE);
  const S = ctx.splitRing.strength();
  assert.ok(S, "strength result");
  assert.ok(Math.abs(S.result.worst.sf - 1.5) < 2e-3, "worst " + S.result.worst.sf);
  assert.match(els.strength.innerHTML, /Ring 1 wall/);
  assert.match(els.strength.innerHTML, /Housing holds/);
  /* every check row shows its stress, its limit with units and a labeled SF */
  const rows = els.strength.innerHTML.split("<li>").filter(r => /class="bar"/.test(r));
  assert.equal(rows.length, S.result.checks.length);
  for (const r of rows) assert.match(r, /(MPa of [0-9.]+ MPa limit|\u00b0C of [0-9.]+ \u00b0C limit|(&micro;m|mm) across the face \(held \w+\) of [0-9.]+&nbsp;(&micro;m|mm) tip clearance) \([0-9.]+%.*SF [0-9.]+/);
  assert.equal(els["lock-h"].textContent, "\u{1F512}");
  assert.equal(els["lock-m1"].textContent, "\u{1F513}");
  const D = ctx.splitRing.design();
  assert.ok(Math.abs(D.m1 - S.params.m1) < 1e-12 && Math.abs(D.t - S.params.t) < 1e-12, "3D model uses the sized module and wall");
});

test("units, locks and outer diameter drive the design", () => {
  const {ctx, els} = load(PAGE);
  els.tout.value = "50 kg*cm"; els.tout.fire("change");
  assert.match(els.tout.value, /kg\*cm/);
  els.od.value = "3 in"; els.od.fire("change");
  const S = ctx.splitRing.strength();
  assert.ok(Math.abs(S.result.outerDiameter - 76.2) < 1e-4, "od " + S.result.outerDiameter);
  assert.equal(els["lock-m1"].attrs["aria-pressed"], "false");
  els.tin.value = "0.01 Nm"; els.tin.fire("change");
  assert.equal(els["lock-tout"].attrs["aria-pressed"], "false");
  assert.ok(Math.abs(Math.abs(ctx.splitRing.strength().result.T.s1) - 0.01) < 1e-12);
});

test("saved state comes back", () => {
  const a = load(PAGE);
  a.els.h.value = "12 mm"; a.els.h.fire("change");
  const b = load(PAGE, a.ctx.saved);
  assert.ok(Math.abs(b.ctx.splitRing.strength().params.b - 12) < 1e-12);
});

test("an unusable drive shows an error", () => {
  const {ctx, els} = load(PAGE);
  els.mfix.value = els.min.value; els.mfix.fire("change");
  assert.equal(ctx.splitRing.driveErr(), "Input is fixed. Pick another fixed gear.");
  assert.equal(els.driveerr.textContent, "Input is fixed. Pick another fixed gear.");
  assert.ok(!els.driveerr.hidden);
});

test("500, 500:1 and 1/500 are the same target", () => {
  const {ctx} = load(PAGE);
  const P = ctx.splitRing.parseTarget;
  for (const t of ["500", "500:1", "1/500", " 500 : 1 "]) assert.ok(Math.abs(P(t).v - 1 / 500) < 1e-15, t);
  assert.equal(P("-500").signed, true);
  assert.ok(Math.abs(P("1:500").v - 500) < 1e-12);
  assert.equal(P("abc"), null);
});

test("search covers every drive and loading a row sets the drive", () => {
  const {ctx, els} = load(PAGE);
  els.tgt.value = "28.54"; els.sun2.checked = true; els.sn.value = "3"; els.cnt.value = "40"; els.neg.checked = true; els.wt.value = "0";
  for (const i of ["hs1", "hs2", "hr1", "hr2", "hcar"]) els[i].checked = true;
  const best = ctx.splitRing.search();
  const drives = new Set(best.map(b => b.d.inp + b.d.fix + b.d.out));
  assert.ok(drives.size >= 2, "drives " + [...drives]);
  for (const b of best) {
    assert.ok(b.d.inp === "s1" || b.d.inp === "r1");
    assert.ok(b.d.out === "s2" || b.d.out === "r2");
    assert.notEqual(b.d.fix, b.d.inp); assert.notEqual(b.d.fix, b.d.out);
  }
  const i = best.findIndex(b => b.d.inp + b.d.fix + b.d.out !== els.min.value + els.mfix.value + els.mout.value);
  ctx.splitRing.loadResult(i);
  const b = best[i];
  assert.equal(els.min.value + els.mfix.value + els.mout.value, b.d.inp + b.d.fix + b.d.out);
  assert.equal(+els.s1.value, b.S1);
  const r = ctx.splitRing.strength().result.ratio;
  assert.ok(Math.abs(r - b.r) <= 1e-9 * Math.abs(b.r), "ratio " + r + " vs " + b.r);
  assert.equal(els.bigratio.textContent.replace(/ /g, ""), ctx.fmtRatio ? ctx.fmtRatio(b.r, 6).replace(/ /g, "") : els.bigratio.textContent.replace(/ /g, ""));
});

test("search keeps direction and sign", () => {
  const {ctx, els} = load(PAGE);
  els.sn.value = "3"; els.sun2.checked = true; els.cnt.value = "20";
  const run = (t, neg) => { els.tgt.value = t; els.neg.checked = neg; return ctx.splitRing.search(); };
  const up = run("1:500", false);
  assert.ok(up.length > 0 && up.every(b => b.r > 1), "1:500 gives speed-ups only");
  for (const t of ["500", "500:1", "1/500"]) {
    const dn = run(t, false);
    assert.ok(dn.length > 0 && dn.every(b => b.r > 0 && b.r < 1), t + " gives forward reductions only");
  }
  assert.ok(run("500", true).some(b => b.r < 0), "Negatives OK adds backwards outputs");
  assert.ok(run("-500", false).every(b => b.r < 0), "a leading - gives backwards only");
  assert.equal(run("500", false).length, 20);
  assert.match(els.res.innerHTML, /<option value="0">[0-9.]+ : 1, ([0-9.]+(%| ppm| ppb)|exact) off, \d+-\d+-\d+-\d+, (S1|R1)\/[A-Z0-9]+\/(S2|R2)(, [0-9.]+% eff|, no good shift)?<\/option>/);
});

test("rank slider: left is closest ratio, right is most eff%, between is the weighted score", () => {
  const {ctx, els} = load(PAGE);
  assert.equal(els.wt.value, "50");
  els.tgt.value = "100"; els.sn.value = "3"; els.sun2.checked = false; els.cnt.value = "8"; els.lo.value = "8"; els.hi.value = "30"; els.mu.value = "0.1";
  const run = w => { els.wt.value = String(w); return ctx.splitRing.search(); };
  const r0 = run(0);
  for (let i = 1; i < r0.length; i++) assert.ok(r0[i].err >= r0[i - 1].err, "closest first");
  const r1 = run(100), eff = b => b.eff === null ? -1 : b.eff;
  assert.ok(r1.every(b => b.err <= 0.02), "within 2%");
  for (let i = 1; i < r1.length; i++) assert.ok(eff(r1[i]) <= eff(r1[i - 1]) + 1e-12, "most efficient first");
  const r5 = run(50), sc = b => 0.5 * b.err + 0.5 * (1 - b.eff);
  for (let i = 1; i < r5.length; i++) assert.ok(sc(r5[i]) >= sc(r5[i - 1]) - 1e-12, "weighted score");
  assert.ok(eff(r5[0]) > eff(r0[0]), "weighting eff finds a more efficient top pick");
  assert.match(els.msg.textContent, /^[0-9,]+ gearboxes checked in [0-9]+ ms\.$/);
});

test("input speed takes 0.5, 500:1 and 1:500", () => {
  const {ctx, els} = load(PAGE);
  for (const [t, v] of [["0.5", 0.5], ["500:1", 500], ["1:500", 1 / 500], ["1/500", 1 / 500], ["2", 2]]) {
    els.spd.value = t; els.spd.fire("input");
    assert.ok(Math.abs(ctx.splitRing.speed() - v) < 1e-12, t);
  }
  els.spd.value = "fast"; els.spd.fire("input");
  assert.ok(Math.abs(ctx.splitRing.speed() - 2) < 1e-12, "bad text keeps the last speed");
  assert.ok(els.spd.classList.contains("badin"));
});

test("can hold: defaults skip sun 1 and sun 2, ticks filter the held part", () => {
  const {ctx, els} = load(PAGE);
  assert.deepEqual(["hs1", "hs2", "hr1", "hr2", "hcar"].map(i => els[i].checked), [false, false, true, true, true]);
  els.tgt.value = "28.54"; els.sun2.checked = true; els.sn.value = "3"; els.cnt.value = "60"; els.neg.checked = true; els.wt.value = "0";
  const fixes = () => new Set(ctx.splitRing.search().map(b => b.d.fix));
  const def = fixes();
  assert.ok(!def.has("s1") && !def.has("s2") && def.size >= 1, "defaults " + [...def]);
  els.hr1.checked = false; els.hr2.checked = false;
  assert.deepEqual([...fixes()], ["c"]);
  els.hcar.checked = false; els.hs2.checked = true;
  assert.deepEqual([...fixes()], ["s2"]);
  for (const i of ["hs1", "hs2", "hr1", "hr2", "hcar"]) els[i].checked = false;
  assert.deepEqual([...ctx.splitRing.search()], []);
  assert.equal(els.msg.textContent, "Tick a part under Can hold.");
});

test("search shows real digits and a true error", () => {
  const {ctx, els} = load(PAGE);
  els.tgt.value = "3:3.14159"; els.sn.value = "3"; els.cnt.value = "5"; els.wt.value = "0";
  const best = ctx.splitRing.search();
  const b = best[0], first = els.res.innerHTML.match(/<option value="0">([^<]*)</)[1];
  assert.ok(b.err > 0 && b.err < 1e-4, "err " + b.err);
  assert.ok(first.startsWith(ctx.fmtRatio(b.r, 7) + ", "), first);
  assert.match(first, /^1 : 1\.047\d+, [0-9.]+ ppm off/);
  assert.equal(ctx.UNITS_PCT(0), "exact");
  assert.equal(ctx.UNITS_PCT(0.0123), "1.2%");
  assert.equal(ctx.UNITS_PCT(3.4e-6), "3.4 ppm");
  assert.equal(ctx.UNITS_PCT(5e-9), "5 ppb");
});

test("page: an old cached script is named in the red bar, and a failing first sizing still starts the inputs", () => {
  /* a calc script from before motion() existed, as a browser cache can serve */
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"), null, c => { delete c.gbox.splitRing.motion; });
  assert.ok(!els.pageerr.hidden);
  assert.match(els.pageerr.textContent, /old copy of split_ring\/split_ring_calc\.js\. Reload with Ctrl\+Shift\+R/);
  /* the first sizing threw, yet the page wired up: the hooks and input listeners exist */
  assert.ok(ctx.splitRing && typeof ctx.splitRing.refresh === "function");
  assert.ok((els.rpm.listeners.change || []).length > 0);
  /* a fresh load has no error */
  const fresh = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  assert.ok(!fresh.els.pageerr || fresh.els.pageerr.hidden);
});

test("auto fields: open lock shows the auto or default value; typing locks; opening goes back", () => {
  const {ctx, els} = load(PAGE);
  const S = ctx.splitRing.strength();
  assert.strictEqual(els["lock-pin"].textContent, "\u{1F513}");
  assert.strictEqual(+els.pin.value, S.result.carrier.d, "pin shows its auto size");
  assert.match(els.gB.value, /MPa$/, "bending limit shows the material's");
  assert.match(els.swall.value, /^[0-9.]+$/);
  const auto = S.result.carrier.d;
  els.pin.value = String(auto + 1); els.pin.fire("change");
  assert.strictEqual(els["lock-pin"].textContent, "\u{1F512}");
  assert.strictEqual(ctx.splitRing.strength().result.carrier.d, auto + 1);
  els["lock-pin"].onclick();
  assert.strictEqual(ctx.splitRing.strength().result.carrier.d, auto);
  assert.strictEqual(+els.pin.value, auto);
  /* a save from before the locks: a typed value is kept as locked, an empty one is auto */
  const old = load(PAGE, JSON.stringify({pin: "3", gB: "", mv: 2}));
  assert.strictEqual(old.els["lock-pin"].textContent, "\u{1F512}");
  assert.strictEqual(old.ctx.splitRing.strength().result.carrier.d, 3);
  assert.strictEqual(old.els["lock-gB"].textContent, "\u{1F513}");
});
