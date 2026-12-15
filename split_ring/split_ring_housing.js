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
 * reach the target safety factor wins. Ring 1's ear screws carry ring 1's torque into
 * the housing; the output screws carry ring 2's torque into the load.
 */
"use strict";
(function (root) {
  /* clearances and thicknesses, mm (as split_ring_parts.py) */
  const L = {CL: 0.5, TP: 3, TL: 2, PIN_CLR: 0.1, SLV_T: 3, SLV_CLR: 0.3, GRV_D: 1.5, GRV_H: 2.4, LIP_AX: 0.2,
             SLOT_PLAY: 0.3, GAP: 2, SEGMENTS: 4, N_OUT: 6};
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

  const isHoused = d => !!d && d.inp === "s1" && d.fix === "r1" && d.out === "r2";

  /* sizes that depend on the screw */
  const earT = s => Math.max(4, 1.5 * s.d);          /* ear thickness = thread length */
  const footT = s => Math.max(3, s.d);
  const earW = s => Math.max(10, 3 * s.d);
  const earHole = s => Math.max(4, s.dk / 2 + 0.5);   /* screw center past the sleeve */
  const thread = s => 1.5 * s.d;                      /* output hole tapped depth */
  const cbD = s => s.dk + 0.5, cbH = s => s.k + 0.2;  /* counterbore */

  /* one joint: n screws at radius r (mm) carry torque T (N*m) in shear; the plastic
   * bears on Lb mm of thread. Returns its safety factors. */
  function joint(s, n, r, T, Lb, plasticYield) {
    const F = Math.abs(T) / (n * r * 1e-3);
    const tau = F / (s.As * 1e-6), bear = Lb > 0 ? F / (s.d * Lb * 1e-6) : Infinity;
    const sfShear = tau > 0 ? SHEAR_OF_YIELD * STEEL_YIELD / tau : Infinity;
    const sfBear = Lb > 0 ? (bear > 0 ? plasticYield / bear : Infinity) : 0;
    return {F, tau, bear, sfShear, sfBear, sf: Math.min(sfShear, sfBear), Lb};
  }

  /* radii and heights that do not depend on the screws.
   * g: {S1, P1, S2, P2, N, m1, m2, cd, x: {r1, r2, s1, s2}, h, t, pin, lining} (mm) */
  function base(g) {
    const R1 = 2 * g.P1 + g.S1, R2 = 2 * g.P2 + g.S2;
    const r1Root = g.m1 * R1 / 2 + (1.25 + g.x.r1) * g.m1, r2Root = g.m2 * R2 / 2 + (1.25 + g.x.r2) * g.m2;
    const pr = g.pin / 2, plateOut = g.cd + pr + 2, plateIn = Math.max(0, g.cd - pr - 2);
    const rs1 = g.m1 * g.S1 / 2 - (1.25 - g.x.s1) * g.m1, rs2 = g.m2 * g.S2 / 2 - (1.25 - (g.x.s2 || 0)) * g.m2;
    const z0 = 0, z1 = g.h, z2 = g.h + L.GAP, z3 = 2 * g.h + L.GAP;
    const zb = -(L.CL + L.TP + L.CL), zl = zb - L.TL, zt = z3 + L.CL + L.TP + L.CL;
    return {R1, R2, r1Root, r2Root, rootMax: Math.max(r1Root, r2Root), pr, plateIn, plateOut, rSlot: plateOut + L.SLOT_PLAY,
            rLip: g.cd, hubR: Math.min(rs1, rs2) - 0.5,
            z0, z1, z2, z3, zb, zl, zt, zw1: z0 - 2 * L.CL - 0.5, zw2: z3 + 2 * L.CL + 0.5,
            zg0: z3 + 0.8, zg1: z3 + 0.8 + L.GRV_H};
  }

  /* smallest wall (mm) the sleeve groove needs: 1 mm of ring 2 under it */
  function minWall(b) {
    return b.r2Root + 1 + L.GRV_D + 2 * L.SLV_CLR - b.rootMax;
  }

  /* layout for a wall t and the two screw sizes */
  function place(b, t, ear, out) {
    const Rout = b.rootMax + t, R2out = Rout - L.SLV_CLR, sIn = Rout, sOut = Rout + L.SLV_T;
    const rEh = sOut + earHole(ear), rEar = rEh + earHole(ear);
    const tc = Math.max(5, thread(out) + 1);
    return Object.assign({}, b, {t, Rout, R2out, sIn, sOut, grvR: R2out - L.GRV_D - L.SLV_CLR, lipIn: R2out - L.GRV_D,
      rEh, rEar, earT: earT(ear), footT: footT(ear), earW: earW(ear), ze1: b.zl + earT(ear),
      tc, ztop: b.zt + tc, rOut: (b.rLip + R2out) / 2, outThread: thread(out),
      earAngles: Array.from({length: L.SEGMENTS}, (_, k) => 2 * Math.PI * (k + 0.5) / L.SEGMENTS),
      outAngles: Array.from({length: L.N_OUT}, (_, k) => 2 * Math.PI * (k + 0.5) / L.N_OUT)});
  }

  /* checks for a pair of sizes, with the geometry they make */
  function trial(b, t, sz, T, plasticYield) {
    const P = place(b, Math.max(t, minWall(b)), sz.ear, sz.out);
    return {
      P,
      ear: joint(sz.ear, L.SEGMENTS, P.rEh, T.r1, P.earT, plasticYield),
      out: joint(sz.out, L.N_OUT, P.rOut, T.r2, P.outThread, plasticYield),
      fitOut: P.rOut - sz.out.tap / 2 >= b.rLip + 1 && P.rOut + sz.out.tap / 2 <= P.R2out - 1
    };
  }

  /* g as base(); T: {r1, r2} N*m (ring 2 stuck); target SF; plasticYield Pa */
  function design(g, T, target, plasticYield) {
    plasticYield = plasticYield || PLASTIC_YIELD;
    target = target || 1.5;
    const b = base(g), problems = [];
    const pick = (key, ok) => {
      for (const s of SCREWS) if (ok(s)) return {s, found: true};
      return {s: SCREWS[SCREWS.length - 1], found: false};
    };
    const M3 = SCREWS[2];
    const sz = {ear: M3, out: M3}, found = {};
    for (let pass = 0; pass < 2; pass++) {
      const e = pick("ear", s => trial(b, g.t, Object.assign({}, sz, {ear: s}), T, plasticYield).ear.sf >= target);
      const o = pick("out", s => { const r = trial(b, g.t, Object.assign({}, sz, {out: s}), T, plasticYield); return r.fitOut && r.out.sf >= target; });
      sz.ear = e.s; sz.out = o.s; found.ear = e.found; found.out = o.found;
    }
    const r = trial(b, g.t, sz, T, plasticYield), P = r.P;
    if (b.rSlot + 0.8 > Math.min(b.r1Root, b.r2Root)) problems.push("Carrier pocket leaves under 0.8 mm to the ring roots.");
    if (!r.fitOut) problems.push("The output holes do not fit in ring 2's top.");
    const names = {ear: "Ring 1 ear screws", out: "Output screws"};
    for (const k of ["ear", "out"]) if (!found[k]) problems.push(names[k] + ": no size up to " + SCREWS[SCREWS.length - 1].name + " reaches SF " + target + ".");
    return {layout: P, screws: {ear: Object.assign({n: L.SEGMENTS, s: sz.ear}, r.ear), out: Object.assign({n: L.N_OUT, s: sz.out}, r.out)},
            minWall: Math.max(0.8, minWall(b)), wallRaised: P.t > g.t + 1e-9, problems, T};
  }

  /* ring 2 stuck: ideal torques from the input torque, N*m */
  function stallTorques(k, Tin) {
    const r = (k.r2 - k.r1) / (k.s1 - k.r1), Tr2 = -Tin / r;
    return {s1: Tin, r2: Tr2, r1: -Tin - Tr2};
  }

  const api = {L, SCREWS, STEEL_YIELD, SHEAR_OF_YIELD, PLASTIC_YIELD, isHoused, base, place, minWall, joint, design, stallTorques,
               earT, footT, earW, earHole, thread, cbD, cbH};
  root.gbox = root.gbox || {};
  root.gbox.splitHousing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
