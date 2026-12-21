/* node --test tests/ : the shared gear pair (lib/gear_pair.js), shaft bearings
 * (lib/shaft_bearings.js) and sizing pick (lib/sizing.js). A spur pair gives the
 * planetary page's sun / planet mesh numbers, since both use the same formulas. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const GP = require("../lib/gear_pair.js");
const SB = require("../lib/shaft_bearings.js");
const SZ = require("../lib/sizing.js");
const PL = require("../planetary/planetary_calc.js");
const GS = require("../lib/gear_strength.js");
const PS = require("../lib/profile_shift.js");
const MA = require("../lib/materials.js");

const petg = MA.resolve("PETG (Ultimaker)");
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-12) * Math.max(1, Math.abs(b));

test("spur pair shifts match the planetary sun / planet mesh", () => {
  for (const [S, P, xs, xp] of [[12, 12, 0.4, 0.5], [15, 24, 0.2, 0], [9, 30, 0.6, 0.3]]) {
    const pl = PL.shiftSet(S, P, {s: xs, p: xp}, 3), gp = GP.shiftSet(S, P, xs, xp);
    assert.ok(near(gp.aw, pl.aw) && near(gp.cdRatio, pl.cdRatio), S + "-" + P + " angle");
    assert.ok(near(gp.ha[0], pl.ha.s) && near(gp.ha[1], pl.ha.p), "tip shortening");
    assert.ok(near(gp.eps, pl.eps.s), "contact ratio");
    assert.ok(near(GP.meshEta(0.04, S, P, gp.g), PL.meshEtas(S, P, 0.04, pl).s), "mesh efficiency");
  }
});

test("opposite shifts (a bevel pair's) keep the 20 degree angle and full tips", () => {
  const sh = GP.shiftSet(14, 40, 0.3, -0.3);
  assert.ok(near(sh.aw, PS.ALPHA) && near(sh.cdRatio, 1) && sh.ha.every(h => h === 1));
  const best = GP.bestShift(14, 40, 0.04, true);
  assert.ok(best && near(best.x2, -best.x1));
  assert.ok(best.x1 >= PS.undercutX(14) - 1e-9, "the 14-tooth gear is not undercut");
  assert.ok(GP.validShifts(14, 40, 0.04, true).every(c => near(c.x2, -c.x1)));
  assert.equal(GP.shiftGrid(false).length, 121);
});

test("spur tooth checks are the planetary sun / planet checks for the same force", () => {
  const base = {S: 12, P: 12, N: 3, m: 1.5, b: 8, t: 3, drive: PL.HOUSED_DRIVE, Tout: 2, rpm: 200, mu: 0.04, gearMat: petg, target: 1.5, shift: {s: 0.4, p: 0.5}};
  const r = PL.analyse(base), F = r.Ft.s;
  const out = GP.toothChecks({Ft: F, Kv: r.Kv.s, b: 8e-3, m: 1.5e-3, z1: 12, z2: 12, mat1: petg, mat2: petg, names: ["Sun", "Planet"], mesh: "Sun / planet"});
  const sun = r.checks.find(c => c.name === "Sun / planet mesh: sun bending"), surf = r.checks.find(c => c.name === "Sun / planet mesh: surface");
  assert.ok(near(out.checks[0].stress, sun.stress), "sun bending");
  assert.ok(near(out.checks[2].stress, surf.stress), "surface");
  assert.equal(out.checks[2].name, "Sun / planet mesh: surface");
  const rev = GP.toothChecks({Ft: F, Kv: 1, b: 8e-3, m: 1.5e-3, z1: 12, z2: 12, mat1: petg, reversed: [false, true]});
  assert.ok(near(rev.checks[1].allow, petg.bendAllow * GS.REVERSED_BEND), "an idler's teeth bend both ways");
});

test("tool floor: the smallest module grows with the tool, and the made mesh keeps its contact", () => {
  const sh = GP.shiftSet(16, 32, 0.2, -0.2);
  const m4 = GP.smallestModule(16, 32, sh, "print", 0.4), m2 = GP.smallestModule(16, 32, sh, "print", 0.2);
  assert.ok(m4 > 0 && near(m4, 2 * m2, 1e-9), m4 + " vs " + m2);
  const made = GP.madeMesh(16, 32, m4 * 1.01, sh, {method: "print", tool: 0.4});
  assert.ok(made.cr.ea >= PS.MIN_CONTACT, "contact as printed " + made.cr.ea);
  assert.equal(GP.madeMesh(16, 32, 1, sh, {method: "print", tool: 0}), null);
});

test("spur forces: tangential at the working pitch radius, separating by the working angle", () => {
  const sh = GP.shiftSet(20, 40, 0.5, 0.5), f = GP.spurForces(2, 20, 1, sh);
  assert.ok(near(f.Ft, 2 / (0.01 * sh.cdRatio)) && near(f.Fr, f.Ft * Math.tan(sh.aw)));
});

test("shaft bearings: an overhung load and a tipping thrust, by hand", () => {
  /* 100 N across at s = 0, bearings at 10 and 30 mm: R2 = 100 x 10 / 20 = 50 N (same way),
   * R1 = -150 N */
  const r = SB.reactions([{s: 0, Fu: 100}], 0.01, 0.03);
  assert.ok(near(r.R1[0], -150) && near(r.R2[0], 50));
  /* forces and moments sum to zero */
  const loads = [{s: 0, Fu: 30, Fv: -80, Fs: 40, ru: 0.012}], b = SB.reactions(loads, 0.005, 0.025);
  assert.ok(near(30 + b.R1[0] + b.R2[0], 0, 1e-9) && near(-80 + b.R1[1] + b.R2[1], 0, 1e-9));
  assert.ok(near(-0.012 * 40 + 0.005 * b.R1[0] + 0.025 * b.R2[0], 0, 1e-9), "moment in u, thrust at its radius");
  assert.equal(b.axial, 40);
  assert.ok(near(SB.pressure(100, 0.01, 0.005), 2e6));
  assert.ok(near(SB.thrustTorque(0.1, 10, 0, 0.003), 0.1 * 10 * 2 / 3 * 0.003), "a full disk: 2/3 of the radius");
  assert.throws(() => SB.reactions(loads, 0.01, 0.01));
});

