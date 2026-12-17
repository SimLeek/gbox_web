/* node --test tests/ : the tooth shape a nozzle or end mill makes */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const MS = require("../lib/made_shape.js");
const SR = require("../split_ring/split_ring_calc.js");
const M = require("../lib/materials.js");
const {load} = require("./page_shim.js");

/* exact squared distance transform (Felzenszwalb), for a pixel check of the morphology */
function distance1(f, n) {
  const d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) { s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); if (s <= z[k] && k > 0) k--; else break; }
    if (s <= z[k]) { v[0] = q; z[0] = -Infinity; z[1] = Infinity; continue; }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  return d;
}
function distance(mask, W, H) {
  const g = new Float64Array(W * H), col = new Float64Array(H), row = new Float64Array(W), out = new Float64Array(W * H);
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) col[y] = mask[y * W + x] ? 0 : 1e20; const d = distance1(col, H); for (let y = 0; y < H; y++) g[y * W + x] = d[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) row[x] = g[y * W + x]; const d = distance1(row, W); for (let x = 0; x < W; x++) out[y * W + x] = d[x]; }
  return out;
}
function inside(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}
/* largest distance (mm) from a pixel the outline gets wrong to the outline itself,
 * against an opening or closing of the drawn star done on pixels */
function pixelCheck(z, m, internal, method, d, perModule) {
  const G = MS.gear(z, m, internal, 0, 1, method, d), drawn = MS.outline(MS.gear(z, m, internal, 0, 1, "print+cnc", d), 60), made = MS.outline(G, 60);
  const L = G.lobe, r = d / 2, px = m / perModule, x0 = L.lo - 3 * r - m, x1 = L.hi + 3 * r + m, yr = L.hi * Math.sin(2 * Math.PI / z) + 3 * r;
  const W = Math.ceil((x1 - x0) / px), H = Math.ceil(2 * yr / px), X = i => x0 + (i + 0.5) * px, Y = j => -yr + (j + 0.5) * px;
  const star = new Uint8Array(W * H), other = new Uint8Array(W * H), r2 = (r / px) ** 2;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = inside(drawn, X(i), Y(j)); star[j * W + i] = s; other[j * W + i] = !s; }
  const open = MS.opOf(method, internal) === "open", a = distance(open ? other : star, W, H), mid = new Uint8Array(W * H);
  for (let q = 0; q < W * H; q++) mid[q] = open ? a[q] >= r2 : a[q] > r2;  /* eroded star, or the outside of the dilated star */
  const b = distance(mid, W, H);
  let worst = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = X(i), y = Y(j), R = Math.hypot(x, y);
    if (Math.abs(Math.atan2(y, x)) > Math.PI / z || R < L.lo - 0.5 * m || R > L.hi + 0.5 * m) continue;
    const want = open ? b[j * W + i] <= r2 : b[j * W + i] > r2;
    if (want === inside(made, x, y)) continue;
    let dm = Infinity;
    for (let k = 0; k < made.length; k++) {
      const p = made[k], n = made[(k + 1) % made.length], ex = n[0] - p[0], ey = n[1] - p[1];
      const t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (y - p[1]) * ey) / (ex * ex + ey * ey)));
      dm = Math.min(dm, Math.hypot(x - p[0] - t * ex, y - p[1] - t * ey));
    }
    worst = Math.max(worst, dm);
  }
  return {worst, px};
}

test("which corners each method rounds: print opens the material, CNC closes it", () => {
  assert.strictEqual(MS.opOf("print", false), "open");
  assert.strictEqual(MS.opOf("print", true), "close");   /* a ring's hole closes when its material opens */
  assert.strictEqual(MS.opOf("cnc", false), "close");
  assert.strictEqual(MS.opOf("cnc", true), "open");
  assert.strictEqual(MS.opOf("print+cnc", false), null);
});

