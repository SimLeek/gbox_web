/* Dev only: each gearbox page's CAD build times (lib/cad.js), in node, one core: the view's
 * fast build (every piece alone, meshed for the view) and the export's slow one (each part's
 * pieces joined into one solid, meshed for the files, its STEP), with the slowest steps.
 *
 *   node perf/time_cad_pages.js [case ...]      (cases: perf/cad_check_pages.js CASES) */
"use strict";
const path = require("path");
const {load} = require("../tests/page_shim.js");
const {loadCad} = require("../tests/cad_shim.js");
const CASES = {
  splitRing: {file: "split_ring_viewer.html", api: "splitRing", saved: null},
  splitRingSleeved: {file: "split_ring_viewer.html", api: "splitRing", saved: {mv: 2, slv: true, make: "print"}},
  planetary: {file: "index.html", api: "planetaryPage", markup: "planetaryMarkup", page: "planetaryPage", saved: null},
  bevelPair: {file: "index.html", api: "bevelPage", markup: "bevelMarkup", page: "bevelPage", saved: null},
  bevelBox: {file: "index.html", api: "bevelPage", markup: "bevelMarkup", page: "bevelPage", saved: {lay: "box", sa: "90"}},
  bevelSleeve: {file: "index.html", api: "bevelPage", markup: "bevelMarkup", page: "bevelPage", saved: {slv: true}}
};
(async () => {
  const cad = await loadCad();
  for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CASES)) {
    const c = CASES[name], ctx = load(path.join(__dirname, "..", c.file), c.saved ? JSON.stringify(c.saved) : null, null, {libraries: true, markup: c.markup, page: c.page, cad}).ctx;
    const G = ctx.gbox, parts = G.cadView.exportPieces(ctx[c.api].stlParts()), all = [].concat(...parts.map(p => p.pieces));
    let t = Date.now();
    const view = G.cad.pieces(cad, all), viewMs = Date.now() - t;
    t = Date.now();
    const out = G.cad.parts(cad, parts), exportMs = Date.now() - t;
    const slow = Object.entries(out.times).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => k + " " + v + " ms").join(", ");
    console.log(name.padEnd(17), "view", viewMs, "ms (" + all.length + " pieces, meshing " + view.times.mesh + " ms);", "export", exportMs, "ms (" + parts.length + " parts); slowest:", slow);
  }
})();
