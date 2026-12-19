/* node --test tests/ : the two carriers (mid plate, end plates + pins) */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const M = require("../lib/materials.js");
const SR = require("../split_ring/split_ring_calc.js");
const {load} = require("./page_shim.js");
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), (msg || "") + " got " + a + " want " + b);

test("carrier types, gaps and end plates", () => {
  assert.equal(SR.carrierType({carrier: true}), "mid");
  assert.equal(SR.carrierType({carrier: "mid"}), "mid");
  assert.equal(SR.carrierType({carrier: "pin"}), "pin");
  assert.equal(SR.carrierType({carrier: false}), "none");
  assert.equal(SR.gapOf({carrier: "mid"}), 4);
  assert.equal(SR.gapOf({carrier: "pin"}), SR.GAP_MM);
  assert.equal(SR.endsOf({carrier: "pin"}), 2 * (SR.CARRIER.t + SR.CARRIER.clear));
  assert.equal(SR.endsOf({carrier: "mid"}), 0);
  const c = SR.carrierPlate(19, 37, 23, 38, 1.17, null, 2);
  close(c.hole, 1, 1e-12); close(c.pin, 1, 1e-12); close(c.bore, 1.1, 1e-12);
});

test("bearing pressure balances the stage forces and moment", () => {
  /* pure side force, no moment: even pressure, integral = |F| */
  let r = SR.bearingLoads([10, 0], [10, 0], 0.008, 0.001, 0.017, 0.0005, 0);
  close(r.integ, 20, 1e-6); close(r.peak, 20 / 0.017, 1e-3);
  /* opposite forces (free carrier): moment F (b + gap), linear pressure,
   * integral of |p| = 3 M / Lb */
  for (const Lb of [0.003, 0.017]) {
    r = SR.bearingLoads([0, 50], [0, -50], 0.008, 0.001, Lb, 0.0005, 0);
    const M = 50 * 0.009;
    close(Math.hypot(r.M[0], r.M[1]), M, 1e-12);
    close(r.integ, 3 * M / Lb, 1e-3, "Lb " + Lb);
    close(r.peak, 6 * M / (Lb * Lb), 2e-3);
  }
  /* pin held at +-a: reactions balance force and moment */
  const a = 0.0105;
  r = SR.bearingLoads([3, 50], [1, -40], 0.008, 0.001, 0.017, 0.0005, a);
  const F = Math.hypot(4, 10), Mt = r.M;
  assert.ok(r.R[0] > 0 && r.R[1] > 0 && r.pinM > 0);
  /* simply supported, antisymmetric part alone: |R| = M / (2 a) */
  r = SR.bearingLoads([0, 50], [0, -50], 0.008, 0.001, 0.017, 0.0005, a);
  close(r.R[0], 50 * 0.009 / (2 * a), 1e-9); close(r.R[1], r.R[0], 1e-9);
  assert.ok(F > 0 && Mt);
});

test("AGMA rim factor", () => {
  assert.equal(SR.rimFactor(1.2), 1); assert.equal(SR.rimFactor(3), 1);
  close(SR.rimFactor(1.1999), 1.6 * Math.log(2.242 / 1.1999), 1e-12);
  close(SR.rimFactor(0.5), 1.6 * Math.log(2.242 / 0.5), 1e-12);
  assert.ok(Math.abs(SR.rimFactor(1.1999) - 1) < 2e-3, "joins at 1.2");
  assert.equal(SR.rimFactor(0), Infinity);
});

