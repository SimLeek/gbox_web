/* The gearbox pages' 3D parts as CAD pieces (lib/cad.js), drawn with three.js. A page makes
 * each piece with mesh(spec, material): a three.js mesh, empty until flush() builds every
 * piece made since the last flush, in fast mode (each piece alone, no joins), in a worker of
 * the page's lib/jobs.js runner (on the page where there are none), and gives each mesh its shape. The page moves, groups and
 * colours the meshes as before.
 *
 * Export: exportPieces(list) reads, at rest, where each part's meshes sit (call it with the
 * view at rest); exportBuild(jobs, parts) builds them in slow mode (each part's pieces joined
 * into one solid, with its STEP); exportList(list, built) gives the STL list back with the
 * built parts' meshes, and stepFiles(list, text) their STEP files for the zip.
 * Needs three.js loaded first (THREE). docs/cad.md */
"use strict";
(function (root) {
const CAD = () => root.gbox.cad;
let pending = [];
const geometryOf = mesh => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  geo.setIndex(new THREE.BufferAttribute(mesh.triangles, 1));
  geo.computeVertexNormals();
  return geo;
};
/* a mesh for a CAD piece (lib/cad.js kernel's piece spec), empty until flush() */
function mesh(spec, material) {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), material);
  m.userData.cad = spec;
  pending.push(m);
  return m;
}
/* builds the pieces made since the last flush and gives each mesh its shape; with workers,
 * in jobs' slot "parts" (a newer flush cancels it: its meshes were replaced). Returns a promise */
function flush(jobs, label) {
  const list = pending;
  pending = [];
  if (!list.length) return Promise.resolve(0);
  const specs = list.map(m => m.userData.cad);
  const apply = out => {
    out.meshes.forEach((g, i) => { list[i].geometry.dispose(); list[i].geometry = geometryOf(g); });
    return list.length;
  };
  /* (inline, with no workers, the job hands back the promise itself) */
  if (jobs) return new Promise((resolve, reject) => jobs.run("parts", label || "3D model", {path: "cad.piecesLoaded", args: [specs]}, out => Promise.resolve(out).then(o => resolve(apply(o)), reject), reject));
  return CAD().piecesLoaded(specs).then(apply);
}
/* a three.js matrix as a placement's 12 numbers (rows) */
const rowsOf = M => { const e = M.elements; return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]; };
/* each part's pieces where its meshes sit now (the page calls it at rest): [{name, pieces}] */
function exportPieces(list) {
  return list.map(p => ({name: p.file, pieces: p.meshes.map(m => {
    const spec = m.userData.cad;
    if (!spec) throw new Error("Part " + p.file + " has a piece with no CAD shape.");
    m.updateWorldMatrix(true, false);
    return Object.assign({}, spec, {world: rowsOf(m.matrixWorld)});
  })}));
}
/* the parts built in slow mode, in a worker (jobs' slot "export") or on the page: a promise
 * of {parts: [{name, mesh, step, volume, solids}], times} */
function exportBuild(jobs, parts, label) {
  if (jobs) return new Promise((resolve, reject) => jobs.run("export", label || "Joining parts for export", {path: "cad.partsLoaded", args: [parts]}, out => Promise.resolve(out).then(resolve, reject), reject));
  return CAD().partsLoaded(parts);
}
/* the STL list with each part's one built mesh (at its place) and its STEP */
function exportList(list, built) {
  const byName = new Map(built.parts.map(p => [p.name, p]));
  return list.map(p => { const b = byName.get(p.file); return Object.assign({}, p, {meshes: [new THREE.Mesh(geometryOf(b.mesh))], step: b.step, solids: b.solids}); });
}
/* the zip's STEP files, beside each STL: folder/file.step */
function stepFiles(list, text) {
  const files = {};
  for (const p of list) if (p.step) files[p.folder + "/" + p.file + ".step"] = text(p.step);
  return files;
}
/* drops the pieces made since the last flush (a newer build replaces them) */
function drop() { pending = []; }
const api = {mesh, flush, drop, exportPieces, exportBuild, exportList, stepFiles, geometryOf, pending: () => pending.length};
root.gbox = root.gbox || {};
root.gbox.cadView = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
