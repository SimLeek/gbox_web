/* Split ring gearbox loads, tooth and housing checks, and sizing. No DOM, so the
 * page and the node tests use the same code.
 *
 * Kinematics (README "Rules used"): w = wc + k*q, k = -P/S for a sun, P/R for a
 * ring, 0 for the carrier, ratio = (k_out - k_fix)/(k_in - k_fix).
 * Statics: the external torques T on the members balance, sum(T) = 0, and do no
 * net work for any (wc, q), sum(T*k) = 0. With torque only on input, fixed and
 * output: T_out = -T_in / ratio and T_fix = -T_in - T_out. Lean proves these, and
 * that the mesh forces below then hold every planet in force and moment balance.
 * Mesh force per planet: Ft = |T| / (N * r_pitch) * load sharing factor. */
(function (root) {
  "use strict";
  const U = root.gbox || {};
  const GS = typeof module !== "undefined" ? require("../lib/gear_strength.js") : U.gearStrength;
  const HS = typeof module !== "undefined" ? require("../lib/housing.js") : U.housing;
  const MEMBERS = ["s1", "r1", "s2", "r2", "c"];
  const GAP_MM = 1;            /* axial gap between the stages, as drawn */
  const REVERSED_BEND = 0.7;   /* teeth bent both ways each turn (idler-like planets) */
  const MIN_WALL_MM = 0.8;     /* two 0.4 mm extrusion lines */

  function kOf(S1, P1, S2, P2) {
    return {s1: -P1 / S1, r1: P1 / (2 * P1 + S1), s2: -P2 / S2, r2: P2 / (2 * P2 + S2), c: 0};
  }
  function ratioOf(k, d) { return (k[d.out] - k[d.fix]) / (k[d.inp] - k[d.fix]); }
  /* member torques (N*m) from the input torque, or from the output torque if given */
  function torques(k, d, Tin, Tout) {
    const r = ratioOf(k, d), T = {s1: 0, r1: 0, s2: 0, r2: 0, c: 0};
    if (Tout !== undefined && Tout !== null) Tin = -Tout * r;
    T[d.inp] = Tin; T[d.out] = -Tin / r; T[d.fix] = -T[d.inp] - T[d.out];
    return T;
  }

  /* full analysis at module m1 (mm), face width b (mm), wall t (mm) */
  function analyse(p) {
    const {S1, P1, S2, P2, N} = p, R1 = 2 * P1 + S1, R2 = 2 * P2 + S2;
    const m1 = p.m1, m2 = m1 * (S1 + P1) / (S2 + P2), b = p.b, t = p.t;
    const Ks = p.loadShare || 1, nearTip = p.nearTip !== false, a = GS.ALPHA;
    const k = kOf(S1, P1, S2, P2), d = p.drive, ratio = ratioOf(k, d);
    const T = torques(k, d, p.Tin, p.Tout);
    const mm = 1e-3, rp = {s1: m1 * S1 / 2 * mm, r1: m1 * R1 / 2 * mm, s2: m2 * S2 / 2 * mm, r2: m2 * R2 / 2 * mm};
    const cd = m1 * (S1 + P1) / 2 * mm;
    /* signed tangential force each member puts on one planet (planet frame y) */
    const Fp = {}; for (const m of ["s1", "r1", "s2", "r2"]) Fp[m] = T[m] / (N * rp[m]);
    const Fc = T.c / (N * cd);
    const Ft = {}; for (const m in Fp) Ft[m] = Math.abs(Fp[m]) * Ks;
    const gear = p.gearMat, hous = p.housingMat, bm = b * mm;
    const checks = [], flags = [];
    function bend(name, Ftm, z, mod, internal, mat, reversed) {
      if (!(Ftm > 0)) return;
      const y = GS.lewisY(z, internal, nearTip);
      if (y.extrapolated) flags.push(name.replace(/ bending$/, "") + " (" + z + "-tooth gear): below the Lewis table, bending is extrapolated");
      const s = GS.bendingStress(Ftm, bm, mod * mm, y.Y), allow = mat.bendAllow * (reversed ? REVERSED_BEND : 1);
      checks.push({name, kind: "bend", stress: s, allow, sf: allow / s, exp: 1, Y: y.Y, reversed: !!reversed, fullAllow: mat.bendAllow});
    }
    function contact(name, Ftm, z1, z2, mod, internal, mat1, mat2) {
      if (!(Ftm > 0)) return;
      const s = GS.contactStress(Ftm, bm, mod * mm, z1, z2, internal, mat1, mat2), allow = Math.min(mat1.contactAllow, mat2.contactAllow);
      checks.push({name, kind: "contact", stress: s, allow, sf: allow / s, exp: 2});
    }
    const rev1 = Fp.s1 !== 0 && Fp.r1 !== 0 && Math.sign(Fp.s1) === Math.sign(Fp.r1);
    const rev2 = Fp.s2 !== 0 && Fp.r2 !== 0 && Math.sign(Fp.s2) === Math.sign(Fp.r2);
    bend("Sun 1 / P1 mesh: sun 1 bending", Ft.s1, S1, m1, false, gear);
    bend("Sun 1 / P1 mesh: P1 bending", Ft.s1, P1, m1, false, gear, rev1);
    contact("Sun 1 / P1 mesh: surface", Ft.s1, S1, P1, m1, false, gear, gear);
    bend("P1 / ring 1 mesh: P1 bending", Ft.r1, P1, m1, false, gear, rev1);
    bend("P1 / ring 1 mesh: ring 1 bending", Ft.r1, R1, m1, true, hous);
    contact("P1 / ring 1 mesh: surface", Ft.r1, P1, R1, m1, true, gear, hous);
    bend("P2 / ring 2 mesh: P2 bending", Ft.r2, P2, m2, false, gear, rev2);
    bend("P2 / ring 2 mesh: ring 2 bending", Ft.r2, R2, m2, true, gear);
    contact("P2 / ring 2 mesh: surface", Ft.r2, P2, R2, m2, true, gear, gear);
    if (p.sun2) {
      bend("Sun 2 / P2 mesh: sun 2 bending", Ft.s2, S2, m2, false, gear);
      bend("Sun 2 / P2 mesh: P2 bending", Ft.s2, P2, m2, false, gear, rev2);
      contact("Sun 2 / P2 mesh: surface", Ft.s2, S2, P2, m2, false, gear, gear);
    }
    /* ring walls: ring 1 is part of the housing, ring 2 is a gear-material ring */
    const walls = [
      {name: "Ring 1 / housing wall", ring: "r1", z: R1, mod: m1, mat: hous},
      {name: "Ring 2 wall", ring: "r2", z: R2, mod: m2, mat: gear}
    ].filter(w => Ft[w.ring] > 0 || T[w.ring] !== 0).map(w => {
      const q = {n: N, rRoot: (w.mod * w.z / 2 + 1.25 * w.mod) * mm, Wr: Ft[w.ring] * Math.tan(a), Wt: Ft[w.ring], b: bm, T: T[w.ring]};
      const r = HS.ringWall(Object.assign({t: t * mm}, q));
      const allow = w.mat.bendAllow;
      checks.push({name: w.name, kind: "wall", stress: r.vm, allow, sf: allow / r.vm, exp: 0, rim: r.rim.sigma, tau: r.tau});
      return Object.assign({}, w, {q, allow, res: r});
    });
    /* per planet: stage 1 and stage 2 push sideways at the middles of their faces, a
     * distance b + gap apart, and the carrier takes the rest at the middle of the
     * axle. Their moment about that middle tilts the planet on its supports. */
    const F1 = (Fp.s1 + Fp.r1), F2 = (Fp.s2 + Fp.r2), L = (b + GAP_MM) * mm;
    const tilt = {F1, F2, Fc, couple: Math.abs(F2 - F1) * L / 2};
    const rOut = Math.max(m1 * R1 / 2 + 1.25 * m1, m2 * R2 / 2 + 1.25 * m2) + t;
    let worst = null; for (const c of checks) if (!worst || c.sf < worst.sf) worst = c;
    return {R1, R2, m1, m2, b, t, ratio, T, Ft, Fp, rev1, rev2, checks, walls, tilt, flags, worst,
            housingTorque: T[d.fix], ringLoad: {Ft: Ft.r1, Fr: Ft.r1 * Math.tan(a)}, outerDiameter: 2 * rOut};
  }

  /* sizes what is unlocked. lock: {m1, b, t} booleans. All stresses scale with
   * m1^2 * b (bending as 1/(m1^2 b), contact as 1/sqrt(m1^2 b)), so one step is exact. */
  function size(p, lock, target) {
    let q = Object.assign({}, p);
    let r = analyse(q);
    const gearChecks = r.checks.filter(c => c.kind !== "wall");
    if (!(lock.m1 && lock.b) && gearChecks.length) {
      let f = 0;
      for (const c of gearChecks) f = Math.max(f, Math.pow(target / c.sf, c.exp));
      const K = q.m1 * q.m1 * q.b * f;
      if (!lock.m1) q.m1 = Math.sqrt(K / q.b); else q.b = K / (q.m1 * q.m1);
      r = analyse(q);
    }
    if (!lock.t) {
      let need = MIN_WALL_MM, ok = true;
      for (const w of r.walls) {
        const t = HS.sizeWall(w.q, w.allow, target, MIN_WALL_MM * 1e-3, 1);
        if (t === null) ok = false; else need = Math.max(need, t * 1e3);
      }
      q.t = ok ? need : 1000;
      r = analyse(q);
      r.wallUnreachable = !ok;
    }
    return {params: q, result: r};
  }

  const api = {kOf, ratioOf, torques, analyse, size, MEMBERS, REVERSED_BEND, MIN_WALL_MM, GAP_MM};
  root.gbox = root.gbox || {};
  root.gbox.splitRing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
