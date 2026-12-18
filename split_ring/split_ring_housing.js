/* Split ring gearbox housing for sun 1 in, ring 1 held, ring 2 out: layout (mm) and
 * screw sizes. With no inserts and 0 hole clearances, the same numbers as
 * split_ring_parts.py, which builds the physics test (it leaves the screw holes out).
 * No DOM, so node tests can load it.
 *
 *   ring 1     teeth, a band and bottom lip under the carrier, a pocket round the bottom
 *              carrier plate, and one ear per sleeve segment with an axial hole through
 *              it: tapped, or for a heat-set insert.
 *   ring 2     one piece: teeth, a band over the carrier with a groove round the
 *              outside, the top carrier pocket, and a top over the carrier whose face
 *              has the output holes: 6 blind holes (tapped, or for heat-set inserts)
 *              between its inner and outer radius, for bolting on the load. The
 *              carrier and planets go in from below (the top plate passes ring 2's
 *              tooth tips).
 *   sleeve     K pie segments. A foot on each ring 1 ear, with a clearance hole for its
 *              screw, and a lip in ring 2's groove.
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
 *                 hole, mm. None given: 2/3 of the screw's diameter, at least the
 *                 smallest wall (2 mm round M3)
 *
 * Small screws make small parts: the ear, foot and sleeve sizes that had fixed floors
 * (sized round M2 and M3) shrink below M2 with the screw, so M1 makes a gearbox a few
 * mm across smaller. M2 and up come out as before.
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
  /* used only when the page gives none: two lines of a 0.4 mm nozzle; screw edge: null =
   * by screw size (screwEdgeOf) */
  const DEFAULTS = {smallestWall: 0.8, screwEdge: null};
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

  const isSun1InRing1HeldRing2Out = d => !!d && d.inp === "s1" && d.fix === "r1" && d.out === "r2";
  const limitsOf = g => {
    const lim = Object.assign({}, DEFAULTS);
    for (const k of Object.keys(DEFAULTS)) if (g && g.limits && g.limits[k] > 0) lim[k] = +g.limits[k];
    /* g.scale: module / 1 mm, for the thicknesses that go with the gears */
    if (g && g.scale > 0) lim.scale = +g.scale;
    return lim;
  };

  /* Heat-set inserts for prints: CNC Kitchen standard brass inserts. L: insert length,
   * hole: hole diameter, wall: least wall round the hole (mm), from the size table on
   * 3DJake's CNC Kitchen insert listings (columns "Length type L", "Hole diameter D3",
   * "Wall thickness min. W"). None listed there for M10. */
  const INSERTS = {M2: {L: 3.0, hole: 3.2, wall: 1.3}, "M2.5": {L: 4.0, hole: 4.0, wall: 1.6}, M3: {L: 5.7, hole: 4.0, wall: 1.6},
                   M4: {L: 8.1, hole: 5.6, wall: 2.1}, M5: {L: 9.5, hole: 6.4, wall: 2.6}, M6: {L: 12.7, hole: 8.0, wall: 3.3},
                   M8: {L: 12.7, hole: 9.7, wall: 3.3}};
  /* screw lengths, mm (ISO 7045 from 3 mm; DIN 84 from 2 mm) */
  const LENGTHS = [2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80];
  /* hole options for the ear and output joints: insert (heat-set, prints only), xy: added
   * to each hole's diameter (mm, may be below 0), through: the hole goes through the whole
   * part (the ear, or ring 2's top), depth: else how deep it goes from where the screw
   * goes in (the foot's top for the ears, ring 2's top face for the output), mm; null =
   * the default, which takes the whole thread or insert. Ears go through by default
   * (easy to tap, as before), output holes are blind. */
  const HOLE_DEFAULTS = {ear: {insert: false, xy: 0, through: true, depth: null},
                         out: {insert: false, xy: 0, through: false, depth: null}};
  const holeSpecsOf = g => {
    const out = {};
    for (const k of ["ear", "out"]) {
      const h = Object.assign({}, HOLE_DEFAULTS[k], g && g.holes && g.holes[k]);
      const depth = h.depth === null || h.depth === undefined || h.depth === "" || !Number.isFinite(+h.depth) ? null : +h.depth;
      out[k] = {insert: !!h.insert, xy: Number.isFinite(+h.xy) ? +h.xy : 0, through: !!h.through, depth};
    }
    return out;
  };
  const FLOOR = 1;   /* part left under a blind hole, mm */

  /* sizes that depend on the screw (s) and the user limits (lim) */
  /* a floor of 4 mm (M2 and up) that shrinks with smaller screws: 2 x the diameter */
  const floor4 = s => Math.min(4, 2 * s.d);
  const earThread = s => Math.max(floor4(s), 1.5 * s.d);     /* tapped ear: thread length */
  const threadDepth = s => 1.5 * s.d;                         /* output hole tapped depth */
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
  /* ear and ring 2 top thickness for a hole's engaged length and blind depth (null: through) */
  const earPart = (engage, depth) => Math.max(1, engage, depth === null ? 0 : depth + FLOOR);
  const topPart = (engage, depth) => Math.max(5, (depth === null ? engage : depth) + FLOOR);
  const earThickness = (s, hole) => hole ? hole.part : earThread(s);
  const footThickness = s => Math.max(s.d, Math.min(3, 1.5 * s.d));
  /* the foot's clearance hole, with the ear's xy */
  const footHole = (s, spec) => s.clr + (spec ? spec.xy : 0);
  /* ear and foot width: the head sits on it, and each hole keeps its wall each side */
  const earWidth = (s, lim, hole, spec) => Math.max(Math.min(10, 5 * s.d), 3 * s.d, s.dk, footHole(s, spec) + 2 * screwEdgeOf(s, lim), hole ? hole.d + 2 * hole.wall : 0);
  const earHeadClearance = 0.5;                               /* screw head past the sleeve */
  const earScrewOffset = s => Math.max(floor4(s), s.dk / 2 + earHeadClearance);   /* screw center past the sleeve */
  /* ear tip past the screw center: the head sits on the foot, and each hole keeps its wall */
  const earTipOffset = (s, lim, hole, spec) => Math.max(s.dk / 2, footHole(s, spec) / 2 + screwEdgeOf(s, lim), hole ? hole.d / 2 + hole.wall : 0);
  /* sleeve wall and its groove in ring 2 (mm): 3 and 1.5 at module 1 (lim.scale: module /
   * 1 mm; none known yet: as module 1), so thinner for small gears and thicker for big;
   * at most 1.5 and 0.75 x the ear screw (the foot on the ear is part of the sleeve);
   * at least the smallest wall */
  const scaleOf = lim => (lim.scale > 0 ? lim.scale : 1);
  const sleeveThicknessOf = (s, lim) => Math.max(lim.smallestWall, Math.min(L.sleeveThickness * scaleOf(lim), 1.5 * s.d));
  const grooveDepthOf = (s, lim) => Math.max(lim.smallestWall, Math.min(L.grooveDepth * scaleOf(lim), 0.75 * s.d));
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
    const pinRadius = g.pin / 2, plateOuterRadius = g.pinCircleRadius + pinRadius + Math.min(2, g.pin);   /* the plate rim: SR plateRimOf */
    const plateInnerRadius = Math.max(0, g.pinCircleRadius - pinRadius - 2);
    const sun1RootRadius = g.m1 * g.S1 / 2 - (1.25 - x.s1) * g.m1, sun2RootRadius = g.m2 * g.S2 / 2 - (1.25 - x.s2) * g.m2;
    const hubRaw = Math.min(sun1RootRadius, sun2RootRadius) - 0.5;
    if (!(hubRaw >= lim.smallestWall)) problems.push("Sun 1 hub radius " + (+hubRaw.toFixed(2)) + " mm is under the smallest wall, " + lim.smallestWall + " mm: the suns are too small.");
    const z0 = 0, z1 = g.h, z2 = g.h + L.stageGap, z3 = 2 * g.h + L.stageGap;
    /* carrier plates as the calc sizes them (g.plateThickness, in step with the module),
     * and ring 1's lip scaled the same way (g.scale: module / 1 mm), at least the smallest
     * wall; L's values are the module 1 ones */
    const plateT = g.plateThickness > 0 ? g.plateThickness : L.plateThickness;
    const lipT = g.scale > 0 ? Math.max(lim.smallestWall, L.lipThickness * g.scale) : L.lipThickness;
    const zBandBottom = -(L.clearance + plateT + L.clearance), zRing1Bottom = zBandBottom - lipT;
    const zBandTop = z3 + L.clearance + plateT + L.clearance;
    const pocketRadius = plateOuterRadius + L.pocketPlay;
    if (pocketRadius + lim.smallestWall > Math.min(ring1RootRadius, ring2RootRadius))
      problems.push("Carrier pocket leaves under " + lim.smallestWall + " mm (smallest wall) to the ring roots.");
    return {R1, R2, ring1RootRadius, ring2RootRadius, rootRadiusMax: Math.max(ring1RootRadius, ring2RootRadius), pinRadius,
            plateInnerRadius, plateOuterRadius, pocketRadius,
            ringLipInnerRadius: g.pinCircleRadius,   /* ring lips and ring 2's top cover the outer half of each plate */
            hubRadius: Math.max(0, hubRaw), limits: lim, problems, plateThickness: plateT, lipThickness: lipT,
            z0, z1, z2, z3, zBandBottom, zRing1Bottom, zBandTop,
            zPocketWall1Top: z0 - 2 * L.clearance - 0.5, zPocketWall2Bottom: z3 + 2 * L.clearance + 0.5,
            zGrooveBottom: z3 + L.grooveAboveTeeth, zGrooveTop: z3 + L.grooveAboveTeeth + L.grooveHeight};
  }

  /* thinnest ring wall (mm): the smallest wall, and the sleeve groove (for ear screw s;
   * none: M2 and up) with the smallest wall of ring 2 under it */
  function minWall(b, s) {
    const groove = s ? grooveDepthOf(s, b.limits) : L.grooveDepth;
    return Math.max(b.limits.smallestWall,
                    b.ring2RootRadius + b.limits.smallestWall + groove + 2 * L.sleeveClearance - b.rootRadiusMax);
  }
  /* radial build from the bigger ring root out to the sleeve, mm, at the thinnest wall
   * for ear screw s, when ring 2's root is the bigger one (most designs): what a body
   * diameter limit leaves for the teeth */
  function bodyBuild(lim, s) {
    lim = Object.assign({}, DEFAULTS, lim);
    return Math.max(lim.smallestWall, lim.smallestWall + grooveDepthOf(s, lim) + 2 * L.sleeveClearance) + sleeveThicknessOf(s, lim);
  }

  /* layout for a wall, the two screw sizes and the hole options (holeSpecsOf). A size
   * with no insert gets a tapped hole here; trial() says so. */
  function place(b, wall, ear, out, specs) {
    const lim = b.limits, sp = specs || holeSpecsOf(null);
    const tapped = k => Object.assign({}, sp[k], {insert: false});
    const footT = footThickness(ear);
    /* a blind ear hole's default takes the shortest stock screw, so one fits */
    const earAuto = engage => screwLength(footT, engage) || footT + engage;
    const earHole = holeOf(ear, sp.ear, lim, earThread(ear), footT, earPart, earAuto) || holeOf(ear, tapped("ear"), lim, earThread(ear), footT, earPart, earAuto);
    const outHole = holeOf(out, sp.out, lim, threadDepth(out), 0, topPart) || holeOf(out, tapped("out"), lim, threadDepth(out), 0, topPart);
    const outerRadius = b.rootRadiusMax + wall, ring2OuterRadius = outerRadius - L.sleeveClearance;
    const sleeveThickness = sleeveThicknessOf(ear, lim), grooveDepth = grooveDepthOf(ear, lim);
    const sleeveInnerRadius = outerRadius, sleeveOuterRadius = outerRadius + sleeveThickness;
    const earScrewRadius = sleeveOuterRadius + earScrewOffset(ear), earTipRadius = earScrewRadius + earTipOffset(ear, lim, earHole, sp.ear);
    const topThickness = outHole.part;
    const grooveRadius = ring2OuterRadius - grooveDepth - L.sleeveClearance;
    const earT = earThickness(ear, earHole);
    return Object.assign({}, b, {wall, outerRadius, ring2OuterRadius, sleeveInnerRadius, sleeveOuterRadius, sleeveThickness, grooveDepth,
      grooveRadius, sleeveLipInnerRadius: grooveRadius + L.sleeveClearance,
      earScrewRadius, earTipRadius, earThickness: earT, footThickness: footT, earWidth: earWidth(ear, lim, earHole, sp.ear),
      zEarTop: b.zRing1Bottom + earT,
      topThickness, zTop: b.zBandTop + topThickness, outputScrewRadius: (b.ringLipInnerRadius + ring2OuterRadius) / 2,
      outputThreadDepth: outHole.thread, outputHoleDepth: Math.max(0, outHole.depth),
      earHole, outHole, footHoleDiameter: footHole(ear, sp.ear),
      earScrewLength: screwLength(footT, Math.min(earHole.thread, earT), earHole.through ? Infinity : footT + Math.max(0, earHole.depth)),
      earScrewShortest: screwLength(footT, Math.min(earHole.thread, earT)),
      earAngles: Array.from({length: L.segments}, (_, k) => 2 * Math.PI * (k + 0.5) / L.segments),
      outputAngles: Array.from({length: L.outputScrews}, (_, k) => 2 * Math.PI * (k + 0.5) / L.outputScrews)});
  }

  /* Output holes are blind, tapped or with inserts, in ring 2's top; the load's screw
   * heads sit on the load, not on ring 2. Returns what each hole comes too close to. */
  function fitOutput(P, s) {
    const h = P.outHole || {d: s.tap, wall: screwEdgeOf(s, P.limits)}, e = h.wall, why = [];
    if (P.outputScrewRadius - h.d / 2 < P.ringLipInnerRadius + e) why.push("inner edge");
    if (P.outputScrewRadius + h.d / 2 > P.ring2OuterRadius - e) why.push("outer edge");
    if (2 * P.outputScrewRadius * Math.sin(Math.PI / L.outputScrews) < h.d + e) why.push("the next hole");
    return why;
  }
  /* each foot sits on the middle of its sleeve segment, the screw through the foot into the ear */
  function fitEar(P, s) {
    const lim = P.limits, why = [], hole = Math.max(P.footHoleDiameter || s.clr, P.earHole ? P.earHole.d : 0);
    const span = 2 * Math.PI / L.segments - L.segmentGap / P.sleeveOuterRadius;
    if (P.earWidth + lim.smallestWall > 2 * P.sleeveOuterRadius * Math.sin(span / 2)) why.push("ear wider than its sleeve segment");
    if (P.earScrewRadius - hole / 2 < P.sleeveOuterRadius + lim.smallestWall) why.push("hole cuts into the sleeve wall");
    if (P.earScrewRadius - s.dk / 2 < P.sleeveOuterRadius) why.push("head hits the sleeve");
    return why;
  }

  /* checks for a pair of sizes and the hole options, with the geometry they make.
   * noInsert lists the joints that asked for an insert this size has none of. */
  function trial(b, wall, sizes, T, plasticYield, specs) {
    const sp = specs || holeSpecsOf(null);
    const P = place(b, Math.max(wall, minWall(b, sizes.ear)), sizes.ear, sizes.out, sp);
    const noInsert = ["ear", "out"].filter(k => sp[k].insert && !INSERTS[sizes[k].name]);
    return {
      P, noInsert,
      ear: joint(sizes.ear, L.segments, P.earScrewRadius, T.r1, Math.min(P.earHole.thread, P.earThickness), plasticYield, P.earHole.bearD),
      out: joint(sizes.out, L.outputScrews, P.outputScrewRadius, T.r2, P.outHole.thread, plasticYield, P.outHole.bearD),
      fitOut: fitOutput(P, sizes.out), fitEar: fitEar(P, sizes.ear)
    };
  }

  /* g as base(), plus holes: {ear, out} as holeSpecsOf, and screws: {ear, out}, each a
   * size name (locked: used as is, with a problem when it fits badly or holds under the
   * target) or null (auto: the smallest that fits and holds); T: {r1, r2} N*m (ring 2
   * stuck); target SF; plasticYield Pa */
  function design(g, T, target, plasticYield) {
    plasticYield = plasticYield || PLASTIC_YIELD;
    target = target || 1.5;
    const b = base(g), problems = b.problems.slice(), sp = holeSpecsOf(g);
    const locked = {ear: g.screws ? screwNamed(g.screws.ear) : null, out: g.screws ? screwNamed(g.screws.out) : null};
    const pick = (k, ok) => {
      if (locked[k]) return {s: locked[k], found: true, locked: true};
      for (const s of SCREWS) if (ok(s)) return {s, found: true};
      return {s: SCREWS[SCREWS.length - 1], found: false};
    };
    const M3 = screwNamed("M3");
    /* sizes are picked with the default depths, so a shallow hole the user set shows as
     * its own problem rather than pushing the screw size up */
    const pickSpecs = {ear: Object.assign({}, sp.ear, {depth: null}), out: Object.assign({}, sp.out, {depth: null})};
    /* the ear and output joints do not depend on each other, so one pass each */
    const e = pick("ear", s => { const r = trial(b, g.t, {ear: s, out: M3}, T, plasticYield, pickSpecs); return !r.noInsert.includes("ear") && !r.fitEar.length && r.ear.sf >= target; });
    const o = pick("out", s => { const r = trial(b, g.t, {ear: M3, out: s}, T, plasticYield, pickSpecs); return !r.noInsert.includes("out") && !r.fitOut.length && r.out.sf >= target; });
    const sizes = {ear: e.s, out: o.s};
    const r = trial(b, g.t, sizes, T, plasticYield, sp), P = r.P;
    const names = {ear: "Ring 1 ear screws", out: "Output screws"};
    /* problems from the hole settings (XY, depth, through all, inserts): shown with them.
     * Edge room and screw size problems come from screw edge and torque */
    const holeProblems = [];
    const n2 = v => +v.toFixed(2);
    /* a locked screw's problems show with its selector, among the hole problems */
    const sizeProblems = {ear: e.locked ? holeProblems : problems, out: o.locked ? holeProblems : problems};
    if (r.fitOut.length) sizeProblems.out.push("Output holes (" + sizes.out.name + ") come within " + n2(P.outHole.wall) + " mm of ring 2's top " + r.fitOut.join(", ") + ".");
    if (r.fitEar.length) sizeProblems.ear.push("Ring 1 ears (" + sizes.ear.name + "): " + r.fitEar.join(", ") + ".");
    for (const [k, f] of [["ear", e], ["out", o]]) if (f.locked && r[k].sf < target * (1 - 1e-9))
      holeProblems.push(names[k] + ": " + sizes[k].name + " holds SF " + n2(r[k].sf) + ", under the target " + target + ": pick a bigger screw or unlock it.");
    for (const k of r.noInsert) holeProblems.push(names[k] + ": no " + sizes[k].name + " heat-set insert listed, so tapped holes.");
    for (const [k, h] of [["ear", P.earHole], ["out", P.outHole]]) {
      const need = n2(h.auto) + " mm or tick Through all";
      if (!(h.d > 0)) holeProblems.push(names[k] + ": hole " + n2(h.d) + " mm across; raise XY clearance.");
      if (!(h.depth > 0)) holeProblems.push(names[k] + ": holes " + n2(h.fromEntry) + " mm deep " +
        (h.entry > 0 ? "stop in the sleeve feet (" + n2(h.entry) + " mm) and miss ring 1's ears" : "hold nothing") + "; deepen to " + need + ".");
      else if (h.kind === "insert" && h.depth < h.engage - 1e-9) holeProblems.push(names[k] + ": inserts stand " + n2(h.engage - h.depth) + " mm proud; deepen to " + need + ".");
      else if (h.thread < h.engage - 1e-9) holeProblems.push(names[k] + ": " + n2(h.thread) + " of " + n2(h.engage) + " mm thread holds; deepen to " + need + ".");
    }
    if (!P.earScrewLength && P.earHole.depth > 0) holeProblems.push(names.ear + ": no standard " + sizes.ear.name + " length fits the " + n2(P.earHole.fromEntry) +
      " mm blind holes" + (P.earScrewShortest ? " (" + sizes.ear.name + " \u00d7 " + P.earScrewShortest + " mm bottoms out); deepen to " + n2(P.footThickness + P.earScrewShortest) + " mm" : "") + " or tick Through all.");
    for (const [k, f] of [["ear", e], ["out", o]]) if (!f.found) problems.push(names[k] + ": no size from " + SCREWS[0].name + " to " + SCREWS[SCREWS.length - 1].name + " fits and reaches SF " + target + ".");
    problems.push(...holeProblems);
    return {layout: P, screws: {ear: Object.assign({n: L.segments, s: sizes.ear, hole: P.earHole, length: P.earScrewLength, locked: !!e.locked}, r.ear),
                                out: Object.assign({n: L.outputScrews, s: sizes.out, hole: P.outHole, locked: !!o.locked}, r.out)},
            holes: sp, minWall: minWall(b, sizes.ear), wallRaised: P.wall > g.t + 1e-9, problems, holeProblems, T};
  }

  /* ring 2 stuck: ideal torques from the input torque, N*m. Null when ring 2 turns with
   * ring 1 (equal speeds, ratio 0), since then ring 2 carries no output torque. */
  function stallTorques(k, Tin) {
    const den = k.s1 - k.r1, num = k.r2 - k.r1;
    if (!(Math.abs(den) > 1e-12) || !(Math.abs(num) > 1e-12 * Math.abs(den))) return null;
    const ratio = num / den, Tr2 = -Tin / ratio;
    return {s1: Tin, r2: Tr2, r1: -Tin - Tr2};
  }

  const api = {L, DEFAULTS, SCREWS, screwNamed, screwEdgeOf, sleeveThicknessOf, grooveDepthOf, bodyBuild, INSERTS, LENGTHS, HOLE_DEFAULTS, STEEL_YIELD, SHEAR_OF_YIELD, PLASTIC_YIELD, isSun1InRing1HeldRing2Out, base, place, minWall, joint,
               fitOutput, fitEar, design, stallTorques, holeSpecsOf, holeOf, screwLength, earPart, topPart, FLOOR,
               earThread, earThickness, footThickness, footHole, earWidth, earScrewOffset, earTipOffset, threadDepth, counterboreDiameter, counterboreDepth};
  root.gbox = root.gbox || {};
  root.gbox.splitHousing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
