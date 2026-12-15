/* node --test tests/ : air drag, inertia, speed-up and braking times */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SR = require("../split_ring/split_ring_calc.js");
const M = require("../lib/materials.js");
const {load} = require("./page_shim.js");
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-12, Math.abs(b)), (msg || "") + " got " + a + " want " + b);

/* the 1/166 drive from the page search, 3 planets, PETG, needle bearings, oiled */
const fast = o => Object.assign({S1: 11, P1: 40, S2: 14, P2: 34, N: 3, sun2: true, carrier: "pin", bearing: "needle", drive: {inp: "s1", fix: "r1", out: "r2"},
  m1: 2.26, b: 8, t: 3, Tout: 5, rpm: 10000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG"), target: 1.5}, o || {});

test("air drag of a disk: the free-disk formula, w^3 R^5 times Cm", () => {
  /* laminar: Re = 1000 x 0.05^2 / 1.5e-5 = 1.67e5, Cm = 3.87 / sqrt(Re) */
  const Re = 1000 * 0.0025 / 1.5e-5, P = 0.5 * 3.87 / Math.sqrt(Re) * 1.2 * 1e9 * Math.pow(0.05, 5);
  close(SR.windage(1000, 0.05), P, 1e-12);
  /* turbulent past Re 3e5: Cm = 0.146 / Re^0.2 */
  const Re2 = 1000 * 0.01 / 1.5e-5;
  close(SR.windage(1000, 0.1), 0.5 * 0.146 / Math.pow(Re2, 0.2) * 1.2 * 1e9 * 1e-5, 1e-12);
  assert.equal(SR.windage(0, 0.1), 0);
  assert.ok(SR.windage(1000, 0.1, 0.09) < SR.windage(1000, 0.1));  /* a ring has less face */
});

test("air drag is spin drag: it grows with size and speed, costs efficiency, never locks", () => {
  const a = SR.analyse(fast()), b = SR.analyse(fast({m1: 4.52}));
  assert.ok(a.eff.windW > 0.01 && a.eff.windW < 1, "wind " + a.eff.windW);
  assert.ok(b.eff.windW > 16 * a.eff.windW, "double size " + b.eff.windW + " vs " + a.eff.windW);
  assert.ok(a.eff.dragW >= a.eff.windW && !a.eff.lockFw);
  close(a.lossW, a.powerIn * (1 - a.eff.forward), 1e-6);
  assert.ok(SR.analyse(fast({rpm: 30000})).eff.windW > 15 * a.eff.windW);
});

test("inertia: parts at the motor add up, the output sees it times ratio^-2", () => {
  const r = SR.analyse(fast()), I = r.inertia;
  close(Object.values(I.parts).reduce((s, x) => s + x, 0), I.in, 1e-12);
  close(I.out, I.in / (r.ratio * r.ratio), 1e-12);
  /* the planets orbit and spin fast: they carry most of it */
  assert.ok(I.parts.planets > 0.5 * I.in);
  /* doubling module: mass x8 (face fixed? no: area x4), radius^2 x4 -> about x16 */
  const r2 = SR.analyse(fast({m1: 4.52}));
  assert.ok(r2.inertia.in > 12 * I.in && r2.inertia.in < 20 * I.in);
});

test("speed-up and braking: J w / T with no drag, a big rotor dominates, a load scales by ratio^2", () => {
  const r = SR.analyse(fast()), p = fast();
  const wm = 10000 * Math.PI / 30, m = SR.motion(r, p, {powerW: 50});
  const T = 50 / wm, Ju = r.inertia.in / r.eff.torquePart, Jd = r.inertia.in * r.eff.back;
  /* drag only slows the speed-up and only helps the brake */
  assert.ok(m.up > Ju * wm / T && m.down < Jd * wm / T);
  const noDrag = SR.motion(Object.assign({}, r, {eff: Object.assign({}, r.eff, {dragW: 0})}), p, {powerW: 50});
  close(noDrag.up, Ju * wm / T, 1e-9); close(noDrag.down, Jd * wm / T, 1e-9);
  /* the motor's own rotor, 1 kg cm^2, outweighs this gearbox */
  const big = SR.motion(r, p, {powerW: 50, rotorJ: 1e-4});
  assert.equal(big.top, "rotor"); assert.ok(big.up > m.up);
  /* a load of 1 kg m^2 at the output is 1 / ratio^2 at the motor */
  const L = SR.motion(r, p, {powerW: 50, loadJ: 1});
  close(L.parts.load, r.ratio * r.ratio, 1e-12);
  /* empty motor power: the power this design needs */
  close(SR.motion(r, p, {}).powerW, r.powerIn, 1e-12);
  /* a motor weaker than the drag at full speed never gets there */
  assert.equal(SR.motion(r, p, {powerW: 0.9 * r.eff.dragW}).up, Infinity);
});

test("page: shows inertia at the motor, what dominates it, and both times", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  const set = (id, v) => { els[id].value = v; els[id].fire("input"); els[id].fire("change"); };
  set("rpm", "10000 rpm"); set("brg", "needle"); els.tgt.value = "166.67"; els.sn.value = "3"; ctx.splitRing.search();
  const L = ctx.splitRing.results();
  for (let i = 0; i < L.length; i++) { ctx.splitRing.loadResult(i); const D = ctx.splitRing.design(); if ([D.S1, D.P1, D.S2, D.P2].join("-") === "11-40-14-34") break; }
  ctx.splitRing.refresh();
  let m = ctx.splitRing.motion();
  assert.ok(m && m.up > 0 && m.down > 0 && isFinite(m.up));
  assert.ok(/Inertia at motor/.test(els.strength.innerHTML) && /brake to 0 in/.test(els.strength.innerHTML));
  els.mj.value = "100"; els.mj.fire("change");  /* 100 kg cm^2 rotor */
  m = ctx.splitRing.motion();
  assert.equal(m.top, "rotor"); close(m.parts.rotor, 0.01, 1e-12);
  assert.ok(/rotor \d+%/.test(els.strength.innerHTML));
});
