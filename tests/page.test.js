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
  assert.match(els.strength.innerHTML, /Ring 1 \/ housing wall/);
  assert.match(els.strength.innerHTML, /Housing holds/);
  /* every check row shows its stress, its limit with units and a labeled SF */
  const rows = els.strength.innerHTML.split("<li>").filter(r => /class="bar"/.test(r));
  assert.equal(rows.length, S.result.checks.length);
  for (const r of rows) assert.match(r, /MPa of [0-9.]+ MPa limit \([0-9.]+%\).*SF [0-9.]+/);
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
  assert.ok(Math.abs(S.result.outerDiameter - 76.2) < 1e-6, "od " + S.result.outerDiameter);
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
