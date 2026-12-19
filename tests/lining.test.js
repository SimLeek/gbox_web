/* node --test tests/ : bore linings, line contact spreading, carrier plate material */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const M = require("../lib/materials.js");
const SR = require("../split_ring/split_ring_calc.js");
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), (msg || "") + " got " + a + " want " + b);
const base = extra => Object.assign({S1: 19, P1: 37, S2: 23, P2: 38, N: 4, sun2: false, drive: {inp: "s1", fix: "r1", out: "r2"},
  m1: 1.17, b: 8, t: 3, Tout: 5, rpm: 10000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG (Ultimaker)"), target: 1.5, carrier: "pin", housingH: 10, pin: 2}, extra || {});
const brass = t => ({mat: M.resolvePin("Brass C360"), t});

test("boreSpread: even spread at a full circle, matches a finite volume solve", () => {
  /* heat over the whole bore is the plain log resistance */
  const e = SR.boreSpread(1.1, 1.1, 10, 0.2, 0.2, Math.PI);
  close(e.peak, e.even, 1e-3); close(e.even, Math.log(10 / 1.1) / (2 * Math.PI * 0.2), 1e-12);
  /* polar finite volume solves (docs/carriers.md, Pin hot spot): no lining 6.994, brass-like lining 1.477 */
  close(SR.boreSpread(1.1, 1.1, 10, 0.2, 0.2, 0.1).peak, 6.994, 0.01);
  close(SR.boreSpread(1.1, 1.6, 10, 120, 0.2, 0.1).peak, 1.477, 0.01);
  /* a thicker or better conducting lining spreads it more */
  const p = (rL, kL) => SR.boreSpread(1.1, rL, 10, kL, 0.2, 0.1).peak;
  assert.ok(p(1.6, 120) < p(1.1, 0.2) && p(2.1, 120) < p(1.6, 120) && p(1.6, 390) < p(1.6, 16));
});

test("contactHalf: Hertz cylinder in a bore", () => {
  /* a = sqrt(4 w R / (pi E*)) with R = r1 r2 / (r2 - r1) */
  const a = SR.contactHalf(1000, 1e-3, 1.1e-3, 200e9, 0.3, 200e9, 0.3);
  const Es = 1 / (2 * (1 - 0.09) / 200e9), R = 1e-3 * 1.1e-3 / 0.1e-3;
  close(a, Math.sqrt(4 * 1000 * R / (Math.PI * Es)), 1e-12);
});

test("a lining moves the plastic out: rim, pressure, pin range", () => {
  const n = SR.analyse(base()), l = SR.analyse(base({lining: brass(0.5)}));
  close(l.carrier.rbo, l.carrier.rb + 0.5, 1e-12); close(n.carrier.rbo, n.carrier.rb, 1e-12);
  close(l.carrier.rf, n.carrier.rf, 1e-12);                       /* friction stays on the pin */
  assert.ok(l.carrier.press < n.carrier.press && l.carrier.mB1 < n.carrier.mB1);
  assert.ok(l.carrier.maxPin <= n.carrier.maxPin - 0.9);
  assert.equal(SR.liningOf({lining: brass(0)}), null);
});

test("linings and metal plates cool the pin hot spot", () => {
  const H = e => SR.analyse(base(e)).carrier.hot;
  const n = H(), l = H({lining: brass(0.5)}), al = H({plateMat: {k: 170}}), both = H({lining: brass(0.5), plateMat: {k: 170}});
  assert.ok(n.peakFactor >= 1 && l.peakFactor === 1 && l.lining === "Brass C360" && n.lining === null);
  assert.ok(n.spread > 2 && l.spread < 1.1, n.spread + " " + l.spread);
  assert.ok(l.temp < n.temp && al.temp < n.temp && both.temp < Math.min(l.temp, al.temp));
  close(al.kPlate, 170, 0); close(n.kPlate, n.kg, 0);
  assert.ok(n.contactDeg > 0 && n.contactDeg < 90);
});

test("page: carrier material under the pin overrides, lining in design", () => {
  const path = require("path"), {load} = require("./page_shim.js");
  const file = path.join(__dirname, "..", "split_ring_viewer.html"), html = require("../split_ring/split_ring_markup.js").html;
  const po = html.indexOf("<summary>Pin Material Overrides</summary>"), cm = html.indexOf('id="cmat"'), co = html.indexOf("<summary>Carrier Material Overrides</summary>");
  assert.ok(po > 0 && cm > po && co > cm);
  const pin = html.indexOf('id="pin"'), lin = html.indexOf('id="lin"'), lint = html.indexOf('id="lint"');
  assert.ok(lin > pin && lint > lin);
  const {ctx, els} = load(file);
  for (const [id, v] of [["s1", 19], ["p1", 37], ["s2", 23], ["p2", 38], ["n", 4]]) { els[id].value = String(v); els[id].fire("change"); }
  els.oil.checked = true; els.oil.fire("change");
  const hot = () => ctx.splitRing.strength().result.carrier.hot;
  /* every metal part starts as brass */
  assert.equal(els.pmat.value, "Brass C360"); assert.equal(els.cmat.value, "Brass C360"); assert.equal(els.lin.value, "Brass C360");
  assert.equal(hot().kPlate, 120); assert.equal(hot().lining, "Brass C360");
  assert.match(html, /Screws: ring 2 stuck, smallest metric size \(steel 8.8\) past target SF in shear and plastic bearing.<br>Needle bearings: Koyo HK ratings, life ISO 281 \(L10\), friction 0.003.<br>Not yet: impact, wear, screw pull-out, needle cup and lining press fit, oil churning, layer strength \(print flat\)\./);
  els.cmat.value = ""; els.lin.value = ""; els.lin.fire("change");
  const t0 = hot().temp;
  els.cmat.value = "Aluminum 6061-T6"; els.cmat.fire("change");
  assert.equal(hot().kPlate, 170); assert.ok(hot().temp < t0);
  els.cK.value = "50"; els.cK.fire("change"); assert.equal(hot().kPlate, 50);
  els.lin.value = "Brass C360"; els.lin.fire("change");
  const C = ctx.splitRing.strength().result.carrier;
  close(C.rbo - C.rb, 0.5, 1e-12); assert.equal(C.hot.lining, "Brass C360");
  assert.match(els.strength.innerHTML, /Brass C360 lining, 0.5 mm wall, plastic hole/);
  assert.match(els.strength.innerHTML, /lining spreads it/);
  const D = ctx.splitRing.design(); close(D.rbo - D.rb, 0.5, 1e-12);
  els.lint.value = "1"; els.lint.fire("change");
  const C2 = ctx.splitRing.strength().result.carrier; close(C2.rbo - C2.rb, 1, 1e-12);
  els.lin.value = ""; els.lin.fire("change");
  assert.equal(ctx.splitRing.strength().result.carrier.hot.lining, null);
  assert.match(els.strength.innerHTML, /heat starts on that line/);
});
