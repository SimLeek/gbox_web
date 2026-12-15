/* Split ring gearbox housing for sun 1 in, ring 1 held, ring 2 out: layout (mm) and
 * screw sizes. The same numbers as split_ring_parts.py, which builds the STL parts and
 * the physics test. No DOM, so node tests can load it.
 *
 *   ring 1     teeth, a band and bottom lip under the carrier, a pocket round the bottom
 *              carrier plate, and one ear per sleeve segment with a tapped axial hole.
 *   ring 2     one piece: teeth, a band over the carrier with a groove round the
 *              outside, the top carrier pocket, and a top over the carrier whose face
 *              has the output holes: 6 blind tapped holes between its inner and outer
 *              radius, for bolting on the load. The carrier and planets go in from
 *              below (the top plate passes ring 2's tooth tips).
 *   sleeve     K pie segments. A foot on each ring 1 ear, a lip in ring 2's groove.
 *
 * Screws: steel class 8.8 in printed plastic. Each joint is sized for ring 2 stuck:
 * the input torque at the ideal ratio, so ring 2 sees the full stall torque and ring 1
 * the reaction. The smallest metric size whose screw shear and plastic bearing both
 * reach the target safety factor, and that fits, wins. Ring 1's ear screws carry ring
 * 1's torque into the housing; the output screws carry ring 2's torque into the load.
 *
 * Two sizes come from the user (the page's inputs), since they depend on the printer
 * nozzle or the CNC tool and on the material's tolerances:
 *   smallestWall  thinnest wall the process makes reliably, mm
 *   screwEdge     least material between a screw hole and an outside edge or another
 *                 hole, mm
 */
