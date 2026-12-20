/* Pieces every gearbox designer page shares that need no page state: the ratio as text,
 * and the STL zip's part files with parts.csv. Moved out of split_ring_page.js unchanged.
 * No DOM. */
"use strict";
(function (root) {
/* shown as input turns : output turns; r is output speed / input speed */
function fmtRatio(r, sig) {
  if (!isFinite(r) || r === 0) return "none";
  const a = Math.abs(r), sg = r < 0 ? "-" : "", f = x => sig ? String(+x.toPrecision(sig)) : x.toFixed(2);
  return a < 1 ? sg + f(1 / a) + " : 1" : sg + "1 : " + f(a);
}
/* the zip's part files: folder/file.stl per part, and parts.csv listing them. list: [{folder,
 * file, material, stl (bytes), check: {shells, volume mm^3, closed}}]; text: string to bytes */
function partFiles(list, text) {
  const files = {};
  for (const p of list) files[p.folder + "/" + p.file + ".stl"] = p.stl;
  const vol = p => p.check.volume / 1000;
  const rows = ["file, made, material, shells, volume cm3, closed"].concat(list.map(p => [p.folder + "/" + p.file + ".stl", p.folder, p.material.replace(/,/g, ";"), p.check.shells, vol(p).toFixed(3), p.check.closed ? "yes" : "no"].join(", ")));
  files["parts.csv"] = text(rows.join("\n") + "\n");
  return files;
}
/* list: [{file, meshes}] in place in the scene; each part gets stl (bytes) and check, and
 * loses meshes. check: lib/stl.js's check. Needs three.js with STLExporter and STLLoader. */
function partsToStl(list, checkSolid) {
  const THREE = root.THREE;
  /* each part to binary STL with three.js's STLExporter (rest pose, world frame, mm), read back
   * with its STLLoader, and each mesh's triangles in the file checked as its own solid:
   * a part's solids may touch or overlap, which a slicer merges */
  if (!(THREE.STLExporter && THREE.STLLoader)) throw new Error("three.js's STL exporter did not load. Reload the page.");
  const exporter = new THREE.STLExporter(), loader = new THREE.STLLoader();
  for (const part of list) {
    const meshes = part.meshes;
    /* the exporter only walks what it is given: these meshes, in place in the scene */
    const view = exporter.parse({traverse: visit => meshes.forEach(visit)}, {binary: true});
    const corners = loader.parse(view.buffer).attributes.position.array;
    const check = {triangles: 0, shells: 0, open: 0, flipped: 0, degenerate: 0, volume: 0, closed: true};
    let at = 0;
    for (const m of meshes) {
      const g = m.geometry, n = 3 * (g.index ? g.index.count : g.attributes.position.count);
      const c = checkSolid(corners.subarray(at, at + n));
      at += n;
      for (const k of ["triangles", "shells", "open", "flipped", "degenerate", "volume"]) check[k] += c[k];
      check.closed = check.closed && c.closed && c.volume > 0;
    }
    part.stl = new Uint8Array(view.buffer); part.check = check;
    delete part.meshes;
  }
}
const api = {fmtRatio, partFiles, partsToStl};
root.gbox = root.gbox || {};
root.gbox.designerKit = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
