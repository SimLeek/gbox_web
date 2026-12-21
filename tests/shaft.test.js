/* the input shaft profile in sun 1 (lib/input_shaft.js) and its page wiring */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SS = require("../lib/input_shaft.js");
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
  const g = {Tin: 0.2, target: 1.5, yield: 50e6, ratio: 30, rpm: 1000, hubRoot: 9, wall: 2, depth: 8, hubName: "sun 1"};
  assert.strictEqual(SS.design(g).kind, "d", "high ratio, slow: simplest first");
  /* at 1.2 N*m a D big enough to hold it bursts the hub, so double D takes over */
  assert.strictEqual(SS.design(Object.assign({}, g, {Tin: 1.2})).kind, "dd");
  assert.strictEqual(SS.design(Object.assign({}, g, {ratio: 10})).kind, "trilobe", "low ratio: self-centering first");
  assert.strictEqual(SS.design(Object.assign({}, g, {rpm: 5000})).kind, "trilobe", "fast: self-centering first");
  assert.strictEqual(SS.design(Object.assign({}, g, {allowed: ["hex", "knurled"]})).kind, "hex");
  const r = SS.design(g);
  assert.ok(r.sf >= 1.5 && r.problems.length === 0);
  assert.ok(r.rOut <= g.hubRoot - g.wall);
  /* solved, not from a list: one 0.01 mm step smaller misses the target */
  assert.ok(Math.abs(r.size * 100 - Math.round(r.size * 100)) < 1e-9 && !SS.STOCK_SIZES.includes(r.size), "solved size " + r.size);
  assert.ok(SS.design(Object.assign({}, g, {kind: "d", size: +(r.size - SS.SIZE_STEP).toFixed(2)})).sf < 1.5);
  /* stock sizes only when asked: a bought rod, never smaller than the solved size */
  const stock = SS.design(Object.assign({}, g, {stock: true}));
  assert.ok(SS.STOCK_SIZES.includes(stock.size) && stock.size >= r.size && stock.sf >= 1.5);
  /* the room sets no list's top: a big hub takes a shaft over 30 mm */
  const big = SS.design(Object.assign({}, g, {Tin: 2000, hubRoot: 60, depth: 60}));
  assert.ok(big.size > 30 && big.problems.length === 0, big.size + " " + big.problems.join(" "));
  /* too much torque: red-bar problem */
  assert.match(SS.design(Object.assign({}, g, {Tin: 500})).problems.join(" "), /SF .* < 1\.5; no allowed profile reaches it/);
  /* a locked size too big for sun 1 */
  assert.match(SS.design(Object.assign({}, g, {kind: "hex", size: 16})).problems.join(" "), /sun 1 takes 14 mm max with a 2 mm wall/);
});

test("shaft: knurl hole is round at the root; other holes grow by the fit", () => {
  const k = SS.design({Tin: 0.1, target: 1.5, yield: 50e6, ratio: 30, rpm: 0, hubRoot: 9, wall: 2, depth: 8, kind: "knurled", size: 6});
  const h = SS.hole(k, 0);
  assert.ok(Math.abs(SS.radiusOf(h) - k.rRoot) < 1e-9 && Math.abs(SS.rootOf(h) - k.rRoot) < 0.01);
  const d = SS.design({Tin: 0.1, target: 1.5, yield: 50e6, ratio: 30, rpm: 0, hubRoot: 9, wall: 2, depth: 8, kind: "d", size: 6});
  assert.ok(Math.abs(SS.radiusOf(SS.hole(d, 0.2)) - 3.1) < 1e-5);
});

