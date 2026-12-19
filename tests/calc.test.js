/* node --test tests/ */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const U = require("../lib/units.js");
const M = require("../lib/materials.js");
const GS = require("../lib/gear_strength.js");
const HS = require("../lib/housing.js");
const SR = require("../split_ring/split_ring_calc.js");

const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), (msg || "") + " got " + a + " want " + b);
const DRIVES = [];
for (const inp of SR.MEMBERS) for (const fix of SR.MEMBERS) for (const out of SR.MEMBERS)
  if (inp !== fix && fix !== out && inp !== out) DRIVES.push({inp, fix, out});
const DESIGNS = [[8, 13, 15, 24], [12, 18, 10, 20], [20, 30, 21, 29], [9, 9, 9, 9 + 1]];

test("units: parse expressions to base units", () => {
  close(U.parse("5in", "length").value, 127, 1e-12);
  close(U.parse("2*pi mm", "length").value, 2 * Math.PI, 1e-12);
  close(U.parse("10 kg*cm", "torque").value, 0.980665, 1e-9);
  close(U.parse("0.74 mNm", "torque").value, 0.00074, 1e-15);           /* FA-130 datasheet style */
  close(U.parse("0.74 mN\u00b7m", "torque").value, 0.00074, 1e-15);
  close(U.parse("5 N\u00b7m", "torque").value, 5, 1e-12);
  close(U.parse("2 kN + 5n", "force").value, 2005, 1e-12);
  close(U.parse("30", "pressure").value, 30e6, 1e-12);
  close(U.parse("(1+2) in", "length").value, 76.2, 1e-12);
  assert.throws(() => U.parse("3 +", "length"));
});

test("Lewis form factor matches the roymech 20 degree row", () => {
  close(GS.lewisY(20, false, true).Y, 0.32, 1e-9);
  close(GS.lewisY(20, false, false).Y, 0.544, 1e-9);
  assert.ok(GS.lewisY(8, false, true).extrapolated);
  assert.ok(GS.lewisY(40, true, true).Y >= GS.lewisY(1e6, false, true).Y - 1e-9);
});

test("contact stress equals the Hertz two-cylinder formula", () => {
  const a = GS.ALPHA, mat = M.resolve("PLA (Ultimaker)"), Ft = 100, b = 0.01, m = 0.002, z1 = 15, z2 = 40;
  const c = (z) => m * z / 2 * Math.sin(a);              /* radius of curvature at the pitch point */
  const Es = 2 * (1 - mat.nu * mat.nu) / mat.E;
  const hertz = (rho) => Math.sqrt((Ft / Math.cos(a)) * rho / (Math.PI * b * Es));
  close(GS.contactStress(Ft, b, m, z1, z2, false, mat, mat), hertz(1 / c(z1) + 1 / c(z2)), 1e-9, "external");
  close(GS.contactStress(Ft, b, m, z1, z2, true, mat, mat), hertz(1 / c(z1) - 1 / c(z2)), 1e-9, "internal");
});

test("ring rim moment matches Roark for two opposed radial loads", () => {
  /* Roark: thin ring, two equal opposed radial loads W: M = W R / pi at the loads and
   * -W R (1/2 - 1/pi) halfway. The formula covers one span, phi in [0, 2 pi / n]. */
  const R = 0.05, W = 100;
  let worst = 0;
  for (let i = 0; i <= 3600; i++) worst = Math.max(worst, Math.abs(HS.rimMoment(i / 3600 * Math.PI, 2, R, W, 0)));
  close(worst, W * R / Math.PI, 1e-6);
  close(HS.rimMoment(Math.PI / 2, 2, R, W, 0), -W * R * (0.5 - 1 / Math.PI), 1e-9);
});

test("wall shear is T / (2 pi R^2 t)", () => {
  close(HS.wallShear(10, 0.04, 0.003), 10 / (2 * Math.PI * 0.04 * 0.04 * 0.003), 1e-12);
});

test("torques balance: sum T = 0 and sum T k = 0, for every drive", () => {
  for (const [S1, P1, S2, P2] of DESIGNS) {
    const k = SR.kOf(S1, P1, S2, P2);
    for (const d of DRIVES) {
      const r = SR.ratioOf(k, d);
      if (!isFinite(r) || r === 0) continue;
      const T = SR.torques(k, d, 2.5);
      let s = 0, sk = 0, mag = 0;
      for (const m of SR.MEMBERS) { s += T[m]; sk += T[m] * k[m]; mag += Math.abs(T[m]); }
      assert.ok(Math.abs(s) < 1e-9 * mag && Math.abs(sk) < 1e-9 * mag, JSON.stringify(d));
      /* power in = power out: T_in w_in + T_out w_out = 0 */
      assert.ok(Math.abs(T[d.inp] * 1 + T[d.out] * r) < 1e-9 * mag);
    }
  }
});

