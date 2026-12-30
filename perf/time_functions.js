/* Dev only, not part of npm test: which calc functions a page action spends its time in.
 * Every function of the calc modules (gbox.joint, gbox.bevel, ...) is wrapped with a timer
 * while perf/time_pages.js's actions run in the page shim, so the table shows each one's
 * calls and time (inclusive: a function's time counts its callees, so nested ones overlap).
 * It names the functions worth a progress signal (lib/progress.js) or a speed-up; perf/profile.js
 * goes inside one of them.  node perf/time_functions.js [page] */
"use strict";
const path = require("path");
const {load} = require("../tests/page_shim.js");
const {loadCad} = require("../tests/cad_shim.js");
const INDEX = path.join(__dirname, "..", "index.html"), VIEWER = path.join(__dirname, "..", "split_ring_viewer.html");
const MODULES = ["joint", "jointSolids", "cad", "cadView", "bevel", "bevelHousing", "bevelSolids", "planetary", "planetaryHousing", "splitRing", "splitHousing", "designerKit", "sizing", "gearPair", "inputShaft", "madeShape", "carrierPins", "stl"];
const pages = {
  splitRing: [VIEWER, {}, c => [["refresh", () => c.splitRing.refresh()], ["optimize", () => c.splitRing.optimize()], ["STL", () => c.splitRing.exportStl()]]],
  planetary: [INDEX, {markup: "planetaryMarkup", page: "planetaryPage"}, c => [["refresh", () => c.planetaryPage.refresh()], ["search", () => c.planetaryPage.search()], ["STL", () => c.planetaryPage.exportStl()]]],
  bevel: [INDEX, {markup: "bevelMarkup", page: "bevelPage"}, c => [["refresh", () => c.bevelPage.refresh()], ["search", () => c.bevelPage.search()], ["STL", () => c.bevelPage.exportStl()]]],
  joint: [INDEX, {markup: "jointMarkup", page: "jointPage"}, c => [["refresh", () => c.jointPage.refresh()]]]
};
function wrapAll(ctx, stats) {
  for (const m of MODULES) {
    const mod = ctx.gbox[m];
    if (!mod) continue;
    for (const k of Object.keys(mod)) {
      const f = mod[k];
      if (typeof f !== "function" || f.wrapped) continue;
      const name = m + "." + k;
      const w = function (...args) {
        const t0 = performance.now();
        try { return f.apply(this, args); } finally { const s = stats.get(name) || {calls: 0, ms: 0}; s.calls++; s.ms += performance.now() - t0; stats.set(name, s); }
      };
      w.wrapped = true;
      mod[k] = w;
    }
  }
}
async function main() {
  const only = process.argv[2];
  for (const [name, [file, opts, actions]] of Object.entries(pages)) {
    if (only && only !== name) continue;
    const stats = new Map();
    let wasm = null;
    if (name === "joint") { const M = (await import("manifold-3d")).default; wasm = await M(); wasm.setup(); }
    const c = load(file, null, ctx => {
      if (wasm) ctx.gbox.kernelModule = wasm;
      ctx.Blob = function () {}; ctx.URL = {createObjectURL: () => "", revokeObjectURL() {}};
      ctx.document.createElement = () => ({click() {}, remove() {}}); ctx.document.body = {appendChild() {}}; ctx.setTimeout = () => {};
      wrapAll(ctx, stats);
    }, Object.assign({libraries: true, cad: await loadCad()}, opts));
    for (const [label, run] of actions(c.ctx)) {
      stats.clear();
      const t0 = performance.now();
      await run();
      console.log("\n" + name + " " + label + ": " + (performance.now() - t0).toFixed(0) + " ms");
      [...stats].sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).forEach(([k, s]) => console.log("  " + s.ms.toFixed(0).padStart(7) + " ms " + String(s.calls).padStart(6) + " calls  " + k));
    }
  }
}
main().catch(e => { console.error(e); process.exit(1); });
