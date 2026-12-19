/* Regression against the Bilateral Drive Gear (BDG), a 3K gearbox with the same layout
 * as the split ring with no sun 2: sun 1 in, ring 1 fixed, ring 2 out.
 * Matsuki, Nagano, Fujimoto, "Bilateral Drive Gear - A Highly Backdrivable Reduction
 * Gearbox for Robotic Actuators", IEEE/ASME Trans. Mechatronics 24(6), 2019,
 * doi 10.1109/TMECH.2019.2946403. Equations are quoted in docs/gear_math.md. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const SR = require("../split_ring/split_ring_calc.js");
const GL = require("../lib/gear_losses.js");
const PS = require("../lib/profile_shift.js");

const FW = {inp: "s1", fix: "r1", out: "r2"}, BK = {inp: "r2", fix: "r1", out: "s1"};

/* Matsuki eq. 64 (I2 < 1), 67 (I2 > 1) forward and 75 backward (I2 < 1) */
function paper(zs, zp1, zp2, zr1, zr2, ea, eb, ec) {
  const I1 = zr1 / zs, I2 = zr1 * zp2 / (zr2 * zp1);
  const fw = I2 < 1 ? (1 + ea * eb * I1) * (1 - I2) / ((1 + I1) * (1 - eb * ec * I2))
                    : ec * (eb + ea * I1) * (1 - I2) / ((1 + I1) * (eb * ec - I2));
  const bk = I2 < 1 ? (1 + I1) * ea * (eb * ec - I2) / (ec * (ea * eb + I1) * (1 - I2)) : null;
  return {ratio: (1 + I1) / (1 - I2), fw, bk};
}

test("power flow matches Matsuki eq. 64, 67 and 75 for many 3K sets", () => {
  let n = 0;
  for (let S = 8; S <= 30; S += 1) for (let P1 = 8; P1 <= 40; P1 += 2) for (let S2 = 8; S2 <= 40; S2 += 3) for (let P2 = 8; P2 <= 40; P2 += 3) {
    const R1 = 2 * P1 + S, R2 = 2 * P2 + S2, k = SR.kOf(S, P1, S2, P2);
    if (R1 * P2 === R2 * P1) continue;
    const ea = 0.95 + 0.04 * ((S * 7 + P1) % 10) / 10, eb = 0.99, ec = 0.985;
    const eta = {s1: ea, r1: eb, s2: 1, r2: ec};
    const p = paper(S, P1, P2, R1, R2, ea, eb, ec), r = 1 / SR.ratioOf(k, FW);
    assert.ok(Math.abs(r - p.ratio) < 1e-9 * Math.abs(p.ratio), "ratio " + [S, P1, S2, P2]);
    const fw = SR.flow(k, FW, eta).eff;
    if (p.fw > 0) { assert.ok(Math.abs(fw - p.fw) < 1e-9, "forward " + [S, P1, S2, P2] + " " + fw + " " + p.fw); n++; }
    if (p.bk !== null) {
      const bk = SR.flow(k, BK, eta).eff;
      if (p.bk > 0) assert.ok(Math.abs(bk - p.bk) < 1e-9, "back " + [S, P1, S2, P2] + " " + bk + " " + p.bk);
      else assert.ok(bk <= 0, "back locks " + [S, P1, S2, P2]);
    }
  }
  assert.ok(n > 1000, "sets checked: " + n);
});

test("mesh efficiency is Matsuki eq. 77 and 78", () => {
  /* eq. 77: eta = 1 - mu pi (1/z1 + sgn/z2) eps, eq. 78: eps = e1^2 + e2^2 - e1 - e2 + 1 */
  for (const [z1, z2, internal] of [[11, 36, false], [36, 83, true], [20, 31, false], [31, 82, true]]) {
    const c = GL.contactRatios(z1, z2, internal), e1 = c.e1, e2 = c.e2;
    const eps = e1 * e1 + e2 * e2 - e1 - e2 + 1;
    const want = 1 - 0.1 * Math.PI * (1 / z1 + (internal ? -1 : 1) / z2) * eps;
    assert.ok(Math.abs(GL.meshEfficiency(0.1, z1, z2, internal) - want) < 1e-12, [z1, z2, internal].join(" "));
  }
});