"use strict";
(function (root) {
  /* clearances and thicknesses, mm (as split_ring_parts.py) */
  const L = {
    clearance: 0.5,              /* end play between the carrier plates and the rings */
    plateThickness: 3,           /* carrier plate */
    lipThickness: 2,             /* ring 1 bottom lip */
    pinClearance: 0.1,           /* planet bore over its pin */
    sleeveThickness: 3,
    sleeveClearance: 0.3,        /* sleeve over the rings */
    grooveDepth: 1.5,            /* sleeve groove in ring 2 */
    grooveHeight: 2.4,
    grooveAboveTeeth: 0.8,       /* groove starts this far above ring 2's teeth */
    lipAxialPlay: 0.2,           /* sleeve lip in the groove, each side */
    pocketPlay: 0.3,             /* carrier pocket round each plate */
    stageGap: 2,
    segments: 4,                 /* sleeve segments, one ring 1 ear each */
    outputScrews: 6,
    segmentGap: 0.3              /* between sleeve segments */
  };
  /* used only when the page gives none: two lines of a 0.4 mm nozzle; 2 mm round M3 and up */
  const DEFAULTS = {smallestWall: 0.8, screwEdge: 2};
  /* ISO metric coarse. As: tensile stress area (ISO 898-1), clr: medium clearance hole
   * (ISO 273), tap: tap drill, dk and k: pan head diameter and height (ISO 7045, max) */
  const SCREWS = [
    {name: "M2", d: 2, As: 2.07, clr: 2.4, tap: 1.6, dk: 4.0, k: 1.6},
    {name: "M2.5", d: 2.5, As: 3.39, clr: 2.9, tap: 2.05, dk: 5.0, k: 2.1},
    {name: "M3", d: 3, As: 5.03, clr: 3.4, tap: 2.5, dk: 5.6, k: 2.4},
    {name: "M4", d: 4, As: 8.78, clr: 4.5, tap: 3.3, dk: 8.0, k: 3.1},
    {name: "M5", d: 5, As: 14.2, clr: 5.5, tap: 4.2, dk: 9.5, k: 3.7},
    {name: "M6", d: 6, As: 20.1, clr: 6.6, tap: 5.0, dk: 12.0, k: 4.6},
    {name: "M8", d: 8, As: 36.6, clr: 9.0, tap: 6.8, dk: 16.0, k: 6.0},
    {name: "M10", d: 10, As: 58.0, clr: 11.0, tap: 8.5, dk: 20.0, k: 7.5}
  ];
  const STEEL_YIELD = 640e6;          /* class 8.8 up to M16, Pa */
  const SHEAR_OF_YIELD = 0.577;       /* von Mises */
  const PLASTIC_YIELD = 46.2e6;       /* PETG (Ultimaker), when none is given */

  const isSun1InRing1HeldRing2Out = d => !!d && d.inp === "s1" && d.fix === "r1" && d.out === "r2";
  const limitsOf = g => {
    const lim = Object.assign({}, DEFAULTS);
    for (const k of Object.keys(DEFAULTS)) if (g && g.limits && g.limits[k] > 0) lim[k] = g.limits[k];
    return lim;
  };

  /* sizes that depend on the screw (s) and the user limits (lim) */
  const earThickness = s => Math.max(4, 1.5 * s.d);          /* ear thickness = thread length */
  const footThickness = s => Math.max(3, s.d);
  /* ear and foot width: the head sits on it, and the clearance hole keeps screwEdge each side */
  const earWidth = (s, lim) => Math.max(10, 3 * s.d, s.dk, s.clr + 2 * lim.screwEdge);
  const earHeadClearance = 0.5;                               /* screw head past the sleeve */
  const earScrewOffset = s => Math.max(4, s.dk / 2 + earHeadClearance);   /* screw center past the sleeve */
  /* ear tip past the screw center: the head sits on the foot, and the hole keeps screwEdge */
  const earTipOffset = (s, lim) => Math.max(s.dk / 2, s.clr / 2 + lim.screwEdge);
  const threadDepth = s => 1.5 * s.d;                         /* output hole tapped depth */
  const counterboreDiameter = s => s.dk + 0.5, counterboreDepth = s => s.k + 0.2;

  /* one joint: n screws at radius r (mm) carry torque T (N*m) in shear; the plastic
   * bears on threadLength mm of thread. Returns its safety factors. */
  function joint(s, n, r, T, threadLength, plasticYield) {
    const F = Math.abs(T) / (n * r * 1e-3);
    const tau = F / (s.As * 1e-6), bear = threadLength > 0 ? F / (s.d * threadLength * 1e-6) : Infinity;
    const sfShear = tau > 0 ? SHEAR_OF_YIELD * STEEL_YIELD / tau : Infinity;
    /* no thread holds nothing, unless there is nothing to hold */
    const sfBear = threadLength > 0 ? (bear > 0 ? plasticYield / bear : Infinity) : (F > 0 ? 0 : Infinity);
    return {F, tau, bear, sfShear, sfBear, sf: Math.min(sfShear, sfBear), threadLength};
  }

  /* radii and heights that do not depend on the screws.
   * g: {S1, P1, S2, P2, N, m1, m2, pinCircleRadius, x: {r1, r2, s1, s2}, h, t, pin, limits}
   * (mm). pinCircleRadius: planet pin centers from the axis (the working center distance).
   * Shifts left out are 0. Bad inputs come back in problems. */
  function base(g) {
    const problems = [];
    const need = ["S1", "P1", "S2", "P2", "m1", "m2", "pinCircleRadius", "h", "pin"];
    const bad = need.filter(k => !(Number.isFinite(g[k]) && g[k] > 0));
    if (bad.length) problems.push("Housing inputs missing or not above 0: " + bad.join(", ") + ".");
    const x = Object.assign({r1: 0, r2: 0, s1: 0, s2: 0}, g.x);
    const lim = limitsOf(g);
    const R1 = 2 * g.P1 + g.S1, R2 = 2 * g.P2 + g.S2;
    const ring1RootRadius = g.m1 * R1 / 2 + (1.25 + x.r1) * g.m1, ring2RootRadius = g.m2 * R2 / 2 + (1.25 + x.r2) * g.m2;
    const pinRadius = g.pin / 2, plateOuterRadius = g.pinCircleRadius + pinRadius + 2;
    const plateInnerRadius = Math.max(0, g.pinCircleRadius - pinRadius - 2);
    const sun1RootRadius = g.m1 * g.S1 / 2 - (1.25 - x.s1) * g.m1, sun2RootRadius = g.m2 * g.S2 / 2 - (1.25 - x.s2) * g.m2;
    const hubRaw = Math.min(sun1RootRadius, sun2RootRadius) - 0.5;
    if (!(hubRaw >= lim.smallestWall)) problems.push("Sun 1 hub radius " + (+hubRaw.toFixed(2)) + " mm is under the smallest wall, " + lim.smallestWall + " mm: the suns are too small.");
    const z0 = 0, z1 = g.h, z2 = g.h + L.stageGap, z3 = 2 * g.h + L.stageGap;
    const zBandBottom = -(L.clearance + L.plateThickness + L.clearance), zRing1Bottom = zBandBottom - L.lipThickness;
    const zBandTop = z3 + L.clearance + L.plateThickness + L.clearance;
    const pocketRadius = plateOuterRadius + L.pocketPlay;
    if (pocketRadius + lim.smallestWall > Math.min(ring1RootRadius, ring2RootRadius))
      problems.push("Carrier pocket leaves under " + lim.smallestWall + " mm (smallest wall) to the ring roots.");
    return {R1, R2, ring1RootRadius, ring2RootRadius, rootRadiusMax: Math.max(ring1RootRadius, ring2RootRadius), pinRadius,
            plateInnerRadius, plateOuterRadius, pocketRadius,
            ringLipInnerRadius: g.pinCircleRadius,   /* ring lips and ring 2's top cover the outer half of each plate */
            hubRadius: Math.max(0, hubRaw), limits: lim, problems,
            z0, z1, z2, z3, zBandBottom, zRing1Bottom, zBandTop,
            zPocketWall1Top: z0 - 2 * L.clearance - 0.5, zPocketWall2Bottom: z3 + 2 * L.clearance + 0.5,
            zGrooveBottom: z3 + L.grooveAboveTeeth, zGrooveTop: z3 + L.grooveAboveTeeth + L.grooveHeight};
  }

  /* thinnest ring wall (mm): the smallest wall, and the sleeve groove with the smallest
   * wall of ring 2 under it */
  function minWall(b) {
    return Math.max(b.limits.smallestWall,
                    b.ring2RootRadius + b.limits.smallestWall + L.grooveDepth + 2 * L.sleeveClearance - b.rootRadiusMax);
  }

  /* layout for a wall and the two screw sizes */
  function place(b, wall, ear, out) {
    const lim = b.limits;
    const outerRadius = b.rootRadiusMax + wall, ring2OuterRadius = outerRadius - L.sleeveClearance;
    const sleeveInnerRadius = outerRadius, sleeveOuterRadius = outerRadius + L.sleeveThickness;
    const earScrewRadius = sleeveOuterRadius + earScrewOffset(ear), earTipRadius = earScrewRadius + earTipOffset(ear, lim);
    const topThickness = Math.max(5, threadDepth(out) + 1);
    const grooveRadius = ring2OuterRadius - L.grooveDepth - L.sleeveClearance;
    return Object.assign({}, b, {wall, outerRadius, ring2OuterRadius, sleeveInnerRadius, sleeveOuterRadius,
      grooveRadius, sleeveLipInnerRadius: grooveRadius + L.sleeveClearance,
      earScrewRadius, earTipRadius, earThickness: earThickness(ear), footThickness: footThickness(ear), earWidth: earWidth(ear, lim),
      zEarTop: b.zRing1Bottom + earThickness(ear),
      topThickness, zTop: b.zBandTop + topThickness, outputScrewRadius: (b.ringLipInnerRadius + ring2OuterRadius) / 2,
      outputThreadDepth: threadDepth(out),
      earAngles: Array.from({length: L.segments}, (_, k) => 2 * Math.PI * (k + 0.5) / L.segments),
      outputAngles: Array.from({length: L.outputScrews}, (_, k) => 2 * Math.PI * (k + 0.5) / L.outputScrews)});
  }

  /* Output holes are blind and tapped in ring 2's top; the load's screw heads sit on
   * the load, not on ring 2. Returns what each hole comes too close to. */
  function fitOutput(P, s) {
    const e = P.limits.screwEdge, why = [];
    if (P.outputScrewRadius - s.tap / 2 < P.ringLipInnerRadius + e) why.push("inner edge");
    if (P.outputScrewRadius + s.tap / 2 > P.ring2OuterRadius - e) why.push("outer edge");
    if (2 * P.outputScrewRadius * Math.sin(Math.PI / L.outputScrews) < s.tap + e) why.push("the next hole");
    return why;
  }
  /* each foot sits on the middle of its sleeve segment, the screw through the foot into the ear */
  function fitEar(P, s) {
    const lim = P.limits, why = [];
    const span = 2 * Math.PI / L.segments - L.segmentGap / P.sleeveOuterRadius;
    if (P.earWidth + lim.smallestWall > 2 * P.sleeveOuterRadius * Math.sin(span / 2)) why.push("ear wider than its sleeve segment");
    if (P.earScrewRadius - s.clr / 2 < P.sleeveOuterRadius + lim.smallestWall) why.push("hole cuts into the sleeve wall");
    if (P.earScrewRadius - s.dk / 2 < P.sleeveOuterRadius) why.push("head hits the sleeve");
    return why;
  }

  /* checks for a pair of sizes, with the geometry they make */
  function trial(b, wall, sizes, T, plasticYield) {
    const P = place(b, Math.max(wall, minWall(b)), sizes.ear, sizes.out);
    return {
      P,
      ear: joint(sizes.ear, L.segments, P.earScrewRadius, T.r1, P.earThickness, plasticYield),
      out: joint(sizes.out, L.outputScrews, P.outputScrewRadius, T.r2, P.outputThreadDepth, plasticYield),
      fitOut: fitOutput(P, sizes.out), fitEar: fitEar(P, sizes.ear)
    };
  }

  /* g as base(); T: {r1, r2} N*m (ring 2 stuck); target SF; plasticYield Pa */
  function design(g, T, target, plasticYield) {
    plasticYield = plasticYield || PLASTIC_YIELD;
    target = target || 1.5;
    const b = base(g), problems = b.problems.slice();
    const pick = ok => {
      for (const s of SCREWS) if (ok(s)) return {s, found: true};
      return {s: SCREWS[SCREWS.length - 1], found: false};
    };
    const M3 = SCREWS[2];
    /* the ear and output joints do not depend on each other, so one pass each */
    const e = pick(s => { const r = trial(b, g.t, {ear: s, out: M3}, T, plasticYield); return !r.fitEar.length && r.ear.sf >= target; });
    const o = pick(s => { const r = trial(b, g.t, {ear: M3, out: s}, T, plasticYield); return !r.fitOut.length && r.out.sf >= target; });
    const sizes = {ear: e.s, out: o.s};
    const r = trial(b, g.t, sizes, T, plasticYield), P = r.P;
    if (r.fitOut.length) problems.push("Output holes (" + sizes.out.name + ") come within " + P.limits.screwEdge + " mm (screw edge) of ring 2's top " + r.fitOut.join(", ") + ".");
    if (r.fitEar.length) problems.push("Ring 1 ears (" + sizes.ear.name + "): " + r.fitEar.join(", ") + ".");
    const names = {ear: "Ring 1 ear screws", out: "Output screws"};
    for (const [k, f] of [["ear", e], ["out", o]]) if (!f.found) problems.push(names[k] + ": no size up to " + SCREWS[SCREWS.length - 1].name + " fits and reaches SF " + target + ".");
    return {layout: P, screws: {ear: Object.assign({n: L.segments, s: sizes.ear}, r.ear), out: Object.assign({n: L.outputScrews, s: sizes.out}, r.out)},
            minWall: minWall(b), wallRaised: P.wall > g.t + 1e-9, problems, T};
  }

  /* ring 2 stuck: ideal torques from the input torque, N*m. Null when ring 2 turns with
   * ring 1 (equal speeds, ratio 0), since then ring 2 carries no output torque. */
  function stallTorques(k, Tin) {
    const den = k.s1 - k.r1, num = k.r2 - k.r1;
    if (!(Math.abs(den) > 1e-12) || !(Math.abs(num) > 1e-12 * Math.abs(den))) return null;
    const ratio = num / den, Tr2 = -Tin / ratio;
    return {s1: Tin, r2: Tr2, r1: -Tin - Tr2};
  }

  const api = {L, DEFAULTS, SCREWS, STEEL_YIELD, SHEAR_OF_YIELD, PLASTIC_YIELD, isSun1InRing1HeldRing2Out, base, place, minWall, joint,
               fitOutput, fitEar, design, stallTorques,
               earThickness, footThickness, earWidth, earScrewOffset, earTipOffset, threadDepth, counterboreDiameter, counterboreDepth};
  root.gbox = root.gbox || {};
  root.gbox.splitHousing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
