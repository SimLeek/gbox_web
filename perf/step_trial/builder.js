/* Dev only (STEP library trial): builds a recipe.js tree with one library's adapter.
 * adapter: {makeLeaf(prim, params), transform(shape, M), union(shapes), cut(shape, tools), common(a, b)}
 * A leaf object used twice (the sleeve's outer loft) is built once. */
"use strict";
const {IDENTITY} = require("./recipe.js");
const isIdentity = M => M.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-12);
const opTimes = {};
const timed = (name, f) => { const t0 = performance.now(), r = f(); opTimes[name] = (opTimes[name] || 0) + performance.now() - t0; return r; };
function build(node, adapter, cache) {
  cache = cache || new Map();
  if (node.prim) {
    /* the shape before its matrix is shared by params identity (same loft twice) */
    let base = cache.get(node.params);
    if (!base) { base = timed("leaf " + node.prim, () => adapter.makeLeaf(node.prim, node.params)); cache.set(node.params, base); }
    return isIdentity(node.M) ? base : timed("transform", () => adapter.transform(base, node.M));
  }
  const kids = node.kids.map(k => build(k, adapter, cache));
  if (node.op === "union") return kids.length === 1 ? kids[0] : timed("union x" + kids.length, () => adapter.union(kids));
  if (node.op === "cut") return kids.length === 1 ? kids[0] : timed("cut x" + (kids.length - 1), () => adapter.cut(kids[0], kids.slice(1)));
  if (node.op === "common") return timed("common", () => adapter.common(kids[0], kids[1]));
  throw new Error("unknown op " + node.op);
}
module.exports = {build, opTimes};
