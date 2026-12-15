/* node --test tests/*.test.js : the housed layout (split_ring/split_ring_housing.js) and its page view */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SH = require("../split_ring/split_ring_housing.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

test("ring 2 stuck: ring 1 and ring 2 torques balance the input", () => {
  const k = {s1: 1, r1: -12 / 32, s2: 0, r2: -(22 / 14) * (8 / 32)};   /* any distinct k values */
  const T = SH.stallTorques(k, 2);
  assert.ok(Math.abs(T.r1 + T.r2 + 2) < 1e-12, "sum " + (T.r1 + T.r2));
});

test("screw joint: shear and plastic bearing, SF is the lower", () => {
  const s = SH.SCREWS.find(x => x.name === "M3") || SH.SCREWS[2];
  const j = SH.joint(s, 6, 26.6, 5, 4.5, 46.2e6);   /* r and Lb in mm, T in N*m */
  assert.ok(Math.abs(j.F - 5 / (6 * 0.0266)) / j.F < 1e-9, "F " + j.F);
  assert.ok(Math.abs(j.sfShear - 0.577 * 640e6 / (j.F / (s.As * 1e-6))) / j.sfShear < 1e-3, "shear SF " + j.sfShear);
  assert.ok(Math.abs(j.sfBear - 46.2e6 / (j.F / (s.d * 4.5e-6))) / j.sfBear < 1e-9, "bearing SF " + j.sfBear);
  assert.equal(j.sf, Math.min(j.sfShear, j.sfBear));
});

test("page: housed model only for sun 1 in, ring 1 held, ring 2 out", () => {
  const {ctx, els} = load(PAGE);
  const D = ctx.splitRing.design(), S = ctx.splitRing.strength();
  assert.equal(els.min.value + els.mfix.value + els.mout.value, "s1r1r2", "default drive");
  assert.ok(D.HZ, "housed");
  assert.ok(D.HZ.screws.ear.sf >= S.params.target - 1e-9 && D.HZ.screws.out.sf >= S.params.target - 1e-9, "screws reach target");
  assert.equal(D.HZ.screws.out.n, 6);
  assert.match(els.strength.innerHTML, /Ring 1 ear screws/);
  assert.match(els.strength.innerHTML, /Output screws/);
  assert.match(els.checks.innerHTML, /Housing.*complete configuration/);
  els.mout.value = "s2"; els.mout.fire("change");
  const D2 = ctx.splitRing.design();
  assert.ok(!D2.HZ, "not housed for ring 2 not the output");
  assert.match(els.checks.innerHTML, /not modeled for this drive/);
  assert.doesNotMatch(els.strength.innerHTML, /Output screws/);
});