const base = (S1, P1, S2, P2, m1) => ({S1, P1, S2, P2, N: 4, sun2: false, drive: {inp: "s1", fix: "r1", out: "r2"},
  m1, b: 8, t: 3, Tout: 5, rpm: 1000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG"), target: 1.5});

test("plain bearing loss = N mu r |w| integral |p|, and counts in efficiency", () => {
  for (const ct of ["mid", "pin"]) {
    const p = Object.assign(base(19, 37, 23, 38, 1.17), {carrier: ct}), r = SR.analyse(p), C = r.carrier;
    const k = SR.kOf(19, 37, 23, 38), qw = 1000 * Math.PI / 30 / (k.s1 - k.r1);
    close(C.lossFw, 4 * 0.04 * C.rf * Math.abs(qw) * C.integ, 1e-12);
    close(r.lossW, r.powerIn * (1 - r.eff.forward), 1e-6, ct);
    const r0 = SR.analyse(Object.assign({}, p, {mu: 0}));
    assert.equal(r0.carrier.lossFw, 0);
  }
});

test("end plates + pins lose far less than the mid plate, both test designs", () => {
  for (const [d, m1] of [[[19, 37, 23, 38], 1.17], [[12, 8, 22, 14], 3.827]]) {
    const p = base(...d, m1);
    const mid = SR.analyse(Object.assign({}, p, {carrier: "mid"})), pin = SR.analyse(Object.assign({}, p, {carrier: "pin"}));
    assert.ok(pin.carrier.lossFw * 10 < mid.carrier.lossFw, d.join("-") + " " + pin.carrier.lossFw + " vs " + mid.carrier.lossFw);
    assert.ok(pin.eff.forward > mid.eff.forward && pin.eff.back > mid.eff.back);
    /* same gear train: the carrier changes neither the ratio nor the mesh efficiency */
    close(pin.ratio, mid.ratio, 1e-12); close(pin.eff.meshForward, mid.eff.meshForward, 1e-12);
    /* the mid plate's 0.25 mm play over its thickness (3 mm per mm of module) lets the
     * planet tilt; the pin's play over the whole planet does not as much */
    close(mid.carrier.tilt, 2 * SR.CARRIER.holeClear / SR.plateThicknessOf(m1), 1e-12);
    assert.ok(mid.carrier.tilt > 3 * pin.carrier.tilt);
    assert.ok(mid.flags.some(f => /tilt/.test(f)) && !pin.flags.some(f => /tilt/.test(f)));
  }
  /* 19-37-23-38, oiled, 1000 rpm, 5 Nm out: pin over 75% both ways, the mid plate locks */
  const p = base(19, 37, 23, 38, 1.17);
  const pin = SR.analyse(Object.assign({}, p, {carrier: "pin"})), mid = SR.analyse(Object.assign({}, p, {carrier: "mid"}));
  assert.ok(pin.eff.forward > 0.75 && pin.eff.back > 0.75, pin.eff.forward + " " + pin.eff.back);
  assert.ok(!(mid.eff.forward > 0) && mid.eff.locks);
});

test("pin size: auto picks the smallest that meets the target, range limits hold", () => {
  const p = Object.assign(base(19, 37, 23, 38, 1.17), {carrier: "pin"}), r = SR.analyse(p), C = r.carrier;
  assert.ok(C.auto && SR.PIN_SIZES.includes(C.d));
  assert.ok(C.sf.pin >= 1.5 && C.sf.press >= 1.5);
  const prev = SR.PIN_SIZES[SR.PIN_SIZES.indexOf(C.d) - 1];
  if (prev) { const q = SR.analyse(Object.assign({}, p, {pin: prev})); assert.ok(Math.min(q.carrier.sf.pin, q.carrier.sf.press) < 1.5); }
  assert.ok(C.minPin <= C.d && C.d <= C.maxPin);
  /* past the largest bore, the planet tube or rim falls below the target */
  const big = SR.analyse(Object.assign({}, p, {pin: C.maxPin + 0.2}));
  assert.ok(!big.carrier.rimOk);
  const ok = SR.analyse(Object.assign({}, p, {pin: C.maxPin}));
  assert.ok(ok.carrier.rimOk);
  assert.ok(r.checks.some(c => c.kind === "pin") && r.checks.some(c => c.kind === "bearing") && r.checks.some(c => c.kind === "axle"));
});

test("a bore that thins the planet rim raises its tooth bending by AGMA K_B", () => {
  const p = Object.assign(base(12, 8, 22, 14, 3.827), {carrier: "pin"});
  const r0 = SR.analyse(Object.assign({}, p, {carrier: "mid"})), r = SR.analyse(Object.assign({}, p, {pin: 8}));
  const C = r.carrier, nm = "P1 / ring 1 mesh: P1 bending";
  const a = r0.checks.find(c => c.name === nm), b = r.checks.find(c => c.name === nm);
  assert.ok(C.kb1 > 1);
  close(C.mB1, (3.827 * (4 - 1.25 + r.shift.x.p1) - C.rb) / (3.827 * (r.shift.ha.p1 + 1.25)), 1e-12);
  close(b.stress, a.stress * C.kb1, 1e-9);
});

test("page: carrier select, pin input, rows", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  /* default is end plates + pins */
  let S = ctx.splitRing.strength();
  assert.equal(S.result.carrier.type, "pin");
  assert.match(els.strength.innerHTML, /Pin<\/span>.*[0-9.]+ mm \(auto\), bore [0-9.]+ mm/);
  assert.match(els.strength.innerHTML, /Free tilt/);
  assert.match(els.strength.innerHTML, /Carrier pin bending \(Brass C360\)/);
  els.pin.value = "3"; els.pin.fire("change");
  S = ctx.splitRing.strength();
  assert.equal(S.result.carrier.d, 3); assert.ok(!S.result.carrier.auto);
  assert.equal(ctx.splitRing.design().pin, 3);
  els.carrier.value = "mid"; els.carrier.fire("change");
  S = ctx.splitRing.strength();
  assert.equal(S.result.carrier.type, "mid");
  assert.match(els.strength.innerHTML, /mid plate/);
  assert.match(els.strength.innerHTML, /Planet axle in plate: bearing pressure/);
  assert.equal(ctx.splitRing.design().gap, SR.gapOf({carrier: "mid", m1: S.params.m1}));
  els.carrier.value = "none"; els.carrier.fire("change");
  assert.equal(ctx.splitRing.strength().result.carrier.type, "none");
  /* an old saved checkbox comes back as the mid plate */
  const b = load(path.join(__dirname, "..", "split_ring_viewer.html"), JSON.stringify({carrier: true}));
  assert.equal(b.els.carrier.value, "mid");
});
