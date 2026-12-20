/* Picking a sized design, shared by every gearbox page that auto sizes: the face widths
 * tried, the efficiency band, the smallest safety factor, and the pick among sized
 * candidates. Moved out of planetary_calc.js (its autoDesign) unchanged, so the bevel
 * page picks the same way. No DOM.
 *
 * A candidate is {ok, result}: ok when every check reaches the target, result with
 * checks [{sf, kind}] and eff.forward. Of those that pass and fit (fits(c), say a max
 * diameter), the ones within EFF_BAND of the most efficient count the same, and the
 * smallest box (volumeOf) wins. None pass: of those that fit, the one closest to
 * passing; none fit: the smallest by size(c). */
(function (root) {
  "use strict";
  const FACES_MM = [3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 30];
  const EFF_BAND = 0.005;   /* within 0.5% of the best driven efficiency, the smaller box wins */
  /* the checks a size can fix: all but a lock (friction beats the input) */
  const gates = c => c.kind !== "lock";
  /* the smallest safety factor of the checks f keeps (default: gates) */
  const minSf = (r, f) => r.checks.filter(f || gates).reduce((x, c) => Math.min(x, c.sf), Infinity);
  /* fits(c): true when c fits the page's limits; volumeOf(result): the box's volume;
   * sizeOf(result): what "smallest" means when none fits */
  function pick(cands, fits, volumeOf, sizeOf) {
    fits = fits || (() => true);
    const ok = cands.filter(c => c.ok && fits(c)), room = cands.filter(fits);
    if (!ok.length && room.length) return room.reduce((u, w) => (minSf(w.result) > minSf(u.result) ? w : u));
    if (!ok.length) return cands.reduce((u, w) => (sizeOf(w.result) < sizeOf(u.result) ? w : u));
    const top = Math.max(...ok.map(c => c.result.eff.forward));
    return ok.filter(c => c.result.eff.forward >= top - EFF_BAND).reduce((u, w) => (volumeOf(w.result) < volumeOf(u.result) ? w : u));
  }
  const api = {FACES_MM, EFF_BAND, gates, minSf, pick};
  root.gbox = root.gbox || {};
  root.gbox.sizing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
