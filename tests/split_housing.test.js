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

test("ring 2 turning with ring 1 gives no stall torques instead of dividing by 0", () => {
  assert.equal(SH.stallTorques({s1: -1, r1: 0.25, s2: -1, r2: 0.25}, 2), null);
});

test("a joint with no thread holds nothing, unless there is no load", () => {
  const s = SH.SCREWS[2];
  assert.equal(SH.joint(s, 4, 30, 0, 0, 46.2e6).sfBear, Infinity);
  assert.equal(SH.joint(s, 4, 30, 1, 0, 46.2e6).sfBear, 0);
});

const G0 = {S1: 12, P1: 8, S2: 22, P2: 14, N: 4, m1: 2, m2: 2 * 20 / 36, pinCircleRadius: 20, h: 8, t: 3, pin: 3};

test("base: missing shifts are 0, missing inputs and a small hub are problems", () => {
  const b = SH.base(G0);
  for (const [k, v] of Object.entries(b)) if (typeof v === "number") assert.ok(Number.isFinite(v), k + " " + v);
  assert.deepEqual(b.problems, []);
  const bad = SH.base(Object.assign({}, G0, {pin: undefined}));
  assert.match(bad.problems.join(" "), /missing or not above 0: pin/);
  const tiny = SH.base(Object.assign({}, G0, {S1: 3, S2: 3}));
  assert.equal(tiny.hubRadius, 0);
  assert.match(tiny.problems.join(" "), /Sun 1 hub radius .* under the smallest wall/);
});

test("smallest wall and screw edge come from the user, not a constant", () => {
  const thin = SH.base(Object.assign({}, G0, {limits: {smallestWall: 0.2}})), thick = SH.base(Object.assign({}, G0, {limits: {smallestWall: 1.6}}));
  assert.ok(Math.abs(SH.minWall(thick) - SH.minWall(thin) - 1.4) < 1e-12, "groove keeps the smallest wall under it");
  assert.equal(SH.base(G0).limits.smallestWall, SH.DEFAULTS.smallestWall);
  const s = SH.SCREWS[3];
  for (const edge of [1, 3]) {
    const b = SH.base(Object.assign({}, G0, {limits: {screwEdge: edge}})), P = SH.place(b, 3, s, s);
    assert.ok(Math.abs(P.earTipRadius - P.earScrewRadius - Math.max(s.dk / 2, s.clr / 2 + edge)) < 1e-12, "ear tip");
    assert.ok(P.earWidth >= s.clr + 2 * edge, "ear width");
  }
  const far = SH.place(SH.base(Object.assign({}, G0, {limits: {screwEdge: 30}})), 3, s, s);
  assert.deepEqual(SH.fitOutput(far, s), ["inner edge", "outer edge", "the next hole"]);
});

test("ears: too wide for the segment, hole in the sleeve wall, head on the sleeve", () => {
  const s = SH.SCREWS[2], P = SH.place(SH.base(G0), 3, s, s);
  assert.deepEqual(SH.fitEar(P, s), []);
  assert.deepEqual(SH.fitEar(Object.assign({}, P, {earWidth: 1e3, earScrewRadius: P.sleeveOuterRadius}), s),
                   ["ear wider than its sleeve segment", "hole cuts into the sleeve wall", "head hits the sleeve"]);
});

test("page: housing problems show in the red bar over Size and strength", () => {
  const {ctx, els} = load(PAGE);
  ctx.splitRing.strength();
  assert.ok(els.sizeerr.hidden, "no problems by default");
  els.sedge.value = "40"; els.sedge.fire("change");
  assert.ok(!els.sizeerr.hidden);
  assert.match(els.sizeerr.textContent, /Output holes .* within 40 mm/);
  els.swall.value = "3"; els.swall.fire("change");
  assert.ok(ctx.splitRing.strength().params.t >= 3 - 1e-9, "wall at least the smallest wall");
});