test("every planet is in force and moment balance under the mesh forces", () => {
  const mat = M.resolve("PETG (Ultimaker)");
  for (const [S1, P1, S2, P2] of DESIGNS) for (const d of DRIVES) {
    const k = SR.kOf(S1, P1, S2, P2), r = SR.ratioOf(k, d);
    if (!isFinite(r) || r === 0) continue;
    const a = SR.analyse({S1, P1, S2, P2, N: 3, sun2: true, drive: d, Tin: 1, m1: 1, b: 5, t: 2, gearMat: mat});
    const f = a.Fp, rp1 = a.m1 * P1 / 2, rp2 = a.m2 * P2 / 2, mag = Math.abs(f.s1) + Math.abs(f.r1) + Math.abs(f.s2) + Math.abs(f.r2);
    assert.ok(Math.abs(f.s1 + f.r1 + f.s2 + f.r2 + a.tilt.Fc) < 1e-9 * mag, "force " + JSON.stringify(d));
    assert.ok(Math.abs(rp1 * (f.r1 - f.s1) + rp2 * (f.r2 - f.s2)) < 1e-9 * mag * rp2, "moment " + JSON.stringify(d));
  }
});

test("hand case: sun 1 bending, Lewis tip load", () => {
  const mat = M.resolve("PLA (Ultimaker)");
  const a = SR.analyse({S1: 20, P1: 20, S2: 20, P2: 20 + 1, N: 3, sun2: false, carrier: true, drive: {inp: "s1", fix: "r1", out: "r2"},
                        Tin: 1, m1: 1, b: 10, t: 3, gearMat: mat});
  const c = a.checks.find(x => x.name === "Sun 1 / P1 mesh: sun 1 bending");
  /* the sag factor here is under 1.0001 (a 10 mm face of PLA, held sideways) */
  assert.ok(c.Ksag >= 1 && c.Ksag < 1.0001, "sag " + c.Ksag);
  close(c.stress, (1 / (3 * 0.010)) / (0.010 * 0.001 * 0.32) * c.Ksag, 1e-9);   /* 10.42 MPa */
  close(c.allow, 0.66 * 49.5e6, 1e-9);
});

test("sizing lands on the target safety factor", () => {
  const mat = M.resolve("PETG (Ultimaker)"), d = {inp: "s1", fix: "r1", out: "r2"};
  const base = {S1: 12, P1: 18, S2: 10, P2: 20, N: 3, sun2: false, drive: d, Tin: 0.3, m1: 1, b: 8, t: 2, gearMat: mat};
  /* module 3 mm when the face is sized: at module 1 the face needed sags (as a beam
   * under its own weight) and the load runs to one end before the teeth reach SF 2 */
  for (const lock of [{m1: false, b: true, t: false}, {m1: true, b: false, t: false}]) {
    const s = SR.size(lock.m1 ? Object.assign({}, base, {m1: 3}) : base, lock, 2);
    const teeth = s.result.checks.filter(c => c.kind !== "wall"), walls = s.result.checks.filter(c => c.kind === "wall");
    close(Math.min(...teeth.map(c => c.sf)), 2, 1e-6, "teeth " + JSON.stringify(lock));
    close(Math.min(...walls.map(c => c.sf)), 2, 1e-3, "walls " + JSON.stringify(lock));
  }
});

test("output torque given instead of input gives the same design", () => {
  const mat = M.resolve("PETG (Ultimaker)"), d = {inp: "s1", fix: "r1", out: "r2"};
  const p = {S1: 12, P1: 18, S2: 10, P2: 20, N: 3, sun2: false, drive: d, m1: 1, b: 8, t: 2, gearMat: mat};
  const a = SR.analyse(Object.assign({Tin: 0.3}, p));
  const b = SR.analyse(Object.assign({Tout: a.T.r2}, p));
  close(b.T.s1, 0.3, 1e-12);
});

/* ---- efficiency, tooth speed and heat ---- */
const GL = require("../lib/gear_losses.js");
const ONE = {s1: 1, r1: 1, s2: 1, r2: 1};

test("gear losses: contact ratio, loss factor and Barth speed factor", () => {
  close(GL.contactRatios(20, 20, false).ea, 1.557, 1e-3);   /* standard 20 deg, full depth */
  close(GL.speedFactor(4), 2.311, 1e-3);                    /* Shigley 14-6a, cast profile, 4 m/s */
  assert.equal(GL.speedFactor(0), 1);
  assert.ok(GL.meshEfficiency(0.06, 20, 60, true) > GL.meshEfficiency(0.06, 20, 20, false));
});

