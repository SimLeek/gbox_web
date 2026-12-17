/* node --test tests/ : spin drag vs lock, heat as the failure, needle bearings */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SR = require("../split_ring/split_ring_calc.js");
const M = require("../lib/materials.js");
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), (msg || "") + " got " + a + " want " + b);

/* the 1/166 drive from the page search, 3 planets, PETG */
const fast = o => Object.assign({S1: 11, P1: 40, S2: 14, P2: 34, N: 3, sun2: true, carrier: "pin", drive: {inp: "s1", fix: "r1", out: "r2"},
  m1: 2.26, b: 8, t: 3, Tout: 5, rpm: 10000, mu: 0.3, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG"), target: 1.5}, o || {});

test("spin drag slows the drive but never locks it", () => {
  const r = SR.analyse(fast());
  /* the planets flung onto their pins cost real power ... */
  assert.ok(r.eff.dragW > 1, "drag " + r.eff.dragW);
  /* ... but only torque-driven friction can lock it */
  assert.ok(!r.eff.lockFw && r.eff.torquePart > 0 && r.eff.forward > 0);
  close(r.lossW, r.powerIn * (1 - r.eff.forward), 1e-6);
  assert.ok(!r.checks.some(c => c.kind === "lock"));
  /* so the heat checks stay, and show it far too hot */
  const hot = r.checks.filter(c => c.kind === "heat");
  assert.ok(hot.length && Math.min(...hot.map(c => c.sf)) < 1);
});

test("a real lock is a failing check, so the sizer never stops on it", () => {
  const p = {S1: 8, P1: 13, S2: 15, P2: 24, N: 3, sun2: true, carrier: "pin", drive: {inp: "s1", fix: "r1", out: "r2"},
    m1: 3, b: 8, t: 3, Tout: 5, rpm: 1000, mu: 0.3, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG"), target: 1.5};
  const r = SR.analyse(p), L = r.checks.find(c => c.kind === "lock");
  assert.ok(r.eff.lockFw && L && L.sf < 1 && !r.checks.some(c => c.kind === "heat"));
  /* a locked drive's weakest point is the lock */
  assert.equal(r.worst, L);
  /* it only turns with a module so large that the pins are thin next to the gears,
   * and there it is far too hot: the sizer says both */
  const s = SR.size(p, {m1: false, b: true, t: false}, 1.5);
  assert.ok(s.result.gearUnreachable && s.result.locksSmall && s.result.worst.kind === "heat");
});

test("dry at 10,000 rpm: no size works and heat is why", () => {
  const s = SR.size(fast({m1: 1}), {m1: false, b: true, t: false}, 1.5);
  assert.ok(s.result.gearUnreachable, "unreachable");
  assert.equal(s.result.worst.kind, "heat");
  assert.ok(s.result.worst.temp > 76.2);
});

test("needle bearings: catalogue sizes, loss, checks and the hardened pin", () => {
  const p = fast({mu: 0.04, bearing: "needle", m1: 1.5, lining: {mat: M.resolvePin("Brass C360"), t: 0.5}});
  const r = SR.analyse(p), C = r.carrier, n = C.needle;
  assert.ok(n && SR.NEEDLES.some(x => x.name === n.name));
  /* pin = Fw, plastic hole = D; the lining is not used */
  close(C.d, n.Fw, 0); close(2 * C.rb, n.Fw, 1e-12); close(2 * C.rbo, n.D, 1e-12);
  assert.ok(n.C <= p.b);
  /* loss = N mu (Fw / 2) |w_planet| (P1 + P2) */
  const k = SR.kOf(11, 40, 14, 34), qw = 10000 * Math.PI / 30 / (k.s1 - k.r1);
  close(C.lossFw, 3 * SR.NEEDLE_MU * n.Fw / 2 * 1e-3 * Math.abs(qw) * (n.P[0] + n.P[1]), 1e-12);
  /* life ISO 281, exponent 10/3, at the planet's speed on the pin */
  close(n.rpm, Math.abs(qw) * 30 / Math.PI, 1e-12);
  close(n.L10, 1e6 / (60 * n.rpm) * Math.pow(n.Cr / Math.max(...n.P), 10 / 3), 1e-12);
  assert.ok(n.oiled && n.nlim === n.nO);
  const names = r.checks.filter(c => c.kind === "needle").map(c => c.name.replace(/^Needle bearing \S+: /, ""));
  assert.deepEqual(names, ["static load", "life", "speed"]);
  assert.ok(r.checks.some(c => c.name === "Planet on needle cup: bearing pressure"));
  assert.ok(r.checks.some(c => c.name === "Planet bore on needle bearing heat"));
  assert.ok(r.flags.some(f => /hardened steel pin/.test(f)));
  /* far less pin loss than plain bearings */
  const plain = SR.analyse(fast({mu: 0.04, m1: 1.5}));
  assert.ok(C.lossFw * 5 < plain.carrier.lossFw, C.lossFw + " vs " + plain.carrier.lossFw);
  /* a face too thin for any needle bearing is flagged */
  assert.ok(SR.analyse(fast({mu: 0.04, bearing: "needle", b: 5})).flags.some(f => /No needle bearing fits/.test(f)));
});

test("page: needle bearings in the panel and as tubes in the 3D model", () => {
  const {load} = require("./page_shim.js");
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  els.brg.value = "needle"; els.brg.fire("change");
  const S = ctx.splitRing.strength(), n = S.result.carrier.needle;
  assert.ok(n);
  assert.match(els.strength.innerHTML, new RegExp("2 x " + n.name + " needle bearings per planet"));
  assert.match(els.strength.innerHTML, /life [0-9.e+]+ h of 2000 h target/);
  assert.match(els.strength.innerHTML, /rpm of [0-9.]+ rpm limit \(oil\)/);
  assert.equal(ctx.splitRing.design().needle.name, n.name);
  els.life.value = "20000"; els.life.fire("change");
  assert.equal(ctx.splitRing.strength().result.carrier.needle.lifeH, 20000);
  els.brg.value = "plain"; els.brg.fire("change");
  assert.equal(ctx.splitRing.design().needle, null);
});
