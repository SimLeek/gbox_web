/* node --test tests/ : pin materials, the pin hot spot, the sun 2 holder, page text */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const M = require("../lib/materials.js");
const SR = require("../split_ring/split_ring_calc.js");
const {load} = require("./page_shim.js");
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), (msg || "") + " got " + a + " want " + b);
const MPa = 1e6;
const base = (S1, P1, S2, P2, m1, extra) => Object.assign({S1, P1, S2, P2, N: 4, sun2: false, drive: {inp: "s1", fix: "r1", out: "r2"},
  m1, b: 8, t: 3, Tout: 5, rpm: 1000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG (Ultimaker)"), target: 1.5, carrier: "pin", housingH: 10}, extra || {});

test("pin materials: sourced yield and conductivity, overrides", () => {
  const want = {"Steel S235": [200, 49], "Stainless 304": [230, 16], "Brass C360": [140, 120], "Copper C110": [260, 390], "Aluminum 6061-T6": [270, 170]};
  for (const n in want) { const r = M.resolvePin(n); close(r.yield, want[n][0] * MPa, 1e-12, n); assert.equal(r.k, want[n][1]); }
  assert.equal(M.resolvePin("nope").name, "Brass C360"); assert.equal(M.DEFAULT_METAL, "Brass C360");
  const o = M.resolvePin("Brass C360", {yield: 300 * MPa, k: null});
  close(o.yield, 300 * MPa, 1e-12); assert.equal(o.k, 120);
  for (const n in M.MATERIALS) { const r = M.resolve(n); assert.ok(r.cnc ? r.k > 100 : r.k > 0.1 && r.k < 0.3, n); }
  assert.equal(M.resolve("PETG (Ultimaker)", {k: 0.3}).k, 0.3);
});

test("the pin check and sizing use the pin material, not the gear material", () => {
  const p = base(19, 37, 23, 38, 1.17, {pin: 3});
  const st = SR.analyse(Object.assign({}, p, {pinMat: M.resolvePin("Steel S235")})), br = SR.analyse(Object.assign({}, p, {pinMat: M.resolvePin("Brass C360")}));
  assert.equal(SR.analyse(p).checks.find(c => c.kind === "pin").name, "Carrier pin bending (Brass C360)");
  const cs = st.checks.find(c => c.kind === "pin"), cb = br.checks.find(c => c.kind === "pin");
  assert.equal(cs.name, "Carrier pin bending (Steel S235)"); assert.equal(cb.name, "Carrier pin bending (Brass C360)");
  close(cs.stress, cb.stress, 1e-12); close(cb.allow, 140 * MPa, 1e-12); close(cs.sf / cb.sf, 200 / 140, 1e-9);
  /* same gear checks either way */
  close(st.checks.find(c => c.kind === "bearing").sf, br.checks.find(c => c.kind === "bearing").sf, 1e-12);
  /* auto size: a weaker pin needs the same or a bigger diameter */
  const a = SR.analyse(base(19, 37, 23, 38, 1.17, {pinMat: M.resolvePin("Steel S235")})), b = SR.analyse(base(19, 37, 23, 38, 1.17, {pinMat: M.resolvePin("Brass C360")}));
  assert.ok(b.carrier.d >= a.carrier.d && b.carrier.minPin >= a.carrier.minPin);
});

test("pin hot spot: heat balance, metals and plates move it the right way", () => {
  const p = base(19, 37, 23, 38, 1.17, {pin: 3});
  const r = SR.analyse(p), H = r.carrier.hot, c = r.checks.find(x => x.name === "Planet bore on pin heat");
  assert.ok(H && c && c.kind === "heat");
  /* the bore node: heat out by the pin + heat into the planet = the bearing heat */
  const x = H.even, y = H.root - 25 - r.housingRise;
  assert.ok(H.temp - 25 - r.housingRise >= x, "the peak load's share only adds");
  close(x / H.Ra + (x - y) / H.Rg, H.Pb, 1e-9);
  close(H.Pb, r.carrier.lossFw / 4, 1e-12);
  assert.ok(H.temp > 25 + r.housingRise && H.pinShare > 0 && H.pinShare < 1);
  close(c.sf, (76.2 - 25) / (H.temp - 25), 1e-9);
  /* better conducting pins and metal plates cool it; stainless warms it */
  const T = extra => SR.analyse(Object.assign({}, p, extra)).carrier.hot.temp;
  assert.ok(T({pinMat: M.resolvePin("Copper C110")}) < H.temp);
  assert.ok(T({pinMat: M.resolvePin("Stainless 304")}) > H.temp);
  assert.ok(T({plateK: 170}) < H.temp);
  /* a dry or mid plate carrier has no pin hot spot check */
  assert.ok(!SR.analyse(Object.assign({}, p, {carrier: "mid"})).checks.some(q => q.name === "Planet bore on pin heat"));
});

test("sun 2 holder: pin from sun 1, sun 2 speed on it, bore weakens the suns by K_B", () => {
  const p = base(19, 37, 23, 38, 1.17, {sun2: true, pin: 3});
  const r = SR.analyse(p), H = r.sunHold;
  assert.ok(H && H.d <= 3 && SR.PIN_SIZES.includes(H.d));
  const k = SR.kOf(19, 37, 23, 38), qw = 1000 * Math.PI / 30 / (k.s1 - k.r1);
  close(H.relRpm, (k.s2 - k.s1) * qw * 30 / Math.PI, 1e-12);
  assert.ok(H.capR > H.rb && H.capT === SR.plateThicknessOf(1.17));
  /* K_B on sun bending where the bore leaves under 1.2 tooth depths */
  for (const [nm, kb] of [[": sun 1 bending", H.kb1], [": sun 2 bending", H.kb2]]) {
    const c = r.checks.find(q => q.name.indexOf(nm) >= 0);
    if (!c) continue;          /* sun 2 carries no load in this drive */
    if (kb > 1) close(c.kb, kb, 1e-12); else assert.ok(!c.kb);
  }
  assert.ok(H.ok);
  /* a small sun 2 with a thin rim gets K_B on its bending */
  const q = SR.analyse(base(12, 8, 22, 14, 3.827, {sun2: true, pin: 6, drive: {inp: "s1", fix: "r1", out: "s2"}}));
  assert.ok(q.sunHold && q.sunHold.d <= 6);
  const qs = q.checks.find(c => c.name.indexOf(": sun 1 bending") >= 0);
  if (q.sunHold.kb1 > 1) close(qs.kb, q.sunHold.kb1, 1e-12);
  /* no sun 2, no holder */
  assert.equal(SR.analyse(Object.assign({}, p, {sun2: false})).sunHold, null);
});

test("page: trimmed text, gear and pin materials, actual torque out", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "split_ring_viewer.html"), "utf8");
  assert.ok(!/Units OK/.test(html) && !/kept, &#x1F513; sized/.test(html));
  assert.ok(!/designs x drives/.test(html) && !/% eff, within 2%/.test(html));
  assert.match(html, />Gear material<select id="gmat">/);
  assert.match(html, /<summary>Gear Material Overrides<\/summary>/);
  const tip = html.indexOf(">Tip load<"), pm = html.indexOf('id="pmat"'), po = html.indexOf("<summary>Pin Material Overrides</summary>");
  assert.ok(tip > 0 && pm > tip && po > pm, "pin material under tip load, overrides under it");
  assert.match(html, /title="Ensure stage 2 has a sun gear"/);
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  /* the default design dry: the pins' friction beats its 6% mesh, at every size */
  els.oil.checked = false; els.oil.fire("change");
  let S = ctx.splitRing.strength();
  assert.match(els.strength.innerHTML, /<span class="tip"[^>]*>Torque in \/ out<\/span><\/span><span>[^<]+ \/ /);
  assert.ok(!/Actual torque out/.test(els.strength.innerHTML), "out is already the actual torque");
  assert.ok(S.result.gearUnreachable && S.result.locksSmall);
  assert.match(els.sizemsg.textContent, /^Locks when small, too hot when big: .* reaches ([0-9.]+|over 1000) \u00b0C at best, limit 76.2 \u00b0C/);
  /* with the module locked at 3 mm it cannot turn: torque out is 0 */
  els.m1.value = "3 mm"; els.m1.fire("change");
  S = ctx.splitRing.strength();
  assert.ok(S.result.eff.lockFw);
  assert.match(els.strength.innerHTML, /Torque in \/ out<\/span><\/span><span>[^<]+ \/ <span class="bad">0, locks/);
  for (const [id, v] of [["s1", 19], ["p1", 37], ["s2", 23], ["p2", 38], ["n", 4]]) { els[id].value = String(v); els[id].fire("change"); }
  els.oil.checked = true; els.oil.fire("change");
  S = ctx.splitRing.strength();
  assert.match(els.strength.innerHTML, /Torque in \/ out<\/span><\/span><span>[0-9.]+ Nm \/ [0-9.]+ Nm/);
  const A = S.result, ratio = Math.abs(A.ratio);
  assert.ok(Math.abs(A.torqueOut - A.torqueIn / ratio * A.eff.forward) < 1e-6 * A.torqueOut, "out = in x ratio x efficiency");
  assert.match(els.strength.innerHTML, /Planet bore on pin heat/);
  assert.match(els.strength.innerHTML, /Sun 2 pin/);
  els.pmat.value = "Copper C110"; els.pmat.fire("change");
  S = ctx.splitRing.strength();
  assert.equal(S.result.checks.find(c => c.kind === "pin").name, "Carrier pin bending (Copper C110)");
  els.pY.value = "500 MPa"; els.pY.fire("change");
  close(ctx.splitRing.strength().result.checks.find(c => c.kind === "pin").allow, 500 * MPa, 1e-9);
  assert.ok(ctx.splitRing.design().sunPin > 0);
});