test("printing shortens tips and leaves roots; CNC fills roots and leaves tips; print then CNC is as drawn", () => {
  const m = 2.26, rb = 11 * m / 2 * Math.cos(20 * Math.PI / 180);
  const pr = MS.gear(11, m, false, 0.4, 1, "print", 0.4), cn = MS.gear(11, m, false, 0.4, 1, "cnc", 3), id = MS.gear(11, m, false, 0.4, 1, "print+cnc", 0.4);
  assert.ok(pr.tipLoss > 0.05 && pr.tipLoss < 0.2, "0.4 mm nozzle tip loss " + pr.tipLoss + " mm");
  assert.strictEqual(pr.rootRise, 0);
  assert.ok(Math.abs(pr.form - rb) < 1e-9, "a printed external root keeps the involute down to the base circle");
  assert.strictEqual(cn.tipLoss, 0);
  assert.ok(cn.rootRise > 0 && cn.form > rb, "a 3 mm end mill fills the root");
  assert.ok(id.trim === null && id.tipLoss === 0 && id.rootRise === 0 && id.form === rb);
  /* a ring: print fills its tips' gaps (its tooth tips are the hole's lobe bases) */
  const ring = MS.gear(94, m, true, 0, 1, "print", 0.4), ringCut = MS.gear(94, m, true, 0, 1, "cnc", 3);
  assert.ok(ring.tipLoss > 0 && ring.form === Infinity);
  assert.ok(ringCut.rootRise > 0 && isFinite(ringCut.form) && ringCut.tipLoss === 0);
  /* a bigger tool always takes more */
  assert.ok(MS.gear(11, m, false, 0.4, 1, "print", 0.8).tipLoss > pr.tipLoss);
});

test("the made outline matches an opening or closing done on pixels", () => {
  for (const [z, m, internal, method, d] of [[12, 1, false, "print", 0.4], [12, 1, false, "cnc", 1], [40, 1, true, "print", 0.4]]) {
    const {worst, px} = pixelCheck(z, m, internal, method, d, 40);
    assert.ok(worst <= 1.5 * px, z + "T " + method + " " + d + " mm: off by " + worst.toFixed(4) + " mm, pixel " + px + " mm");
  }
});

test("smallest wall: two nozzle lines when printed, 0.8 mm when cut", () => {
  assert.strictEqual(MS.smallestWall("print", 0.4), 0.8);
  assert.strictEqual(MS.smallestWall("print", 0.6), 1.2);
  assert.strictEqual(MS.smallestWall("cnc", 3), 0.8);
  assert.strictEqual(SR.smallestWallOf({make: {method: "print", tool: 0.6}}), 1.2);
  assert.strictEqual(SR.smallestWallOf({make: {method: "print", tool: 0.6}, smallestWall: 2}), 2);
});

/* the 1/166 drive at 10k rpm, PETG, needle bearings, oiled */
const fast = o => Object.assign({S1: 11, P1: 40, S2: 14, P2: 34, N: 3, sun2: true, carrier: "pin", bearing: "needle", drive: {inp: "s1", fix: "r1", out: "r2"},
  m1: 2.26, b: 8, t: 3, Tout: 5, rpm: 10000, mu: 0.04, ambient: 25, heatLimit: 76.2, gearMat: M.resolve("PETG"), target: 1.5,
  shift: {s1: 0.4, p1: 0.8, p2: 0.8}}, o || {});

test("printed teeth: shorter contact, barely changed efficiency, checks on the made shape", () => {
  const ideal = SR.analyse(fast()), pr = SR.analyse(fast({make: {method: "print", tool: 0.4}})), both = SR.analyse(fast({make: {method: "print+cnc", tool: 0.4}}));
  assert.strictEqual(ideal.made, null);
  assert.strictEqual(both.made, null);
  assert.strictEqual(both.eff.forward, ideal.eff.forward);
  assert.ok(pr.made && pr.made.cr.s1.ea < 1.3, "printed sun 1 contact ratio " + pr.made.cr.s1.ea);
  assert.ok(Math.abs(pr.eff.forward - ideal.eff.forward) < 0.005, "efficiency changes by under half a point");
  const contact = pr.checks.filter(c => c.kind === "made");
  assert.ok(contact.length >= 4 && contact.every(c => c.sf >= 1.5), "every printed mesh keeps a contact ratio over 1.1");
});