test("shaft: round arcs carry no torque, so a D's lever is the flat's half chord squared over 2", () => {
  /* D 5 mm, flat 0.5 mm deep: the flat is 2 mm from the center, half chord 1.5 mm */
  assert.ok(Math.abs(SS.lever(SS.outline("d", 5, 0.5)) - 1.5 * 1.5 / 2) < 1e-9);
  assert.ok(Math.abs(SS.lever(SS.outline("dd", 5, 0.5)) - 1.5 * 1.5) < 1e-9);
  assert.strictEqual(SS.lever(SS.outline("round", 5, 0)), 0);
  /* so the hub sees the flats only, D and double D the same at 1 N*m, 8 mm deep */
  const d = SS.burst("d", 5, 0.5, 8, 1, 9, 50e6), dd = SS.burst("dd", 5, 0.5, 8, 1, 9, 50e6);
  assert.ok(Math.abs(d.stress / dd.stress - 1) < 1e-6 && d.stress < 25e6, d.stress + " " + dd.stress);
});

/* distance from point p to the closed outline pts, mm */
function gap(p, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

test("shaft: the hole is a true offset, every point fit / 2 off the shaft, flats stay flat", () => {
  const base = {Tin: 0.1, target: 1.5, yield: 50e6, ratio: 30, rpm: 0, hubRoot: 9, wall: 2, depth: 8};
  for (const kind of ["d", "dd", "hex", "square", "ptrilobe", "spline"]) {
    const s = SS.design(Object.assign({}, base, {kind, size: 6})), h = SS.hole(s, 0.2);
    let area = 0;
    for (let i = 0; i < h.length; i++) { const [x0, y0] = h[i], [x1, y1] = h[(i + 1) % h.length]; area += x0 * y1 - x1 * y0; }
    assert.ok(area > 0, kind + " counter-clockwise");
    for (const p of h) assert.ok(Math.abs(gap(p, s.outline) - 0.1) < 1e-3, kind + " " + gap(p, s.outline));
  }
  /* hex 6 mm across flats: the hole is 6.2 mm across flats */
  const hex = SS.hole(SS.design(Object.assign({}, base, {kind: "hex", size: 6})), 0.2);
  const across = Math.max(...hex.map(p => p[0])) - Math.min(...hex.map(p => p[0]));
  const acrossY = Math.max(...hex.map(p => p[1])) - Math.min(...hex.map(p => p[1]));
  assert.ok(Math.abs(Math.min(across, acrossY) - 6.2) < 1e-5, across + " " + acrossY);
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
  assert.ok(!els.holeerr.hidden, "shaft errors show in Holes and STL");
  assert.match(els.holeerr.textContent, /Shaft hole 50 mm deep reaches .* mm max/);
  assert.doesNotMatch(els.sizeerr.textContent, /Shaft hole/);
});

test("shaft: details stay coarser than the tool and suit the size", () => {
  const g = {Tin: 0.5, target: 1.5, yield: 50e6, ratio: 30, rpm: 1000, hubRoot: 9, wall: 2, depth: 8, tool: 0.4};
  const r = SS.design(g);
  assert.ok(r.detail >= SS.minDetail(r.kind, 0.4) && SS.suits(r.kind, r.size, r.detail));
  const sp = SS.design(Object.assign({}, g, {kind: "spline", tool: 1.5}));
  assert.ok(sp.detail >= 1.5 && sp.size / sp.detail - 1 >= 6, "a coarse end mill needs a coarse spline, so a bigger shaft");
  assert.match(SS.design(Object.assign({}, g, {kind: "d", size: 6, detail: 0.2})).problems.join(" "), /finer than the 0\.4 mm tool makes; 0\.4 mm min/);
  assert.match(SS.design(Object.assign({}, g, {kind: "d", size: 6, detail: 2})).problems.join(" "), /doesn't suit a 6 mm d shaft/);
});

test("shaft: hub burst loads by patch count, scales with torque, eases with a thicker hub", () => {
  const b = (k, s, d, T, root) => SS.burst(k, s, d, 3, T, root || 6, 50e6);
  assert.strictEqual(b("hex", 4, 0, 0.1).loads, 6);
  assert.strictEqual(b("square", 4, 0, 0.1).loads, 4);
  assert.strictEqual(b("trilobe", 4, 0.2, 0.1).loads, 3);
  assert.strictEqual(b("d", 4, 0.4, 0.1).loads, 2, "one flat's push is met by the round side");
  assert.strictEqual(b("spline", 6, 0.5, 0.1).loads, 11, "one patch per tooth flank");
  assert.ok(Math.abs(b("hex", 4, 0, 0.2).stress / b("hex", 4, 0, 0.1).stress - 2) < 1e-9);
  assert.ok(b("trilobe", 4, 0.2, 0.1, 4).stress > b("trilobe", 4, 0.2, 0.1, 8).stress);
  /* few loads bend the ring: three lobes burst it harder than six hex faces */
  assert.ok(b("trilobe", 4, 0.2, 0.1).stress > b("hex", 4, 0, 0.1).stress);
  /* the design reports it, and a thin hub is a red-bar problem */
  const g = {Tin: 0.2, target: 1.5, yield: 50e6, ratio: 30, rpm: 0, hubRoot: 3, wall: 0.4, depth: 3, kind: "trilobe", size: 4, detail: 0.3, hubName: "sun 1"};
  const r = SS.design(g);
  assert.ok(r.burstSf < 1.5 && r.sf === Math.min(r.holdSf, r.burstSf));
  assert.match(r.problems.join(" "), /Sun 1's hub round the trilobe shaft bursts: .* MPa, SF .* < 1\.5/);
});

test("shaft: printable trilobe cuts a flat on each side, size / 4 wide, at least 2 tool lines", () => {
  for (const size of [2, 5, 10]) {
    const pts = SS.outline("ptrilobe", size, size / 30);
    for (const dir of [Math.PI / 3, Math.PI, 5 * Math.PI / 3]) {
      const c = Math.cos(dir), sn = Math.sin(dir), far = Math.max(...pts.map(([x, y]) => x * c + y * sn));
      const across = pts.filter(([x, y]) => x * c + y * sn > far - 1e-9).map(([x, y]) => -x * sn + y * c);
      const w = Math.max(...across) - Math.min(...across);
      assert.ok(Math.abs(w / (size / 4) - 1) < 0.02, size + " mm: flat " + w + " mm");
    }
    assert.ok(SS.radiusOf(pts) <= size / 2 + 1e-9);
  }
  const g = {Tin: 0.01, target: 1.5, yield: 50e6, ratio: 160, rpm: 10000, hubRoot: 6, wall: 1.6, depth: 3, tool: 0.4, allowed: ["ptrilobe"]};
  const r = SS.design(g);
  assert.strictEqual(r.kind, "ptrilobe");
  assert.ok(Math.abs(r.flatWidth - r.size / 4) < 1e-12 && r.flatWidth >= 0.8 - 1e-9, "flats 2 tool lines wide: 3.2 mm shaft or more");
  assert.match(SS.design(Object.assign({}, g, {kind: "ptrilobe", size: 2})).problems.join(" "), /Printable trilobe 2 mm: its flats are 0\.5 mm wide, under 2 tool lines \(0\.8 mm\)/);
  /* the plain trilobe goes smaller: lobes a half tool high fit a 1.6 mm shaft */
  assert.strictEqual(SS.smallestSize("trilobe", 0.4), 1.6);
  assert.strictEqual(SS.design(Object.assign({}, g, {allowed: ["trilobe"]})).size, 1.6);
});

test("shaft: printed flat side down allows only flat-sided profiles and checks the twist", () => {
  const g = {Tin: 0.01, target: 1.5, yield: 50e6, ratio: 160, rpm: 10000, hubRoot: 6, wall: 1.6, depth: 3, tool: 0.4, printFlat: true};
  assert.deepStrictEqual(Object.keys(SS.PROFILES).filter(k => SS.printable(k)), ["d", "dd", "hex", "square", "ptrilobe"]);
  const r = SS.design(g);
  assert.strictEqual(r.kind, "ptrilobe", "fast: self-centering first, and it has flats");
  assert.ok(r.printed && r.twistSf < Infinity && r.sf <= r.twistSf);
  /* twist: 16 T / (pi d^3) on the root */
  assert.ok(Math.abs(SS.twist(1, 5) - 16 / (Math.PI * 1e-6)) < 1);
  assert.match(SS.design(Object.assign({}, g, {kind: "spline"})).problems.join(" "), /Splined shaft has no flat side to print it on: make it on a lathe/);
  assert.match(SS.design(Object.assign({}, g, {kind: "trilobe"})).problems.join(" "), /Trilobe shaft has no flat side to print it on: pick Printable trilobe/);
  assert.match(SS.design(Object.assign({}, g, {Tin: 0.5, kind: "hex", size: 2})).problems.join(" "), /Printed hex shaft twists off: .* MPa shear, SF/);
});

test("page: 3DP flat side down greys profiles without a flat, keeps their ticks, and is saved", () => {
  let {ctx, els} = load(PAGE);
  assert.ok(els.sha_ptrilobe.checked);
  els.shprint.checked = true; els.shprint.fire("change");
  let S = ctx.splitRing.strength();
  for (const k of ["round", "trilobe", "spline", "serrated", "knurled"]) assert.ok(els["sha_" + k].disabled && els["sha_" + k].checked, k);
  for (const k of ["d", "dd", "hex", "square", "ptrilobe"]) assert.ok(!els["sha_" + k].disabled, k);
  assert.ok(SS.printable(S.shaft.kind) && S.shaft.printed);
  assert.match(els.holemsg.innerHTML, /hub burst SF .* printed, twist SF/);
  const saved = JSON.parse(ctx.saved);
  assert.ok(saved.shprint && saved.sha_ptrilobe);
  ({ctx, els} = load(PAGE, ctx.saved));
  S = ctx.splitRing.strength();
  assert.ok(els.shprint.checked && els.sha_spline.disabled && S.shaft.printed);
});

test("page: design problems show in the Design box", () => {
  const {ctx, els} = load(PAGE);
  ctx.splitRing.strength();
  /* the default 8-13-15-24 at shift 0 is undercut: shown where the shifts are set */
  assert.ok(!els.designerr.hidden);
  assert.match(els.designerr.textContent, /Sun 1 \(8 teeth\) is undercut at shift 0\.00/);
  els.s1.value = "1"; els.s1.fire("change");
  assert.ok(!els.designerr.hidden);
  assert.match(els.designerr.textContent, /Enter whole tooth counts/);
});

test("shaft: auto pick keeps to a locked size, an empty allowed list and a locked detail's kind", () => {
  const g = {Tin: 1.2, target: 1.5, yield: 50e6, ratio: 30, rpm: 1000, hubRoot: 9, wall: 2, depth: 8};
  /* free size: double D 8 mm; locked to 5 mm, nothing simple carries 1.2 N*m, so the pick
   * moves on to a profile that does at 5 mm, and keeps 5 mm */
  const free = SS.design(g), at5 = SS.design(Object.assign({}, g, {size: 5}));
  assert.strictEqual(free.kind, "dd");
  assert.strictEqual(at5.size, 5);
  assert.ok(at5.sf >= 1.5 && at5.problems.length === 0, at5.kind + " " + at5.sf);
  /* an empty list allows nothing, and says so; left out, it allows all */
  const none = SS.design(Object.assign({}, g, {allowed: []}));
  assert.match(none.problems.join(" "), /No shaft profile allowed/);
  assert.strictEqual(SS.design(Object.assign({}, g, {allowed: undefined})).kind, "dd");
  /* a locked kind needs no allowed list */
  assert.ok(!/No shaft profile allowed/.test(SS.design(Object.assign({}, g, {allowed: [], kind: "hex"})).problems.join(" ")));
  /* a locked detail with an auto kind is not used, and says so */
  const loose = SS.design(Object.assign({}, g, {detail: 0.3}));
  assert.notStrictEqual(loose.detail, 0.3);
  assert.match(loose.problems.join(" "), /locked but the profile is auto/);
  assert.strictEqual(SS.design(Object.assign({}, g, {kind: "d", detail: 0.3})).detail, 0.3);
});

test("shaft: hex and square with a coarse tool don't crash; bad numbers count as not given", () => {
  const g = {Tin: 0.5, target: 1.5, yield: 50e6, ratio: 30, rpm: 1000, hubRoot: 9, wall: 2, depth: 8, tool: 1.2};
  for (const kind of ["hex", "square", "round"]) assert.doesNotThrow(() => SS.design(Object.assign({}, g, {kind})), kind);
  /* numeric strings are numbers */
  const strings = SS.design({Tin: "0.5", target: "1.5", yield: "50e6", ratio: "30", rpm: "1000", hubRoot: "9", wall: "2", depth: "8"});
  assert.deepStrictEqual([strings.kind, strings.size], [SS.design(Object.assign({}, g, {tool: undefined})).kind, SS.design(Object.assign({}, g, {tool: undefined})).size]);
  /* junk anywhere: no throw, and a missing yield or sun root is named */
  for (const bad of [NaN, "abc", "", null, undefined, -1, Infinity]) {
    for (const key of ["Tin", "target", "yield", "ratio", "rpm", "hubRoot", "wall", "depth", "tool", "size", "detail"]) {
      const r = SS.design(Object.assign({}, g, {[key]: bad}));
      assert.ok(Array.isArray(r.problems) && SS.PROFILES[r.kind], key + " " + bad);
    }
  }
  assert.match(SS.design(Object.assign({}, g, {yield: "abc"})).problems.join(" "), /yield strength/);
  assert.match(SS.design(Object.assign({}, g, {hubRoot: NaN})).problems.join(" "), /root radius/);
});

test("shaft room counts the fit, and across is the shaft at its widest", () => {
  const g = {Tin: 0.001, target: 1.5, yield: 50e6, ratio: 100, rpm: 1000, hubRoot: 2.05, wall: 1, depth: 5, tool: 0.25, kind: "round", size: 2};   /* root radius, mm */
  assert.deepStrictEqual(SS.design(g).problems, [], "2 mm in a 4.1 mm root with a 1 mm wall");
  assert.match(SS.design(Object.assign({}, g, {fit: 0.2})).problems.join(" "), /takes 1\.9 mm max with a 1 mm wall and a 0\.2 mm fit/);
  assert.ok(Math.abs(SS.acrossOf("round", 2, 0.25) - 2) < 1e-9);
  assert.ok(SS.acrossOf("hex", 2, 0.25) > 2.3, "a hex across its corners");
});

test("shaft in a hub sized round it: solved together, no size list", () => {
  const o = {T: 2, target: 1.5, yield: 50e6, ratio: 3, rpm: 100, tool: 0.4, wall: 0.8, hubName: "the input gear"};
  const h = SS.inHub(o), rOut = SS.acrossOf(h.kind, h.size, 0.4) / 2;
  assert.ok(Math.abs(h.rh - SS.hubOf(rOut, 0.8)) < 1e-9 && Math.abs(h.rh - Math.max(1.6 * rOut, rOut + 1.6)) < 1e-9);
  assert.ok(h.sf >= 1.5 && h.problems.length === 0 && !SS.STOCK_SIZES.includes(h.size), h.size + " " + h.problems.join(" "));
  const smaller = SS.inHub(Object.assign({}, o, {kind: h.kind, size: +(h.size - SS.SIZE_STEP).toFixed(2)}));
  assert.ok(smaller.sf < 1.5, "one step smaller fails: " + smaller.sf);
  /* a big torque goes past the old 30 mm top */
  assert.ok(SS.inHub(Object.assign({}, o, {T: 3000})).size > 30);
  /* stock: a bought rod size */
  assert.ok(SS.STOCK_SIZES.includes(SS.inHub(Object.assign({}, o, {stock: true})).size));
});
