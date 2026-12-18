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
  /* a speed-up max it cannot meet shows as too slow */
  els.tmax.value = "0.0001"; els.tmax.fire("change");
  assert.ok(/too slow/.test(els.strength.innerHTML));
  els.tmax.value = ""; els.tmax.fire("change");
  assert.ok(!/Speed-up time/.test(els.strength.innerHTML));
});

test("oil churning: Changenet-Velex regimes, grows with bath depth and speed, film only = none", () => {
  /* regime 1 by hand: 40 mm gear, 8 mm face, half dipped, 300 rad/s, 32 cSt */
  const w = 300, Rp = 0.02, Ra = 0.021, b = 0.008, h = 0.021, V0 = 1e-4, nu = 32e-6;
  const th = Math.acos(1 - h / Ra), Sm = 2 * Ra * Ra * (th - Math.sin(th) * Math.cos(th)) + 2 * th * Ra * b;
  const Dp = 0.04, Fr = w * w * Rp / 9.81, Re = w * Rp * Rp / nu;
  assert.ok(w * Rp * b / nu < 6000);
  const Cm = 1.366 * Math.pow(h / Dp, 0.45) * Math.pow(V0 / (Dp * Dp * Dp), 0.1) * Math.pow(Fr, -0.6) * Math.pow(Re, -0.21);
  close(SR.churn(w, Rp, Ra, b, h, V0, nu), 0.5 * 870 * w * w * w * Rp * Rp * Rp * Sm * Cm, 1e-12);
  /* regime 2 past Re_c 9000, and continuous through the blend */
  const w2 = 2000, Rec = w2 * Rp * b / nu; assert.ok(Rec > 9000);
  const Fr2 = w2 * w2 * Rp / 9.81, C2 = 3.644 * Math.pow(h / Dp, 0.1) * Math.pow(V0 / (Dp * Dp * Dp), -0.35) * Math.pow(Fr2, -0.88) * Math.pow(b / Dp, 0.85);
  close(SR.churn(w2, Rp, Ra, b, h, V0, nu), 0.5 * 870 * w2 * w2 * w2 * Rp * Rp * Rp * Sm * C2, 1e-12);
  const at = x => SR.churn(x * nu / (Rp * b), Rp, Ra, b, h, V0, nu);
  close(at(6000 - 1e-6), at(6000 + 1e-6), 1e-6); close(at(9000 - 1e-6), at(9000 + 1e-6), 1e-6);
  assert.equal(SR.churn(w, Rp, Ra, b, 0, V0, nu), 0);
  /* in the gearbox */
  const r0 = SR.analyse(fast()), r1 = SR.analyse(fast({oilLevel: 0.2})), r2 = SR.analyse(fast({oilLevel: 0.4}));
  assert.equal(r0.eff.churnW, 0);
  assert.ok(r1.eff.churnW > 0.5 && r2.eff.churnW > 2 * r1.eff.churnW, r1.eff.churnW + " " + r2.eff.churnW);
  assert.ok(r1.eff.forward < r0.eff.forward && !r1.eff.lockFw);
  close(r1.lossW, r1.powerIn * (1 - r1.eff.forward), 1e-6);
  assert.ok(SR.analyse(fast({oilLevel: 0.2, rpm: 1000})).eff.churnW < 0.1 * r1.eff.churnW);
});

test("smallest module: sizing and Max efficiency stay at or above it, both stages", () => {
  const p = fast({oilLevel: 0.25}), lock = {m1: false, b: false, t: false};
  const free = SR.optimize(p, lock, 1.5);   /* 0.89 mm: faces stop at 2x the sun, so the floor is 1 mm */
  assert.ok(free.found && Math.min(free.params.m1, free.result.m2) < 1, "free pick " + free.params.m1);
  const q = Object.assign({}, p, {minModule: 1}), o = SR.optimize(q, lock, 1.5);
  assert.ok(o.found && Math.min(o.params.m1, o.result.m2) > 1 - 1e-9, "floored pick " + o.params.m1 + " " + o.result.m2);
  assert.ok(o.result.eff.forward <= free.result.eff.forward + 1e-9);
  const s = SR.size(Object.assign({}, q, {Tout: 0.05}), {m1: false, b: true, t: false}, 1.5);
  assert.ok(Math.min(s.params.m1, s.result.m2) > 1 - 1e-9);
  /* a typed module under the floor is flagged */
  const r = SR.analyse(Object.assign({}, q, {m1: 0.6}));
  assert.ok(r.flags.some(x => /smallest printable/.test(x)));
});

test("speed-up limits: a check that passes only inside min and max", () => {
  const p = fast({motor: {powerW: 50}}), r0 = SR.analyse(p), t = SR.motion(r0, p, p.motor).up;
  const chk = q => SR.analyse(Object.assign({}, p, q)).checks.find(c => c.kind === "time");
  assert.equal(chk({}), undefined);
  assert.ok(chk({speedUp: {max: 2 * t}}).sf >= 1.5 && !chk({speedUp: {max: 2 * t}}).slow);
  const slow = chk({speedUp: {max: t / 2}}); assert.ok(slow.slow && slow.sf < 1.5);
  const fastc = chk({speedUp: {min: 2 * t}}); assert.ok(fastc.fast && fastc.sf < 1.5);
  /* Max efficiency keeps to a max: the pick speeds up in time */
  const lock = {m1: false, b: false, t: false}, q = Object.assign({}, p, {speedUp: {max: 0.6 * t}});
  const o = SR.optimize(q, lock, 1.5);
  if (o.found) assert.ok(SR.motion(o.result, o.params, o.params.motor).up <= 0.6 * t + 1e-9);
  /* and a min (momentum): the pick is at least that slow */
  const qm = Object.assign({}, p, {speedUp: {min: 1.5 * t}}), om = SR.optimize(qm, lock, 1.5);
  assert.ok(om.found, "momentum pick found");
  assert.ok(SR.motion(om.result, om.params, om.params.motor).up >= 1.5 * t - 1e-9);
});

test("oil churning: an annulus wets only its faces outside the inner radius", () => {
  const w = 300, Rp = 0.03, Ra = 0.032, b = 0.008, h = 0.02, V0 = 2e-4, nu = 32e-6;
  const disk = SR.churn(w, Rp, Ra, b, h, V0, nu);
  /* inner circle above the oil: the same as the disk */
  close(SR.churn(w, Rp, Ra, b, h, V0, nu, Ra - h - 0.001), disk, 1e-12);
  /* inner circle dipping: less wetted face, less loss */
  const ring = SR.churn(w, Rp, Ra, b, h, V0, nu, 0.02);
  assert.ok(ring < disk && ring > 0, ring + " vs " + disk);
});