test("a big end mill fills roots far enough that mating tips run into them", () => {
  const r = SR.analyse(fast({make: {method: "cnc", tool: 3}}));
  const fail = r.checks.filter(c => c.kind === "made" && c.sf < 1.5);
  assert.ok(fail.length > 0, "3 mm end mill on module 2.26 fails a made check");
  assert.ok(SR.analyse(fast({make: {method: "cnc", tool: 1}})).checks.filter(c => c.kind === "made").every(c => c.sf >= 1.5), "1 mm end mill passes");
});

test("tool limits: largest nozzle and end mill whose teeth still mesh, and the auto pick a margin under", () => {
  const p = {S1: 23, P1: 39, S2: 25, P2: 37, m1: 0.8, shift: {s1: 0.6, p1: 0.7, p2: 0.7}, sun2: true};
  const L = SR.toolLimits(p), sh = SR.shiftSet(23, 39, 25, 37, p.shift, true), m2 = 0.8 * 62 / 62;
  assert.ok(Math.abs(L.nozzle - 0.437) < 0.005, "nozzle max " + L.nozzle + " mm");
  assert.ok(Math.abs(L.mill - 0.705) < 0.005, "end mill max " + L.mill + " mm");
  /* the nozzle limit sits where the worst mesh's contact ratio reaches its floor */
  const worst = tool => Math.min(...Object.values(SR.madeMeshes({S1: 23, P1: 39, S2: 25, P2: 37, make: {method: "print", tool}}, sh, 0.8, m2).cr).map(c => c.ea));
  assert.ok(worst(L.nozzle * 0.99) >= 1.1 && worst(L.nozzle * 1.01) < 1.1);
  assert.strictEqual(SR.pickTool(L.nozzle, SR.NOZZLES_MM, SR.TOOL_MARGIN.nozzle), 0.3);
  assert.strictEqual(SR.pickTool(L.mill, SR.END_MILLS_MM, SR.TOOL_MARGIN.mill), 0.6);
  assert.strictEqual(SR.pickTool(0.1, SR.NOZZLES_MM, 0.2), 0);
  /* print, then CNC: the nozzle only has to leave each tooth there */
  assert.ok(SR.toolLimits(Object.assign({make: {method: "print+cnc"}}, p)).nozzle > 3 * L.nozzle);
});

test("page: Made by shows the nozzle, the end mill or both, auto sizes them, and warns in the red bar", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "split_ring_viewer.html"));
  /* typed = locked; empty = back to auto, which the field then shows */
  const type = (id, v) => { els[id].value = v; els[id].fire("change"); };
  const set = (make, nozzle, mill) => { els.make.value = make; type("nozzle", nozzle); type("mill", mill); ctx.refresh(); };
  set("cnc", "", "");
  assert.strictEqual(els.nozzlebox.hidden, true); assert.strictEqual(els.millbox.hidden, false);
  assert.match(els.mill.value, /^[0-9.]+$/);
  assert.strictEqual(els["lock-mill"].textContent, "\u{1F513}");
  set("print+cnc", "", "");
  assert.strictEqual(els.nozzlebox.hidden, false); assert.strictEqual(els.millbox.hidden, false);
  assert.match(els.nozzle.value, /^[0-9.]+$/);
  set("print", "", "");
  assert.strictEqual(els.millbox.hidden, true);
  assert.strictEqual(els.sizeerr.hidden, true, els.sizeerr.textContent);
  set("print", "0.6", "");
  assert.strictEqual(els["lock-nozzle"].textContent, "\u{1F512}", "typed: locked");
  assert.match(els.swall.value, /^1\.2$/, "auto wall follows the typed nozzle");
  assert.match(els.sizeerr.textContent, /Nozzle 0\.6 mm is within 20% of its [0-9.]+ mm max/);
  assert.strictEqual(els.sizeerr.hidden, false);
  set("print", "-1", "");
  assert.match(els.sizeerr.textContent, /above 0 mm, or unlocked for auto/);
  /* opening the lock goes back to the auto size, shown in the field */
  els["lock-nozzle"].onclick();
  assert.strictEqual(els["lock-nozzle"].textContent, "\u{1F513}");
  assert.match(els.nozzle.value, /^[0-9.]+$/);
  assert.strictEqual(els.sizeerr.hidden, true, els.sizeerr.textContent);
});