test("unshifted teeth near 96:1 land near the BDG's uncorrected 68.5%", () => {
  /* "The drive efficiency of the same gearbox with uncorrected teeth is 68.5%." The
   * Fujimoto group assumes tooth friction 0.1 (KAKEN 15K13854 report). The BDG tooth
   * table is not public, so check unshifted sets with similar teeth near 96.2:1. */
  for (const [S, P1, S2, P2] of [[18, 18, 26, 23], [18, 20, 31, 30], [18, 22, 21, 22]]) {
    const k = SR.kOf(S, P1, S2, P2);
    assert.ok(Math.abs(1 / SR.ratioOf(k, FW) - 96.2) < 0.3);
    const e = SR.flow(k, FW, SR.meshEtas(S, P1, S2, P2, 0.1)).eff;
    assert.ok(e > 0.66 && e < 0.73, "unshifted " + [S, P1, S2, P2] + " " + e);
  }
});

test("BDG-like 12-39-21-40 (98.8:1, 3 planets) with best shift matches the BDG mesh and beats its measured 89%", () => {
  /* BDG mesh efficiencies (prototype 1): 97.7%, 99.6%, 99.7%; measured forward/back
   * 89.0%/85.3% (prototype 1) and 89.9%/89.2% (102.1:1). Ours counts the meshes only,
   * so it may be a few points above the measured numbers (bearings, grease). */
  const [S1, P1, S2, P2] = [12, 39, 21, 40], N = 3, k = SR.kOf(S1, P1, S2, P2);
  assert.ok(Math.abs(1 / SR.ratioOf(k, FW) - 98.77) < 0.01);
  assert.strictEqual((2 * (S1 + P1)) % N, 0, "planets assemble evenly spaced");
  const b = SR.bestShifts(S1, P1, S2, P2, FW, 0.1, false, N);
  assert.ok(b, "a valid shift exists");
  const sh = SR.shiftSet(S1, P1, S2, P2, b.x, false, N), e = SR.meshEtas(S1, P1, S2, P2, 0.1, sh);
  assert.deepStrictEqual(sh.problems, []);
  assert.ok(Math.abs(e.s1 - 0.977) < 0.006, "sun 1 mesh " + e.s1);
  assert.ok(Math.abs(e.r1 - 0.996) < 0.003, "ring 1 mesh " + e.r1);
  assert.ok(Math.abs(e.r2 - 0.997) < 0.003, "ring 2 mesh " + e.r2);
  const fw = SR.flow(k, FW, e).eff, bk = SR.flow(k, BK, e).eff;
  assert.ok(fw >= 0.89 && fw < 0.96, "forward " + fw);
  assert.ok(bk >= 0.89 && bk < 0.96, "back " + bk);
});

test("no shift leaves the mesh, angle and center distance as plain gears", () => {
  const sh = SR.shiftSet(12, 8, 22, 14);
  assert.ok(Math.abs(sh.aw - PS.ALPHA) < 1e-12 && Math.abs(sh.cdRatio - 1) < 1e-12);
  for (const key of ["s1", "r1", "s2", "r2"]) assert.strictEqual(sh.x[key], 0);
  const a = SR.meshEtas(12, 8, 22, 14, 0.1), b = GL.meshEfficiency(0.1, 12, 8, false);
  assert.ok(Math.abs(a.s1 - b) < 1e-12);
});

test("derived shifts give every mesh the same working angle", () => {
  const [S1, P1, S2, P2] = [11, 36, 15, 35];
  const sh = SR.shiftSet(S1, P1, S2, P2, {s1: 0.4, p1: 0.8, p2: 0.7}, true, 3);
  const R1 = 2 * P1 + S1, R2 = 2 * P2 + S2, x = sh.x;
  const ws = [(x.s1 + x.p1) / (S1 + P1), (x.r1 - x.p1) / (R1 - P1), (x.s2 + x.p2) / (S2 + P2), (x.r2 - x.p2) / (R2 - P2)];
  for (const w of ws) assert.ok(Math.abs(PS.workingAngle(w) - sh.aw) < 1e-12);
});

