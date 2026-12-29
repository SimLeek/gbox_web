/* Exact solids for the pages that need booleans (the joint, for now): manifold-3d (npm
 * "manifold-3d", Apache-2.0, WASM), a robust mesh boolean library. Shapes are built as
 * primitives joined, cut and intersected (CSG), so moving them to OpenCascade later (true
 * curved faces, STEP export; docs/README.md) swaps each call for the matching OpenCascade
 * one. Every result is one closed, consistently wound solid.
 *
 * load() imports the library once from jsdelivr at VERSION (the same version as
 * package.json, so the node tests use the same code) and returns a promise of its module.
 * Node tests set gbox.kernelModule to their own copy first.
 *
 * scope(): a build's objects. WASM memory is not garbage collected, so every manifold or
 * cross section made in a build is kept and freed together when the build is done. */
"use strict";
(function (root) {
const VERSION = "4.0.0", SOURCE = "https://cdn.jsdelivr.net/npm/manifold-3d@" + VERSION + "/manifold.js";
let loading = null;
function load() {
  if (loading) return loading;
  const given = root.gbox && root.gbox.kernelModule;
  loading = given ? Promise.resolve(given) : import(SOURCE).then(m => m.default()).then(w => { w.setup(); return w; });
  loading.catch(() => { loading = null; });
  return loading;
}
function scope() {
  const made = [];
  return {
    keep: o => { made.push(o); return o; },
    free: () => { for (const o of made) { try { o.delete(); } catch (e) { /* freed already */ } } made.length = 0; }
  };
}
/* a solid's mesh as plain arrays: positions (x y z per vertex, mm) and triangles (three
 * vertex indices each, counter clockwise seen from outside) */
function meshOf(man) {
  const m = man.getMesh(), n = m.numProp, count = m.vertProperties.length / n, pos = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) pos[3 * i + k] = m.vertProperties[n * i + k];
  return {positions: pos, triangles: Uint32Array.from(m.triVerts)};
}
/* the same as a flat list of corners, 9 numbers per triangle, as lib/stl.js's check takes */
function cornersOf(mesh) {
  const t = mesh.triangles, p = mesh.positions, out = new Float32Array(3 * t.length);
  for (let i = 0; i < t.length; i++) for (let k = 0; k < 3; k++) out[3 * i + k] = p[3 * t[i] + k];
  return out;
}
const api = {VERSION, SOURCE, load, scope, meshOf, cornersOf};
root.gbox = root.gbox || {};
root.gbox.kernel = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
