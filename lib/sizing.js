/* Picking a sized design, shared by every gearbox page that auto sizes: the efficiency
 * band, the smallest safety factor, the pick among sized candidates, and the search of
 * an unlocked size (a face width) over a continuous range. Moved out of
 * planetary_calc.js (its autoDesign), so the bevel page picks the same way. No DOM.
 *
 * A candidate is {ok, result}: ok when every check reaches the target, result with
 * checks [{sf, kind}] and eff.forward. Of those that pass and fit (fits(c), say a max
 * diameter), the ones within EFF_BAND of the most efficient count the same, and the
 * smallest box (volumeOf) wins. None pass: of those that fit, the one closest to
 * passing; none fit: the smallest by size(c), then by volume. */
(function (root) {
  "use strict";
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
    /* none fit: the smallest, and of equal ones (a face that does not move the diameter) the least volume */
    if (!ok.length) return cands.reduce((u, w) => { const a = sizeOf(w.result), b = sizeOf(u.result); return a < b - 1e-9 * Math.abs(b) || (a <= b + 1e-9 * Math.abs(b) && volumeOf(w.result) < volumeOf(u.result)) ? w : u; });
    const top = Math.max(...ok.map(c => c.result.eff.forward));
    return ok.filter(c => c.result.eff.forward >= top - EFF_BAND).reduce((u, w) => (volumeOf(w.result) < volumeOf(u.result) ? w : u));
  }
  /* An unlocked size (a face width, a face fraction) searched over [lo, hi], with no
   * list of sizes: a log grid of GRID points, then the best candidate (choose: the pick
   * above) is refined REFINE times, half the last step either side of it each time, so
   * the answer lands within (hi / lo)^(1 / (GRID - 1) / 2^REFINE) of the best on the grid's
   * hill (under 2% for a 1000:1 range). sizeAt(x) sizes one candidate at x; others: already
   * sized candidates to choose among too. Returns the chosen candidate, its x set when it
   * came from here. Only parts bought in set sizes (screws, shafts) come from lists. */
  const GRID = 9, REFINE = 6;
  function searchSize(sizeAt, lo, hi, choose, others) {
    const cands = (others || []).slice(), span = Math.log(hi / lo);
    const at = x => { const c = sizeAt(x); c.x = x; cands.push(c); return c; };
    for (let i = 0; i < GRID; i++) at(lo * Math.exp(span * i / (GRID - 1)));
    let best = choose(cands), step = span / (GRID - 1);
    for (let k = 0; k < REFINE && best.x !== undefined; k++) {
      step /= 2;
      const x0 = best.x;
      for (const x of [x0 * Math.exp(-step), x0 * Math.exp(step)]) if (x >= lo * (1 - 1e-12) && x <= hi * (1 + 1e-12)) at(x);
      best = choose(cands);
    }
    return best;
  }
  const api = {EFF_BAND, GRID, REFINE, gates, minSf, pick, searchSize};
  root.gbox = root.gbox || {};
  root.gbox.sizing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
