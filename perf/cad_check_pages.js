/* Dev only: each gearbox page's parts built in CAD (lib/cad.js, slow: one solid each, with
 * its STEP) against the same parts from the pages before the move (three.js meshes), in a
 * copy of the repository at an older commit. In one frame, exact booleans with manifold-3d:
 * old minus new and new minus old, the leftover volume over the part's surface as a mean
 * gap (mm). Each STEP is read back by occt-import-js (a separate OpenCascade reader) and its
 * volume compared too. Writes each part's STL (old, new) and STEP to the out dir.
 *
 *   git worktree add /tmp/gbox_old 153e097 && ln -s $PWD/node_modules /tmp/gbox_old/
 *   node perf/cad_check_pages.js /tmp/gbox_old <out dir> [case ...]   (cases: CASES below) */
"use strict";
const fs = require("fs"), path = require("path");
const {loadCad} = require("../tests/cad_shim.js");
const NEW = path.join(__dirname, "..");
const [OLD, OUT, ...only] = process.argv.slice(2);
/* each case: the page, its markup and api names, and the saved state to load */
const CASES = {
  splitRing: {file: "split_ring_viewer.html", api: "splitRing", saved: null},
  splitRingSleeved: {file: "split_ring_viewer.html", api: "splitRing", saved: {mv: 2, slv: true, make: "print"}},
  planetary: {file: "index.html", api: "planetaryPage", markup: "planetaryMarkup", page: "planetaryPage", saved: null},
  bevelPair: {file: "index.html", api: "bevelPage", markup: "bevelMarkup", page: "bevelPage", saved: null},
  bevelBox: {file: "index.html", api: "bevelPage", markup: "bevelMarkup", page: "bevelPage", saved: {lay: "box", sa: "90"}},
  bevelSleeve: {file: "index.html", api: "bevelPage", markup: "bevelMarkup", page: "bevelPage", saved: {slv: true}}
};
/* the page mounted from a repository (its own tests/page_shim.js), download caught */
function mount(root, c, cad) {
  const {load} = require(path.join(root, "tests", "page_shim.js"));
  return load(path.join(root, c.file), c.saved ? JSON.stringify(c.saved) : null, ctx => {
    ctx.Blob = function () {}; ctx.URL = {createObjectURL: () => "", revokeObjectURL() {}};
    ctx.document.createElement = () => ({click() {}, remove() {}}); ctx.document.body = {appendChild() {}}; ctx.setTimeout = () => {};
  }, {libraries: true, markup: c.markup, page: c.page, cad}).ctx;
}
/* binary STL bytes to welded positions and triangles (1e-5 mm) */
function readStl(bytes) {
  const b = Buffer.from(bytes), n = b.readUInt32LE(80), key = new Map(), pos = [], tri = new Uint32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    const o = 84 + 50 * i + 12 + 12 * c, q = [b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)];
    const k = q.map(x => Math.round(x * 1e5)).join(",");
    let id = key.get(k);
    if (id === undefined) { id = key.size; key.set(k, id); pos.push(...q); }
    tri[3 * i + c] = id;
  }
  return {positions: Float32Array.from(pos), triangles: tri};
}
/* a mesh's connected pieces (the old parts were several touching or overlapping solids) */
function pieces(m) {
  const parent = Array.from({length: m.positions.length / 3}, (_, i) => i), find = a => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const t = m.triangles;
  for (let i = 0; i < t.length; i += 3) { parent[find(t[i])] = find(t[i + 1]); parent[find(t[i + 1])] = find(t[i + 2]); }
  const groups = new Map();
  for (let i = 0; i < t.length; i += 3) { const r = find(t[i]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t[i], t[i + 1], t[i + 2]); }
  return [...groups.values()].map(list => ({positions: m.positions, triangles: Uint32Array.from(list)}));
}
function stepVolume(occt, text) {
  const r = occt.ReadStepFile(new TextEncoder().encode(text), {linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.01, angularDeflection: 0.1});
  let v = 0;
  for (const m of r.meshes) {
    const p = m.attributes.position.array, ix = m.index.array;
    for (let i = 0; i < ix.length; i += 3) {
      const q = [ix[i], ix[i + 1], ix[i + 2]].map(j => [p[3 * j], p[3 * j + 1], p[3 * j + 2]]);
      v += (q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0])) / 6;
    }
  }
  return {volume: v, solids: r.meshes.length};
}
(async () => {
  fs.mkdirSync(OUT, {recursive: true});
  const cad = await loadCad(), occt = await require("occt-import-js")();
  const w = await (await import("manifold-3d")).default(); w.setup();
  const manifoldOf = m => {
    const all = pieces(m).map(q => new w.Manifold(new w.Mesh({numProp: 3, vertProperties: q.positions, triVerts: q.triangles})));
    return all.length > 1 ? w.Manifold.union(all) : all[0];
  };
  const report = {};
  for (const name of only.length ? only : Object.keys(CASES)) {
    const c = CASES[name], before = mount(OLD, c);
    const oldList = before[c.api].stlParts();
    /* the view's fast build (every piece alone, meshed for the view), then the export */
    const page = mount(NEW, c, cad), G = page.gbox, all = [].concat(...G.cadView.exportPieces(page[c.api].stlParts()).map(p => p.pieces));
    const tv = Date.now(), view = G.cad.pieces(cad, all), viewMs = Date.now() - tv;
    const t0 = Date.now(), out = await page[c.api].exportStl(), ms = Date.now() - t0;
    const newList = Array.isArray(out) ? out : out.list;
    report[name] = {viewMs, viewPieces: view.meshes.length, exportMs: ms, parts: {}};
    for (const p of newList) {
      const o = oldList.find(q => q.file === p.file);
      if (!o) { console.log(name, p.file, "not in the old list"); continue; }
      const a = manifoldOf(readStl(o.stl)), b = manifoldOf(readStl(p.stl));
      const oldMinusNew = w.Manifold.difference([a, b]).volume(), newMinusOld = w.Manifold.difference([b, a]).volume();
      const st = stepVolume(occt, p.step);
      report[name].parts[p.file] = {oldVolume: +a.volume().toFixed(1), newVolume: +b.volume().toFixed(1), stepVolume: +st.volume.toFixed(1), stepSolids: st.solids,
        oldMinusNew: +oldMinusNew.toFixed(2), newMinusOld: +newMinusOld.toFixed(2), meanGapMm: +((oldMinusNew + newMinusOld) / b.surfaceArea()).toFixed(4)};
      fs.writeFileSync(path.join(OUT, name + "_" + p.file + "_mesh.stl"), o.stl);
      fs.writeFileSync(path.join(OUT, name + "_" + p.file + "_cad.stl"), p.stl);
      fs.writeFileSync(path.join(OUT, name + "_" + p.file + ".step"), p.step);
      console.log(name.padEnd(17), p.file.padEnd(22), JSON.stringify(report[name].parts[p.file]));
      a.delete(); b.delete();
    }
    console.log(name, "view", viewMs, "ms for", view.meshes.length, "pieces; export", ms, "ms");
  }
  fs.writeFileSync(path.join(OUT, "cad_check_pages.json"), JSON.stringify(report, null, 1));
})();