test("flow with no friction matches the ideal torques for every drive", () => {
  for (const [S1, P1, S2, P2] of DESIGNS) {
    const k = SR.kOf(S1, P1, S2, P2);
    for (const d of DRIVES) {
      const f = SR.flow(k, d, ONE), T = SR.torques(k, d, 1);
      for (const m of SR.MEMBERS) assert.ok(Math.abs(f.T[m] - T[m]) < 1e-9, m);
      close(f.eff, 1, 1e-9);
    }
  }
});

test("flow matches the closed form for a plain planetary, sun in, ring fixed", () => {
  const S1 = 20, P1 = 20, k = SR.kOf(S1, P1, 15, 25), eta = SR.meshEtas(S1, P1, 15, 25, 0.1);
  const i0 = (2 * P1 + S1) / S1, e0 = eta.s1 * eta.r1;
  close(SR.flow(k, {inp: "s1", fix: "r1", out: "c"}, eta).eff, (1 + e0 * i0) / (1 + i0), 1e-9);
  close(SR.flow(k, {inp: "c", fix: "r1", out: "s1"}, eta).eff, (1 + i0) / (1 + i0 / e0), 1e-9);
});

test("Wolfrom case of Arnaudov and Karaivanov: about 70.8% at 90.9:1", () => {
  /* z 18 sun, 22 planet, 60 fixed ring, 63 output ring; eta0 0.97 sun-ring-60 and 0.98 ring-ring */
  const k = {s1: -22 / 18, r1: 22 / 60, s2: 0, r2: 22 / 63, c: 0}, er = Math.sqrt(0.98);
  const d = {inp: "s1", fix: "r1", out: "r2"};
  close(1 / SR.ratioOf(k, d), 91.0, 2e-3);
  const f = SR.flow(k, d, {s1: 0.97 / er, r1: er, s2: 1, r2: er});
  assert.ok(Math.abs(f.eff - 0.7076) < 0.02, "eff " + f.eff);
});

test("losses balance the power, and a high ratio locks when back-driven", () => {
  const p = {S1: 12, P1: 8, S2: 22, P2: 14, N: 4, sun2: false, carrier: "pin", pin: 3, drive: {inp: "s1", fix: "r1", out: "r2"},
    m1: 2, b: 8, t: 3, Tin: 1, rpm: 1000, mu: 0.04, ambient: 25, heatLimit: 76.2,
    gearMat: M.resolve("PETG")};
  const r = SR.analyse(p);
  close(r.lossW, r.powerIn * (1 - r.eff.forward), 1e-6);
  assert.ok(r.eff.locks && r.eff.back <= 0);
  assert.ok(r.checks.some(c => c.kind === "heat"));
  const r0 = SR.analyse(Object.assign({}, p, {mu: 0}));
  /* no friction: air drag is the only loss */
  assert.ok(r0.eff.windW > 0);
  close(r0.powerIn * (1 - r0.eff.forward), r0.eff.windW, 1e-6);
  assert.ok(!r0.checks.some(c => c.kind === "heat"));
});