test("sizing pick: passing and fitting, within the band, the smallest box", () => {
  const c = (ok, eff, vol, sf) => ({ok, result: {eff: {forward: eff}, vol, checks: [{sf: sf || 2, kind: "bend"}]}});
  const cands = [c(true, 0.95, 10), c(true, 0.947, 5), c(true, 0.93, 1), c(false, 0.99, 0.5, 0.9)];
  const vol = r => r.vol;
  assert.equal(SZ.pick(cands, null, vol, vol), cands[1], "0.947 is within 0.5% of 0.95 and smaller");
  assert.equal(SZ.pick(cands, x => x.result.vol < 6, vol, vol), cands[1]);
  assert.equal(SZ.pick([c(false, 0.9, 3, 0.8), c(false, 0.9, 2, 0.9)], null, vol, vol).result.vol, 2, "none pass: the closest");
  assert.equal(SZ.EFF_BAND, PL.EFF_BAND);
  assert.ok(!("FACES_MM" in SZ) && !("FACES_MM" in PL), "no list of face widths");
});

test("sizing: an unlocked size is searched on a continuous range, landing between any grid points", () => {
  /* passing everywhere, one efficiency, volume least at 7.3: the pick finds it to under 2% */
  let calls = 0;
  const sizeAt = x => { calls++; return {ok: true, result: {eff: {forward: 0.9}, vol: (Math.log(x / 7.3)) ** 2, checks: [{sf: 2, kind: "bend"}]}}; };
  const vol = r => r.vol, best = SZ.searchSize(sizeAt, 1, 1000, c => SZ.pick(c, null, vol, vol));
  assert.ok(Math.abs(best.x / 7.3 - 1) < 0.02, "x " + best.x);
  assert.equal(calls, SZ.GRID + 2 * SZ.REFINE);
  /* the range ends count: a size best at the bottom (0.5) or top (3000) of its range */
  for (const end of [0.5, 3000]) {
    const at = x => ({ok: true, result: {eff: {forward: 0.9}, vol: Math.abs(Math.log(x / end)), checks: [{sf: 2, kind: "bend"}]}});
    assert.ok(Math.abs(SZ.searchSize(at, 0.5, 3000, c => SZ.pick(c, null, vol, vol)).x / end - 1) < 1e-9, "end " + end);
  }
});
