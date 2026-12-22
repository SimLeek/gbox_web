/* Round shapes as flat facets, shared by every page that builds solids: as many round a
 * full circle as keep each flat within FACET_TOL mm of the true circle (sagitta
 * r (1 - cos(pi / n))), n = pi / acos(1 - tol / r), even, 12 at least. A hole's corners sit
 * at r / cos(pi / n) (holeRadius), so its flats touch the true radius and it is never
 * undersize. A fixed tolerance, not the tool's width: printers and mills place a point far
 * finer than their nozzle or bit is wide. Moved out of bevel/bevel_solids.js unchanged.
 * No DOM. */
"use strict";
(function (root) {
const FACET_TOL = 0.01, FACETS_MIN = 12, FACETS_MAX = 2000;
function facetsFor(r) {
  if (!(r > FACET_TOL)) return FACETS_MIN;
  const n = Math.ceil(Math.PI / Math.acos(1 - FACET_TOL / r));
  return Math.min(FACETS_MAX, Math.max(FACETS_MIN, n + (n % 2)));
}
/* corner radius of a round hole of radius r drawn with facetsFor(r) flats */
const holeRadius = r => r / Math.cos(Math.PI / facetsFor(r));
const api = {FACET_TOL, FACETS_MIN, FACETS_MAX, facetsFor, holeRadius};
root.gbox = root.gbox || {};
root.gbox.facets = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
