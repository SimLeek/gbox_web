/* Dev only, not part of npm test: times each designer page's slow actions in node (the page
 * shim, CDN libraries from node_modules, no WebGL). Run: npm run perf [name filter]
 * Prints one line per action: wall time in ms. Use perf/profile.js on one action to see which
 * functions inside it take the time. */
"use strict";
const path = require("path");
const {load} = require("../tests/page_shim.js");
const INDEX = path.join(__dirname, "..", "index.html"), VIEWER = path.join(__dirname, "..", "split_ring_viewer.html");
let wasm = null;
const kernel = async () => {
  if (!wasm) { const M = (await import("manifold-3d")).default; wasm = await M(); wasm.setup(); }
  return wasm;
};
const catchDownload = ctx => {
  ctx.Blob = function (parts) { ctx.zipped = parts[0]; };
  ctx.URL = {createObjectURL: () => "blob:zip", revokeObjectURL() {}};
  ctx.document.createElement = () => ({click() {}, remove() {}});
  ctx.document.body = {appendChild() {}};
  ctx.setTimeout = () => {};
};
const pages = {
  splitRing: () => load(VIEWER, null, catchDownload, {libraries: true}),
  planetary: () => load(INDEX, null, catchDownload, {libraries: true, markup: "planetaryMarkup", page: "planetaryPage"}),
  bevel: () => load(INDEX, null, catchDownload, {libraries: true, markup: "bevelMarkup", page: "bevelPage"}),
  joint: async () => { const w = await kernel(); return load(INDEX, null, ctx => { ctx.gbox.kernelModule = w; catchDownload(ctx); }, {libraries: true, markup: "jointMarkup", page: "jointPage"}); }
};
const set = (els, id, value) => { if (els[id].type === "checkbox") els[id].checked = value; else els[id].value = value; els[id].fire("change"); };
/* each scenario: page, then its steps in order, each [label, (ctx, els) => ...] */
const SCENARIOS = [
  ["splitRing", [
    ["refresh (size + checks)", c => c.ctx.splitRing.refresh()],
    ["search", c => c.ctx.splitRing.search()],
    ["optimize (front)", c => c.ctx.splitRing.optimize()],
    ["STL zip (build + export)", c => c.ctx.splitRing.exportStl()]]],
  ["planetary", [
    ["refresh", c => c.ctx.planetaryPage.refresh()],
    ["search", c => c.ctx.planetaryPage.search()],
    ["STL zip", c => c.ctx.planetaryPage.exportStl()]]],
  ["bevel", [
    ["refresh", c => c.ctx.bevelPage.refresh()],
    ["search", c => c.ctx.bevelPage.search()],
    ["STL zip", c => c.ctx.bevelPage.exportStl()]]],
  ["joint", [
    ["refresh, cords", c => c.ctx.jointPage.refresh()],
    ["3D build, cords", c => c.ctx.jointPage.built()],
    ["STL zip, cords", c => c.ctx.jointPage.exportStl()],
    ["sleeve, Nylon", c => set(c.els, "hold", "sleeve")],
    ["3D build, sleeve", c => c.ctx.jointPage.built()],
    ["STL zip, sleeve", c => c.ctx.jointPage.exportStl()],
    ["sleeve, PETG", c => set(c.els, "mat", "PETG (Ultimaker)")],
    ["sleeve, Al 6061", c => set(c.els, "mat", "Aluminum 6061-T6 (milled)")]]]
];
async function main() {
  const only = process.argv[2] || "";
  const rows = [];
  for (const [name, steps] of SCENARIOS) {
    if (only && !name.includes(only) && !steps.some(s => s[0].includes(only))) continue;
    let t = performance.now();
    const c = await pages[name]();
    rows.push([name, "mount (first sizing)", performance.now() - t]);
    for (const [label, fn] of steps) {
      t = performance.now();
      await fn(c);
      rows.push([name, label, performance.now() - t]);
      const errs = ["pageerr", "stlerr"].map(i => c.els[i]).filter(e => e && !e.hidden && e.textContent);
      if (errs.length) rows[rows.length - 1].push(errs.map(e => e.textContent).join(" | "));
    }
  }
  for (const r of rows) console.log(r[0].padEnd(10) + " " + r[1].padEnd(26) + " " + r[2].toFixed(0).padStart(7) + " ms" + (r[3] ? "  ERR " + r[3] : ""));
}
main().catch(e => { console.error(e); process.exit(1); });
