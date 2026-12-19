/* Planetary only: the housed layout for sun in, ring held, carrier out, the one drive
 * built for now (more come later; one keeps this first version small). Screws, inserts,
 * holes and joints are lib/screws.js; carrier plates are lib/carrier_pins.js sizes.
 * No DOM, so node tests can load it.
 *
 *   ring    teeth, a pocket under and over them for the carrier plates, a top lip whose
 *           bore is the carrier hub's plain bearing (its underside takes the plate's end
 *           thrust), and one ear per base screw at the bottom.
 *   base    a plate under the ring with the same ears and a bore for the motor shaft; it
 *           holds the bottom carrier plate in and bolts the ring to the frame.
 *   carrier bottom plate (holed for the sun's shaft) and top plate with a hub up through
 *           the ring's lip; the output holes are in the hub's face. A pin through each
 *           planet, pressed into both plates.
 * Assembly: carrier and planets go into the ring from below (the plates pass the ring's
 * tooth tips), the sun from below, then the base. Every size is in mm, z = 0 at the
 * bottom of the teeth.
 *
 * Screws are sized with the output stuck: the input torque at the ideal ratio reaches
 * the ring and the carrier in full, as split_ring_housing.js sizes its own. */
"use strict";
(function (root) {
  const U = root.gbox || {};
  const SC = typeof module !== "undefined" ? require("../lib/screws.js") : U.screws;
  const CP = typeof module !== "undefined" ? require("../lib/carrier_pins.js") : U.carrierPins;
  const {SCREWS, INSERTS, autoScrew, chosenScrew, screwNamed, screwEdgeOf, PLASTIC_YIELD, holeOf, joint, screwLength} = SC;
  /* clearances, mm (as the split ring's where they mean the same) */
  const L = {pocketPlay: 0.3, axialPlay: 0.2, hubClear: 0.2, ears: 4, outputScrews: 6, hubProud: 1};
  /* output screw counts to try, most first: a small hub takes fewer */
  const OUT_COUNTS = [6, 4, 3];
  const DEFAULTS = {smallestWall: 0.8, screwEdge: null};
  const HOLE_DEFAULTS = {ear: {insert: false, xy: 0, through: true, depth: null}, out: {insert: false, xy: 0, through: false, depth: null}};

  /* output stuck: carrier and ring torques from the input torque, ideal ratio (N*m) */
  function stallTorques(S, P, Tin) {
    const R = S + 2 * P;
    return {ring: Math.abs(Tin) * R / S, carrier: Math.abs(Tin) * (1 + R / S)};
  }

  /* radii and heights that do not depend on the screws. g: {S, P, N, m, x: {s, p, r}, b,
   * t, pin, plate: {centerDistance, rIn, rOut, t, z, hole, rim}, shaftR, limits} */
  function base(g) {
    const lim = Object.assign({}, DEFAULTS, g.limits || {}), problems = [];
    const m = g.m, R = g.S + 2 * g.P, x = g.x || {}, pl = g.plate;
    const ringTip = m * (R / 2 - 1 + (x.r || 0)), ringRoot = m * (R / 2 + 1.25 + (x.r || 0)), Ro = ringRoot + g.t;
    const sunTip = m * (g.S / 2 + 1 + (x.s || 0)), planetTip = m * (g.P / 2 + 1 + (x.p || 0));
    const pocket = Math.max(ringTip, pl.rOut + L.pocketPlay);
    const wallT = Math.max(lim.smallestWall, Math.min(2, m * 2));      /* lip and base, scale with the module */
    const zPlate0 = -(pl.z + pl.t), zRing0 = zPlate0 - L.axialPlay, zTop1 = g.b + pl.z + pl.t;
    const zLip0 = zTop1 + L.axialPlay, zLip1 = zLip0 + wallT;
    const hubR = Math.max(sunTip, pl.centerDistance - pl.hole - pl.rim / 2), lipBore = hubR + L.hubClear;
    const shaftBore = Math.max(g.shaftR > 0 ? g.shaftR + 0.5 : 0, 0.5 * sunTip);
    if (pocket > Ro - lim.smallestWall + 1e-9) problems.push("Carrier plates (" + (+(2 * pl.rOut).toFixed(2)) + " mm) leave under " + lim.smallestWall + " mm of ring wall: thicken the wall.");
    if (lipBore >= pl.rOut - 0.5) problems.push("The ring's top lip overlaps the carrier plate by under 0.5 mm: a bigger pin rim or module.");
    if (pl.rIn > 0 && pl.rIn < sunTip + 0.2) problems.push("The bottom carrier plate's hole (" + (+(2 * pl.rIn).toFixed(2)) + " mm) rubs the sun's tips: a smaller pin or more planet teeth.");
    if (planetTip + pl.centerDistance > ringRoot + 1e-9) problems.push("Planet tips pass the ring root.");
    return {lim, m, R, plateT: pl.t, ringTip, ringRoot, Ro, sunTip, planetTip, pocket, wallT, zPlate0, zRing0, zTop1, zLip0, zLip1, hubR, lipBore,
            hubTop: zLip1 + L.hubProud, shaftBore, baseT: wallT, problems};
  }

  /* holes and screws on that layout; ear screws go up through the base into the ring's
   * ears; output screws into the hub face from above */
  const g0 = b => b.plateT;   /* top plate thickness */
  function place(b, sizes, specs) {
    const lim = b.lim, P = Object.assign({}, b);
    const se = sizes.ear, so = sizes.out;
    P.earHole = holeOf(se, specs.ear, lim, Math.max(Math.min(4, 2 * se.d), 1.5 * se.d), b.baseT);
    P.outHole = holeOf(so, specs.out, lim, 1.5 * so.d, 0);
    /* the hub and top plate under its face: the deepest an output hole can go, less a
     * floor. A small gearbox's hub grows up out of the lip until the hole fits */
    const floorZ = b.zTop1 - g0(b) + 1;
    if (P.outHole) P.hubTop = Math.max(b.hubTop, floorZ + P.outHole.depth);
    P.outRoom = P.hubTop - floorZ;
    if (!P.earHole || !P.outHole) return P;
    P.earT = Math.max(P.earHole.part, se.d * 1.5);
    P.earWidth = Math.max(3 * se.d, se.dk, se.clr + 2 * screwEdgeOf(se, lim));
    P.earScrewR = b.Ro + Math.max(se.dk / 2 + 0.5, P.earHole.d / 2 + P.earHole.wall);
    P.earTip = P.earScrewR + Math.max(se.dk / 2, P.earHole.d / 2 + P.earHole.wall);
    /* output holes in the hub, each keeping its wall to the hub edge */
    P.outR = b.hubR - (P.outHole.d / 2 + P.outHole.wall);
    const spaced = n => 2 * P.outR * Math.sin(Math.PI / n) > P.outHole.d + P.outHole.wall;
    P.outN = OUT_COUNTS.find(spaced) || L.outputScrews;
    P.outFits = P.outR > P.outHole.d / 2 + P.outHole.wall / 2 && spaced(P.outN);
    P.earScrewLength = screwLength(b.baseT, P.earHole.thread, b.baseT + P.earHole.depth);
    return P;
  }

  function design(g, T, target, plasticYield) {
    plasticYield = plasticYield || PLASTIC_YIELD; target = target || 1.5;
    const b = base(g), problems = b.problems.slice(), specs = {};
    for (const k of ["ear", "out"]) specs[k] = Object.assign({}, HOLE_DEFAULTS[k], g.holes && g.holes[k]);
    const locked = {ear: g.screws ? screwNamed(g.screws.ear) : null, out: g.screws ? screwNamed(g.screws.out) : null};
    const tappedSpec = k => Object.assign({}, specs[k], {insert: false});
    /* one joint at a time; the other gets tapped M2 holes, which do not change it */
    const judge = k => (s, tapped) => {
      const sizes = {ear: k === "ear" ? s : SCREWS[4], out: k === "out" ? s : SCREWS[4]};
      const sp = {ear: k === "ear" && !tapped ? specs.ear : tappedSpec("ear"), out: k === "out" && !tapped ? specs.out : tappedSpec("out")};
      const P = place(b, sizes, sp);
      if (!P.earHole || !P.outHole) return null;
      const j = k === "ear" ? joint(s, L.ears, P.earScrewR, T.ring, P.earHole.thread, plasticYield, P.earHole.bearD)
                            : joint(s, P.outN, P.outR, T.carrier, P.outHole.thread, plasticYield, P.outHole.bearD);
      return {fits: k === "ear" || P.outFits, sf: j.sf};
    };
    const names = {ear: "Ring ear screws", out: "Output screws"}, notes = [], used = {};
    /* auto, or a chosen size stepped down when it does not fit (lib/screws.js) */
    const pick = k => (locked[k] ? chosenScrew(judge(k), target, locked[k], !!specs[k].insert) : autoScrew(judge(k), target, !!specs[k].insert));
    const e = pick("ear"), o = pick("out"), sizes = {ear: e.s, out: o.s};
    for (const [k, f] of [["ear", e], ["out", o]]) {
      used[k] = f.tapped ? tappedSpec(k) : specs[k];
      if (f.stepped) notes.push(names[k] + ": " + f.stepped.name + " does not fit, so " + f.s.name + (f.tapped ? " in tapped holes." : "."));
      else if (f.tapped) notes.push(names[k] + ": " + (!f.locked || INSERTS[f.s.name] ? "no heat-set insert fits" : "no " + f.s.name + " heat-set insert listed") + ", so tapped " + f.s.name + " holes.");
    }
    const P = place(b, sizes, used), screws = {};
    screws.ear = Object.assign({n: L.ears, s: sizes.ear, hole: P.earHole, length: P.earScrewLength, locked: !!e.locked},
                               joint(sizes.ear, L.ears, P.earScrewR, T.ring, P.earHole.thread, plasticYield, P.earHole.bearD));
    screws.out = Object.assign({n: P.outN, s: sizes.out, hole: P.outHole, locked: !!o.locked},
                               joint(sizes.out, P.outN, P.outR, T.carrier, P.outHole.thread, plasticYield, P.outHole.bearD));
    if (P.outHole.depth > P.outRoom + 1e-9) problems.push(names.out + ": " + (+P.outHole.depth.toFixed(2)) + " mm holes go deeper than the " + (+P.outRoom.toFixed(2)) + " mm of hub and plate.");
    if (!P.outFits) problems.push(names.out + " (" + sizes.out.name + ") do not fit the " + (+(2 * b.hubR).toFixed(2)) + " mm hub" + (o.locked ? ": a smaller screw, or unlock it." : ", even " + SCREWS[0].name + ": a bigger module."));
    for (const [k, f] of [["ear", e], ["out", o]]) {
      if (!f.found && f.fits) problems.push(names[k] + ": no size from " + SCREWS[0].name + " to " + SCREWS[SCREWS.length - 1].name + " reaches SF " + target + ".");
      else if (f.locked && screws[k].sf < target * (1 - 1e-9)) problems.push(names[k] + ": " + sizes[k].name + " holds SF " + (+screws[k].sf.toFixed(2)) + ", under the target " + target + ": a bigger screw, or unlock it.");
    }
    return {layout: P, screws, holes: used, problems, notes, T};
  }

  const api = {L, OUT_COUNTS, DEFAULTS, HOLE_DEFAULTS, stallTorques, base, place, design, PLASTIC_YIELD, plateRimOf: CP.plateRimOf};
  root.gbox = root.gbox || {};
  root.gbox.planetaryHousing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