test("ring tooth plus planet tooth fill the working pitch exactly (no gap, no overlap)", () => {
  /* planet tooth on the working circle equals the ring space there */
  const [S1, P1] = [11, 36], R1 = 2 * P1 + S1;
  const sh = SR.shiftSet(S1, P1, 15, 35, {s1: 0.4, p1: 0.8, p2: 0.7}, false, 3), x = sh.x, aw = sh.aw;
  const I = PS.inv(PS.ALPHA) - PS.inv(aw), t = Math.tan(PS.ALPHA);
  const planet = (Math.PI / 2 + 2 * x.p1 * t) / P1 + I;           /* tooth half-angle x 2 at the working circle */
  const ringSpace = (Math.PI / 2 + 2 * x.r1 * t) / R1 + I;        /* ring space, shaped like a tooth */
  const pitchW = 2 * Math.PI / P1, dw = P1;                        /* working circles scale with z */
  assert.ok(Math.abs(planet * dw - ringSpace * R1) < 1e-9, "planet " + planet * dw + " ring space " + ringSpace * R1);
  void pitchW;
});

test("12-8-22-14: no shift fixes the 8 tooth planets", () => {
  /* the user's robotics pick: 8 tooth P1 is undercut below shift 0.53, and shifting it
   * that far drops the sun 1 / P1 contact ratio under 1.1 */
  assert.strictEqual(SR.bestShifts(12, 8, 22, 14, FW, 0.04, false, 4), null);
  const sh = SR.shiftSet(12, 8, 22, 14, {}, false, 4);
  assert.ok(sh.problems.some(p => p.kind === "undercut" && /P1/.test(p.text)));
  const k = SR.kOf(12, 8, 22, 14), e = SR.meshEtas(12, 8, 22, 14, 0.04);
  assert.ok(Math.abs(SR.flow(k, FW, e).eff - 0.661) < 0.002, "oiled forward " + SR.flow(k, FW, e).eff);
});

test("19-37-23-38 (167.4:1, 4 planets) with best shift beats 12-8-22-14 at the same friction", () => {
  const [S1, P1, S2, P2, N] = [19, 37, 23, 38, 4], k = SR.kOf(S1, P1, S2, P2);
  assert.ok(Math.abs(1 / SR.ratioOf(k, FW) - 167.38) < 0.01);
  assert.strictEqual((2 * (S1 + P1)) % N, 0, "planets assemble evenly spaced");
  const oiled = SR.bestShifts(S1, P1, S2, P2, FW, 0.04, false, N), mu1 = SR.bestShifts(S1, P1, S2, P2, FW, 0.1, false, N);
  assert.ok(oiled && oiled.fw > 0.92, "oiled forward " + (oiled && oiled.fw));
  assert.ok(mu1 && mu1.fw > 0.83, "forward at mu 0.1 " + (mu1 && mu1.fw));
  const e = SR.meshEtas(12, 8, 22, 14, 0.04);
  assert.ok(oiled.fw > SR.flow(SR.kOf(12, 8, 22, 14), FW, e).eff + 0.2);
});

test("every best shift keeps planets apart and tips thick enough", () => {
  for (const [S1, P1, S2, P2, N] of [[12, 39, 21, 40, 3], [19, 37, 23, 38, 4], [11, 37, 16, 31, 3], [20, 20, 20, 19, 4]]) {
    const b = SR.bestShifts(S1, P1, S2, P2, FW, 0.1, false, N);
    if (!b) continue;
    const sh = SR.shiftSet(S1, P1, S2, P2, b.x, false, N);
    assert.deepStrictEqual(sh.problems, [], [S1, P1, S2, P2].join("-"));
    for (const key of ["s1", "p1", "r1", "p2", "r2"]) assert.ok(Math.abs(sh.x[key]) <= SR.MAX_SHIFT + 1e-9);
  }
});
