/* Pieces every gearbox designer page shares that need no page state: the ratio as text,
 * the STL zip's part files with parts.csv (moved out of split_ring_page.js unchanged), the
 * zip in steps for the green bar, and the download. No DOM but download's. */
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
/* the STL zip in steps, for lib/jobs.js: each part's file (atRest(fn) runs fn with the view
 * at rest, as the files are made), then extras(text, list) (more files: assembly, design),
 * then the zip. Yields its fraction done after each; in a browser the zip itself goes to
 * fflate's own workers, as a promise the runner waits on. Returns {list, files, zip} */
function* zipSteps(list, checkSolid, atRest, extras) {
  const fflate = root.fflate;
  if (!fflate) throw new Error("The zip library (fflate) did not load. Reload the page.");
  const steps = list.length + 2;
  for (let i = 0; i < list.length; i++) { atRest(() => partsToStl([list[i]], checkSolid)); yield (i + 1) / steps; }
  const text = fflate.strToU8, files = Object.assign(partFiles(list, text), extras ? extras(text, list) : {});
  yield (steps - 1) / steps;
  if (typeof root.Blob === "undefined") return {list, files, zip: null};
  /* (fflate.zip takes the files' bytes: zip a copy, so files stay whole for the caller) */
  const zip = typeof root.Worker === "function" ? yield new Promise((resolve, reject) => fflate.zip(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.slice()])), (e, out) => (e ? reject(e) : resolve(out))))
    : fflate.zipSync(files);
  return {list, files, zip};
}
/* saves bytes as a file download named name */
function download(bytes, name, type) {
  const doc = root.document;
  if (!bytes || !doc || !doc.createElement || typeof root.Blob === "undefined") return;
  const a = doc.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes], {type: type || "application/zip"})); a.download = name;
  doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const api = {fmtRatio, partFiles, partsToStl, zipSteps, download};
root.gbox = root.gbox || {};
root.gbox.designerKit = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