test("with no carrier, the suns or rings hold the planets, and that friction counts", () => {
  const base = {S1: 8, P1: 13, S2: 15, P2: 24, N: 3, sun2: true, drive: {inp: "s1", fix: "r1", out: "r2"},
    m1: 2.7, b: 8, t: 3, Tout: 5, rpm: 1000, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG")};
  /* ring meshes push each planet in more than the sun pushes it out */
  const f = SR.analyse(Object.assign({mu: 0.04}, base));
  assert.ok(f.support.R[1] < 0 && f.support.R[2] < 0);
  assert.equal(f.support.holder[2], "s2");
  assert.ok(f.support.lossW > 0 && f.eff.forward < f.eff.meshForward);
  close(f.lossW, f.powerIn * (1 - f.eff.forward), 1e-6);
  /* without sun 2 nothing holds stage 2 */
  const n = SR.analyse(Object.assign({}, base, {mu: 0.04, sun2: false}));
  assert.ok(n.flags.some(x => /Add sun 2/.test(x)));
  /* dry, the rubbing beats the input: it locks driven and skips heat */
  const d = SR.analyse(Object.assign({mu: 0.3}, base));
  assert.ok(!(d.eff.forward > 0) && !d.checks.some(c => c.kind === "heat"));
  /* no friction: air drag is the only loss */
  const z = SR.analyse(Object.assign({mu: 0}, base));
  close(z.powerIn * (1 - z.eff.forward), z.eff.windW, 1e-6);
  /* fast enough, spin throws the planets out onto the rings */
  const s = SR.analyse(Object.assign({mu: 0.04}, base, {rpm: 200000}));
  assert.ok(s.support.R[1] > 0 && s.support.holder[1] === "r1");
});

test("joined planet: one body for support, twist and heat", () => {
  const p = {S1: 12, P1: 8, S2: 22, P2: 14, N: 4, sun2: true, drive: {inp: "s1", fix: "r1", out: "r2"},
    m1: 3.6, b: 38, t: 5, Tin: 0.19, rpm: 3000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG")};
  const f = SR.analyse(p), R = f.support.R, L = (p.b + SR.GAP_MM) * 1e-3;
  /* plane pushes add up to the body force and moment */
  close(R[1] + R[2], R.force, 1e-9);
  close(-R[1] * L / 2 + R[2] * L / 2, R.moment, 1e-9);
  /* one heat check for the joined planet, none for P1 or P2 alone */
  assert.ok(f.checks.some(c => c.name === "Planet (P1 + P2) tooth root heat"));
  assert.ok(!f.checks.some(c => /^P[12] tooth root heat/.test(c.name)));
  /* the two stages twist the planet; with no carrier that is flagged */
  assert.ok(f.tilt.couple > 0 && f.flags.some(x => /twisted/.test(x)));
  const c = SR.analyse(Object.assign({}, p, {carrier: true}));
  assert.ok(c.tilt.held && !c.flags.some(x => /twisted/.test(x)));
  /* a carrier holds the planets but is not in the gear train */
  close(c.ratio, f.ratio, 1e-12);
  close(c.eff.meshForward, f.eff.meshForward, 1e-12);
});

test("carrier plate sits in a 4 mm gap with a hole on each axle", () => {
  assert.strictEqual(SR.gapOf({carrier: false}), SR.GAP_MM);
  assert.strictEqual(SR.gapOf({carrier: true}), SR.CARRIER.t + 2 * SR.CARRIER.clear);
  assert.strictEqual(SR.gapOf({carrier: true}), 4);
  /* user design: m1 3.607, 12-8-22-14 */
  const c = SR.carrierPlate(12, 8, 22, 14, 3.607), m2 = 3.607 * 20 / 36;
  close(c.centerDistance, 3.607 * 10, 1e-12);
  close(c.axle, 0.8 * Math.min(3.607 * 4 - 1.25 * 3.607, m2 * 7 - 1.25 * m2), 1e-12);
  close(c.hole, c.axle + 0.25, 1e-12);
  close(c.rOut - c.centerDistance, c.hole + 2, 1e-12);
  close(c.centerDistance - c.rIn, c.hole + 2, 1e-12);
  /* the axle fits the hole and the hole stays inside the plate */
  assert.ok(c.hole > c.axle && c.rIn < c.centerDistance - c.hole && c.rOut > c.centerDistance + c.hole);
  /* the wider gap lengthens the twist arm: same forces, longer lever */
  const p = {S1: 12, P1: 8, S2: 22, P2: 14, N: 4, sun2: true, drive: {inp: "s1", fix: "r1", out: "r2"},
    m1: 3.6, b: 38, t: 5, Tout: 10, rpm: 3000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG")};
  const off = SR.analyse(p), on = SR.analyse(Object.assign({}, p, {carrier: true}));
  close(on.tilt.couple / off.tilt.couple, (38 + SR.gapOf({carrier: true, m1: 3.6})) / (38 + 1), 1e-9);   /* the plate goes with the module */
});

test("input and output torque match the driven efficiency after every loss, either one given", () => {
  const p = {S1: 12, P1: 8, S2: 22, P2: 14, N: 4, sun2: true, carrier: "pin", pin: 3, drive: {inp: "s1", fix: "r1", out: "r2"},
    m1: 2, b: 8, t: 3, rpm: 1000, mu: 0.04, ambient: 25, heatLimit: 76.2, oilLevel: 0.3, gearMat: M.resolve("PETG")};
  const ratio = Math.abs(1 / SR.ratioOf(SR.kOf(12, 8, 22, 14), p.drive));
  const a = SR.analyse(Object.assign({Tin: 0.2}, p));
  /* the typed input torque is what goes in; the output is what the losses leave */
  close(a.torqueIn, 0.2, 1e-7);
  close(a.torqueOut, a.torqueIn * ratio * a.eff.forward, 1e-6);
  assert.ok(a.eff.forward < a.eff.meshForward, "more than tooth friction is lost");
  /* the other way round lands on the same design */
  const b = SR.analyse(Object.assign({Tout: a.torqueOut}, p));
  close(b.torqueOut, a.torqueOut, 1e-9);
  close(b.torqueIn, 0.2, 1e-6);
  close(b.torqueOut, b.torqueIn * ratio * b.eff.forward, 1e-6);
  /* with no speed there is no loss to charge, so the input is the teeth's */
  const s = SR.analyse(Object.assign({Tin: 0.2}, p, {rpm: 0}));
  close(s.torqueIn, Math.abs(s.T.s1), 1e-12);
  /* drag above the input torque: it cannot turn */
  const z = SR.analyse(Object.assign({Tin: 1e-5}, p, {rpm: 20000}));
  assert.ok(z.eff.lockFw && z.checks.some(c => c.kind === "lock" && c.sf < 1));
});
