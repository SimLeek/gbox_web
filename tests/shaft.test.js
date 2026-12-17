/* the input shaft profile in sun 1 (split_ring/split_ring_shaft.js) and its page wiring */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SS = require("../split_ring/split_ring_shaft.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

test("shaft: hub face levers match the closed forms", () => {
  /* one flat at x = a on radius r: c^2 / 2 each way, c the half chord */
  const r = 4, a = 3, c2 = r * r - a * a;
  assert.ok(Math.abs(SS.lever(SS.outline("d", 2 * r, r - a)) - c2 / 2) < 0.15);
  /* hex across flats s: 6 faces, half side s / (2 sqrt 3), each half (half side)^2 / 2 */
  const s = 8, half = s / (2 * Math.sqrt(3));
  assert.ok(Math.abs(SS.lever(SS.outline("hex", s, 0)) - 6 * half * half / 2) < 1e-3);
  /* a round shaft has no face to push on */
  assert.ok(SS.lever(SS.outline("round", 8, 0)) < 0.15);
  /* torque scales with depth and pressure */
  assert.ok(Math.abs(SS.capacity("hex", 8, 0, 20, 50e6) - 2 * SS.capacity("hex", 8, 0, 10, 50e6)) < 1e-6);
});

test("shaft: every profile's outline stays within its size, roots inside", () => {
  for (const k of Object.keys(SS.PROFILES)) {
    const P = SS.PROFILES[k], det = P.auto ? P.auto(10) : 0, o = SS.outline(k, 10, det);
    const rOut = SS.radiusOf(o), root = SS.rootOf(o);
    assert.ok(root > 0 && root <= rOut, k);
    if (k === "hex") assert.ok(Math.abs(rOut - 10 / Math.sqrt(3)) < 1e-9);
    else if (k === "square") assert.ok(Math.abs(rOut - 10 / Math.SQRT2) < 1e-9);
    else assert.ok(Math.abs(rOut - 5) < 1e-6, k);
  }
});

test("shaft: auto pick goes by ratio and speed, the allowed list and the target", () => {
  const g = {Tin: 0.5, target: 1.5, yield: 50e6, ratio: 30, rpm: 1000, sunRoot: 9, wall: 2, depth: 8};
  assert.strictEqual(SS.design(g).kind, "d", "high ratio, slow: simplest first");
  assert.strictEqual(SS.design(Object.assign({}, g, {ratio: 10})).kind, "trilobe", "low ratio: self-centering first");
  assert.strictEqual(SS.design(Object.assign({}, g, {rpm: 5000})).kind, "trilobe", "fast: self-centering first");
  assert.strictEqual(SS.design(Object.assign({}, g, {allowed: ["hex", "knurled"]})).kind, "hex");
  const r = SS.design(g);
  assert.ok(r.sf >= 1.5 && r.problems.length === 0);
  assert.ok(r.rOut <= g.sunRoot - g.wall);
  /* a smaller size would miss the target */
  const smaller = SS.SIZES.filter(s => s < r.size).pop();
  assert.ok(SS.capacity("d", smaller, SS.PROFILES.d.auto(smaller), 8, 50e6) / 0.5 < 1.5);
  /* too much torque: red-bar problem */
  assert.match(SS.design(Object.assign({}, g, {Tin: 500})).problems.join(" "), /SF .* < 1\.5; no allowed profile reaches it/);
  /* a locked size too big for sun 1 */
  assert.match(SS.design(Object.assign({}, g, {kind: "hex", size: 16})).problems.join(" "), /sun 1 takes 14 mm max with a 2 mm wall/);
});

test("shaft: knurl hole is round at the root; other holes grow by the fit", () => {
  const k = SS.design({Tin: 0.1, target: 1.5, yield: 50e6, ratio: 30, rpm: 0, sunRoot: 9, wall: 2, depth: 8, kind: "knurled", size: 6});
  const h = SS.hole(k, 0);
  assert.ok(Math.abs(SS.radiusOf(h) - k.rRoot) < 1e-9 && Math.abs(SS.rootOf(h) - k.rRoot) < 0.01);
  const d = SS.design({Tin: 0.1, target: 1.5, yield: 50e6, ratio: 30, rpm: 0, sunRoot: 9, wall: 2, depth: 8, kind: "d", size: 6});
  assert.ok(Math.abs(SS.radiusOf(SS.hole(d, 0.2)) - 3.1) < 1e-9);
});

test("page: sun 1 input gets an auto shaft; locks and the allowed list steer it", () => {
  let {ctx, els} = load(PAGE);
  let S = ctx.splitRing.strength();
  assert.ok(S.params.drive.inp === "s1" && S.shaft, "default drive is sun 1 in");
  assert.ok(!els.shaftbox.hidden);
  assert.strictEqual(els.shp.value, S.shaft.kind);
  assert.ok(S.shaft.sf >= S.params.target);
  assert.match(els.holemsg.innerHTML, /Input shaft .* deep: holds .* SF/);
  /* untick the auto pick: the next allowed profile takes over */
  const first = S.shaft.kind;
  els["sha_" + first].checked = false; els["sha_" + first].fire("change");
  S = ctx.splitRing.strength();
  assert.notStrictEqual(S.shaft.kind, first);
  /* a locked profile stays, even when not allowed for auto */
  ({ctx, els} = load(PAGE, JSON.stringify({mv: 2, shp: "knurled", soft: {shp: true}, sha_knurled: false})));
  S = ctx.splitRing.strength();
  assert.strictEqual(S.shaft.kind, "knurled");
  assert.ok(S.shaft.pressed);
  /* a hole deeper than sun 1 allows: red bar */
  ({ctx, els} = load(PAGE, JSON.stringify({mv: 2, shz: "50", soft: {shz: true}})));
  ctx.splitRing.strength();
  assert.ok(!els.sizeerr.hidden);
  assert.match(els.sizeerr.textContent, /Shaft hole 50 mm deep reaches .* mm max/);
});

test("shaft: details stay coarser than the tool and suit the size", () => {
  const g = {Tin: 0.5, target: 1.5, yield: 50e6, ratio: 30, rpm: 1000, sunRoot: 9, wall: 2, depth: 8, tool: 0.4};
  const r = SS.design(g);
  assert.ok(r.detail >= SS.minDetail(r.kind, 0.4) && SS.suits(r.kind, r.size, r.detail));
  const sp = SS.design(Object.assign({}, g, {kind: "spline", tool: 1.5}));
  assert.ok(sp.detail >= 1.5 && sp.size / sp.detail - 1 >= 6, "a coarse end mill needs a coarse spline, so a bigger shaft");
  assert.match(SS.design(Object.assign({}, g, {kind: "d", size: 6, detail: 0.2})).problems.join(" "), /finer than the 0\.4 mm tool makes; 0\.4 mm min/);
  assert.match(SS.design(Object.assign({}, g, {kind: "d", size: 6, detail: 2})).problems.join(" "), /doesn't suit a 6 mm d shaft/);
});
