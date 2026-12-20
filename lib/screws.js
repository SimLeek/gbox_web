/* Metric screws in printed or milled parts, shared by every gearbox page: sizes, heat-set
 * inserts, standard lengths, one screw hole, and one bolted joint carrying a torque.
 * Moved out of split_ring_housing.js unchanged; each gearbox's housing places the holes.
 * No DOM. */
(function (root) {
  "use strict";
  /* ISO metric coarse. As: tensile stress area (ISO 898-1: pi / 4 x ((d2 + d3) / 2)^2),
   * clr: medium clearance hole (ISO 273), tap: tap drill (d - pitch), dk and k: head
   * diameter and height, max. head: pan (ISO 7045, M1.6 to M10), cheese (DIN 84: ISO
   * 7045 has none under M1.6), socket (ISO 4762: ISO 7045 has none over M10). */
  const SCREWS = [
    {name: "M1", d: 1, As: 0.460, clr: 1.2, tap: 0.75, dk: 2.0, k: 0.7, head: "cheese"},
    {name: "M1.2", d: 1.2, As: 0.732, clr: 1.4, tap: 0.95, dk: 2.3, k: 0.8, head: "cheese"},
    {name: "M1.4", d: 1.4, As: 0.983, clr: 1.6, tap: 1.1, dk: 2.6, k: 0.9, head: "cheese"},
    {name: "M1.6", d: 1.6, As: 1.27, clr: 1.8, tap: 1.25, dk: 3.2, k: 1.3},
    {name: "M2", d: 2, As: 2.07, clr: 2.4, tap: 1.6, dk: 4.0, k: 1.6},
    {name: "M2.5", d: 2.5, As: 3.39, clr: 2.9, tap: 2.05, dk: 5.0, k: 2.1},
    {name: "M3", d: 3, As: 5.03, clr: 3.4, tap: 2.5, dk: 5.6, k: 2.4},
    {name: "M4", d: 4, As: 8.78, clr: 4.5, tap: 3.3, dk: 8.0, k: 3.1},
    {name: "M5", d: 5, As: 14.2, clr: 5.5, tap: 4.2, dk: 9.5, k: 3.7},
    {name: "M6", d: 6, As: 20.1, clr: 6.6, tap: 5.0, dk: 12.0, k: 4.6},
    {name: "M8", d: 8, As: 36.6, clr: 9.0, tap: 6.8, dk: 16.0, k: 6.0},
    {name: "M10", d: 10, As: 58.0, clr: 11.0, tap: 8.5, dk: 20.0, k: 7.5},
    {name: "M12", d: 12, As: 84.3, clr: 13.5, tap: 10.2, dk: 18.0, k: 12.0, head: "socket"}
  ];
  const screwNamed = name => SCREWS.find(s => s.name === name) || null;
  /* least material round a hole for screw s (mm): the user's screw edge, else 2/3 of
   * the diameter, at least the smallest wall */
  const screwEdgeOf = (s, lim) => lim.screwEdge > 0 ? lim.screwEdge : Math.max(lim.smallestWall, 2 * s.d / 3);
  const STEEL_YIELD = 640e6;          /* class 8.8 up to M16, Pa */
  const SHEAR_OF_YIELD = 0.577;       /* von Mises */
  const PLASTIC_YIELD = 46.2e6;       /* PETG (Ultimaker), when none is given */
  /* Heat-set inserts for prints: CNC Kitchen standard brass inserts. L: insert length,
   * hole: hole diameter, wall: least wall round the hole (mm), from the size table on
   * 3DJake's CNC Kitchen insert listings (columns "Length type L", "Hole diameter D3",
   * "Wall thickness min. W"). None listed there for M10. */
  const INSERTS = {M2: {L: 3.0, hole: 3.2, wall: 1.3}, "M2.5": {L: 4.0, hole: 4.0, wall: 1.6}, M3: {L: 5.7, hole: 4.0, wall: 1.6},
                   M4: {L: 8.1, hole: 5.6, wall: 2.1}, M5: {L: 9.5, hole: 6.4, wall: 2.6}, M6: {L: 12.7, hole: 8.0, wall: 3.3},
                   M8: {L: 12.7, hole: 9.7, wall: 3.3}};
  /* screw lengths, mm (ISO 7045 from 3 mm; DIN 84 from 2 mm) */
  const LENGTHS = [2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80];
  const FLOOR = 1;   /* part left under a blind hole, mm */
  /* a floor of 4 mm (M2 and up) that shrinks with smaller screws: 2 x the diameter */
  const floor4 = s => Math.min(4, 2 * s.d);
  /* One screw hole. Tapped: the tap drill (tap it, or let the screw cut its own thread
   * in a print). Insert: the insert's hole, at least the insert deep. nominal: the
   * thread length of a tapped hole. entry: what the screw passes before the part (the
   * foot over an ear), mm. partOf(engage, depth): the part's thickness for a blind
   * hole `depth` deep (null: through). autoFrom(engage): the default depth from the entry
   * (else entry + engage). depth: the hole's depth in the part, and
   * fromEntry: from where the screw goes in. thread: the length that holds (no more than
   * the hole is deep). bearD: the diameter the load bears on in the part. Null when
   * there is no insert of this size. */
  function holeOf(s, spec, lim, nominal, entry, partOf, autoFrom) {
    const ins = spec.insert ? INSERTS[s.name] : null;
    if (spec.insert && !ins) return null;
    entry = entry || 0;
    partOf = partOf || ((engage, depth) => Math.max(engage, depth === null ? 0 : depth + FLOOR));
    const engage = ins ? ins.L : nominal, through = !!spec.through;
    const auto = autoFrom ? autoFrom(engage) : entry + engage;
    const blind = through ? null : (spec.depth === null || spec.depth === undefined ? auto : spec.depth) - entry;
    const part = partOf(engage, blind === null ? null : Math.max(0, blind)), depth = through ? part : blind;
    return {kind: ins ? "insert" : "tap", d: (ins ? ins.hole : s.tap) + spec.xy, engage, depth, through, part, entry,
            fromEntry: entry + depth, auto, thread: Math.max(0, Math.min(engage, depth)), bearD: ins ? ins.hole : s.d,
            wall: Math.max(screwEdgeOf(s, lim), ins ? ins.wall : 0), insert: ins};
  }
  const counterboreDiameter = s => s.dk + 0.5, counterboreDepth = s => s.k + 0.2;
  /* shortest standard screw that engages all of the thread through a part `through` mm
   * thick, and no longer than `most` mm (a blind hole's bottom) */
  const screwLength = (through, thread, most) => LENGTHS.find(l => l >= through + thread - 1e-9 && !(l > most + 1e-9)) || null;
  /* one joint: n screws at radius r (mm) carry torque T (N*m) in shear; the plastic
   * bears on threadLength mm of thread, over the screw's diameter or bearD (mm: an
   * insert's hole). Returns its safety factors. */
  function joint(s, n, r, T, threadLength, plasticYield, bearD) {
    const F = Math.abs(T) / (n * r * 1e-3);
    const tau = F / (s.As * 1e-6), bear = threadLength > 0 ? F / ((bearD || s.d) * threadLength * 1e-6) : Infinity;
    const sfShear = tau > 0 ? SHEAR_OF_YIELD * STEEL_YIELD / tau : Infinity;
    /* no thread holds nothing, unless there is nothing to hold */
    const sfBear = threadLength > 0 ? (bear > 0 ? plasticYield / bear : Infinity) : (F > 0 ? 0 : Infinity);
    return {F, tau, bear, sfShear, sfBear, sf: Math.min(sfShear, sfBear), threadLength};
  }

  /* auto screw size, the same for every housing: the smallest that fits and reaches the
   * target with the holes as asked; else, where inserts were asked for, with tapped holes
   * (a smaller hole: no insert fits there); else the strongest that fits, under the
   * target; else the smallest. judge(s, tapped): {fits, sf}, or null when there is no
   * such hole. Returns {s, found, tapped, fits} */
  function autoScrew(judge, target, insertAsked) {
    const tries = insertAsked ? [false, true] : [false];
    for (const tapped of tries) for (const s of SCREWS) {
      const r = judge(s, tapped);
      if (r && r.fits && r.sf >= target) return {s, found: true, tapped, fits: true};
    }
    let best = null;
    for (const tapped of tries) for (const s of SCREWS) {
      const r = judge(s, tapped);
      if (r && r.fits && (!best || r.sf > best.sf)) best = {s, sf: r.sf, tapped};
    }
    if (best) return {s: best.s, found: false, tapped: best.tapped, fits: true};
    return {s: SCREWS[0], found: false, tapped: insertAsked, fits: false};
  }
  /* a chosen size, kept when it fits (with tapped holes when it has no insert); when it
   * does not fit, the largest smaller size that fits and reaches the target (then the
   * largest that fits), so an obvious fix needs no hand: stepped names the chosen size.
   * Nothing smaller fits: the chosen size, fits false. Returns as autoScrew, locked */
  function chosenScrew(judge, target, s0, insertAsked) {
    const tries = insertAsked ? [false, true] : [false];
    for (const tapped of tries) { const r = judge(s0, tapped); if (r && r.fits) return {s: s0, found: true, tapped, fits: true, locked: true}; }
    const smaller = SCREWS.filter(s => s.d < s0.d).reverse();
    for (const strong of [true, false]) for (const tapped of tries) for (const s of smaller) {
      const r = judge(s, tapped);
      if (r && r.fits && (!strong || r.sf >= target)) return {s, found: true, tapped, fits: true, locked: true, stepped: s0};
    }
    return {s: s0, found: true, tapped: false, fits: false, locked: true};
  }
  const api = {autoScrew, chosenScrew, SCREWS, screwNamed, screwEdgeOf, STEEL_YIELD, SHEAR_OF_YIELD, PLASTIC_YIELD, INSERTS, LENGTHS, FLOOR, floor4, holeOf, counterboreDiameter, counterboreDepth, screwLength, joint};
  root.gbox = root.gbox || {};
  root.gbox.screws = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
