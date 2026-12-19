/* Split ring gearbox loads, tooth and housing checks, and sizing. No DOM, so the
 * page and the node tests use the same code.
 *
 * Kinematics (docs/gear_math.md, "Rules used"): w = wc + k*q, k = -P/S for a sun, P/R for a
 * ring, 0 for the carrier, ratio = (k_out - k_fix)/(k_in - k_fix).
 * Statics: the external torques T on the members balance, sum(T) = 0, and do no
 * net work for any (wc, q), sum(T*k) = 0. With torque only on input, fixed and
 * output: T_out = -T_in / ratio and T_fix = -T_in - T_out. Lean proves these, and
 * that the mesh forces below then hold every planet in force and moment balance.
 * Mesh force per planet: Ft = |T| / (N * r_pitch) * load sharing factor.
 *
 * Losses (when mu > 0): each mesh passes power at efficiency eta = 1 - mu H_V (Ohlendorf,
 * lib/gear_losses.js) in the carrier frame. With the planet as the junction, the work
 * equation sum(T k) = 0 becomes sum(f(T_m k_m)) = 0 with f(x) = eta x when member m drives
 * its mesh (x > 0) and x / eta when the planet drives it. Together with sum(T) = 0 this
 * gives the real torques, forward and back-driven. Bearing, holding and air drag losses
 * are added in analyse(); oil bath churning is counted when an oil level is set. */
(function (root) {
  "use strict";
  const U = root.gbox || {};
  const GS = typeof module !== "undefined" ? require("../lib/gear_strength.js") : U.gearStrength;
  const HS = typeof module !== "undefined" ? require("../lib/housing.js") : U.housing;
  const GL = typeof module !== "undefined" ? require("../lib/gear_losses.js") : U.gearLosses;
  const PS = typeof module !== "undefined" ? require("../lib/profile_shift.js") : U.profileShift;
  const MS = typeof module !== "undefined" ? require("../lib/made_shape.js") : U.madeShape;
  const SL = typeof module !== "undefined" ? require("../lib/sleeve.js") : U.sleeve;
  const MEMBERS = ["s1", "r1", "s2", "r2", "c"];
  const GAP_MM = 1;            /* axial gap between the stages, as drawn */
  /* the carrier: a free plate in the gap with a bearing hole on each joined planet's
   * axle. 3 mm thick, 0.5 mm clear of each gear face, holes 0.25 mm over the axle,
   * 2 mm of plate around each hole. With it the gap is 4 mm. */
  const CARRIER = {t: 3, clear: 0.5, holeClear: 0.25, rim: 2, boreClear: 0.2, pinYield: 140e6, pinK: 120, pinE: 100e9, pinNu: 0.31, pinName: "Brass C360", plasticK: 0.2, capRim: 3};
  /* carrier types: "none"; "mid" (the plate above, true also means it); "pin": two plates,
   * one under stage 1 and one over stage 2, joined by a pin through a bore in each joined
   * planet. The planet turns on its pin along its whole length. Pin: p.pinMat {name, yield,
   * k}, default steel S235 (200 MPa yield, 49 W/mK), bore 0.2 mm over the pin. The stages keep the 1 mm gap; the plates add
   * 2 (t + clear) to the housing length. */
  const carrierType = p => { const c = p && p.carrier; return c === true || c === "mid" ? "mid" : c === "pin" ? "pin" : "none"; };
  /* sun 1 in, ring 1 held, ring 2 out with a pin carrier is the housed layout
   * (split_ring_housing.js): the stages sit 2 mm apart, so a planet hanging on its
   * plate with end play rests on the carrier and never on a tooth end */
  const HOUSED_GAP_MM = 2;
  const isSun1InRing1HeldRing2OutPinCarrier = p => carrierType(p) === "pin" && !!p.drive && p.drive.inp === "s1" && p.drive.fix === "r1" && p.drive.out === "r2";
  /* carrier plate thickness (mm): CARRIER.t at module 1, in step with the module (a
   * 0.2 mm module gearbox does not need 3 mm plates, a 3 mm one needs more), at least
   * the default smallest wall. The plates' pin bearing pressure is checked. */
  const MODULE_REF_MM = 1;
  const plateThicknessOf = m1 => Math.max(0.8, CARRIER.t * (m1 > 0 ? m1 : MODULE_REF_MM) / MODULE_REF_MM);
  const gapOf = p => (carrierType(p) === "mid" ? plateThicknessOf(p.m1) + 2 * CARRIER.clear : isSun1InRing1HeldRing2OutPinCarrier(p) ? HOUSED_GAP_MM : GAP_MM);
  const endsOf = p => (carrierType(p) === "pin" ? 2 * (plateThicknessOf(p.m1) + CARRIER.clear) : 0);
  /* bore lining: p.lining = {mat: {name, k, E, nu}, t: wall mm} or nothing. A metal
   * sleeve in each planet bore; the pin turns in it, the plastic holds its outside. */
  const liningOf = p => (p && p.lining && p.lining.t > 0 && p.lining.mat ? p.lining : null);
  const linT = p => { const L = liningOf(p); return L ? L.t : 0; };
  /* Hot spot under a line contact, per metre of bore, per W/m of heat (K m / W).
   * The heat enters at radius r1 over an arc of half angle phi0 (the contact), crosses
   * a lining r1..rL (conductivity kL; rL = r1 for none) and the plastic rL..r2 (kp),
   * and leaves at r2 (the planet root, held at one temperature). Exact 2D solution by
   * Fourier modes: mode n of the flux, (1/(pi r1)) sin(n phi0)/(n phi0) (n = 0:
   * 1/(2 pi r1)), times that mode's surface impedance at r1. Outer layer impedance at
   * rL: rL/(kp n) (1 - rho^2n)/(1 + rho^2n), rho = rL/r2; carried through the lining
   * with g = that x kL n / rL and u = (r1/rL)^2n:
   * Z(r1) = r1/(kL n) ((1 + g) + (g - 1) u) / ((1 + g) - (g - 1) u).
   * Returns the temperature at the middle of the contact and the even-spread value. */
  /* Far out, mode n's impedance is c / n (c = r1 / kL with a lining, r1 / kp without), so
   * the modes add up to c / (pi r1 phi0) Cl2(phi0), Cl2(t) = sum sin(n t) / n^2 (Clausen).
   * The sum below adds only each mode's difference from c / n, which dies off like
   * (r1 / rL)^2n or (rL / r2)^2n, so a few hundred modes at most, not tens of thousands. */
  function boreSpread(r1, rL, r2, kL, kp, phi0) {
    const even = (Math.log(rL / r1) / kL + Math.log(r2 / rL) / kp) / (2 * Math.PI);
    const ph = Math.min(Math.PI, Math.max(1e-4, phi0)), nMax = 200000;
    const c = rL > r1 ? r1 / kL : r1 / kp, f = 1 / (Math.PI * r1 * ph);
    let T = even + c * f * clausen2(ph), rho2 = 1, u = 1;
    const rr = Math.pow(rL / r2, 2), ru = Math.pow(r1 / rL, 2);
    for (let n = 1; n <= nMax; n++) {
      rho2 *= rr; u *= ru;
      const Zo = rL / (kp * n) * (1 - rho2) / (1 + rho2);
      const g = Zo * kL * n / rL;
      const Z = r1 / (kL * n) * ((1 + g) + (g - 1) * u) / ((1 + g) - (g - 1) * u);
      const dZ = Z - c / n;
      T += Math.sin(n * ph) * f / n * dZ;
      if (Math.abs(dZ * n) < 1e-14 * c) break;
    }
    return {peak: T, even};
  }
  /* Clausen function Cl2(t) = sum over n of sin(n t) / n^2, for 0 < t <= pi:
   * t - t ln t + sum_k zeta(2k) / ((2 pi)^2k k (2k + 1)) t^(2k + 1) (DLMF 4.19-type
   * series of -int ln(2 sin(x/2)) dx; terms shrink by (t / 2 pi)^2, so 30 suffice) */
  const CLAUSEN = (() => {
    const zeta = s => { const N = 20; let z = 0; for (let n = 1; n < N; n++) z += Math.pow(n, -s);
      return z + Math.pow(N, 1 - s) / (s - 1) + Math.pow(N, -s) / 2 + s * Math.pow(N, -s - 1) / 12 - s * (s + 1) * (s + 2) * Math.pow(N, -s - 3) / 720; };
    const out = [];
    for (let k = 1; k <= 30; k++) out.push((k === 1 ? Math.PI * Math.PI / 6 : zeta(2 * k)) / (Math.pow(2 * Math.PI, 2 * k) * k * (2 * k + 1)));
    return out;
  })();
  function clausen2(t) {
    let s = t - t * Math.log(t), p = t;
    for (const c of CLAUSEN) { p *= t * t; s += c * p; }
    return s;
  }
  /* Hertz half width of a pin (radius r1) in a bore (radius r2 > r1) under w N/m:
   * a = sqrt(4 w R / (pi E*)), R = r1 r2 / (r2 - r1), 1/E* = sum (1 - nu^2)/E. */
  const contactHalf = (w, r1, r2, E1, nu1, E2, nu2) => Math.sqrt(4 * Math.abs(w) * (r1 * r2 / (r2 - r1)) / (Math.PI / ((1 - nu1 * nu1) / E1 + (1 - nu2 * nu2) / E2)));
  /* pin diameters, mm: ISO 2338 dowel pins from 1 mm, for small gearboxes */
  const PIN_SIZES = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 30];
  /* plate rim beyond the pin hole (mm): CARRIER.rim, or the pin's diameter when that is
   * smaller, so small gearboxes' plates fit inside their ring roots */
  const plateRimOf = pin => (pin > 0 ? Math.min(CARRIER.rim, pin) : CARRIER.rim);
  /* drawn cup needle bearings (caged), one per stage in each planet: Fw (pin), D (bore
   * in the plastic), C (width) mm; Cr, C0r N; limiting speed with grease, oil (rpm).
   * Koyo product pages (jtekt.co.jp/products/bearing/en/p/detail/?pno=HKxxxx, Dec 2026).
   * Friction: JTEKT table 8-1, "Needle roller and cage assembly | 0.0020~0.0030"; the
   * high end is used. The pin is the inner raceway: Schaeffler, "The requisite minimum
   * surface hardness of 670 HV is valid for raceways", so a hardened steel pin. */
  const NEEDLES = [
    {name: "HK0306", Fw: 3, D: 6.5, C: 6, Cr: 1600, C0r: 1140, nG: 30000, nO: 46000},
    {name: "HK0408", Fw: 4, D: 8, C: 8, Cr: 1880, C0r: 1380, nG: 25000, nO: 39000},
    {name: "HK0509", Fw: 5, D: 9, C: 9, Cr: 2520, C0r: 2070, nG: 23000, nO: 36000},
    {name: "HK0608", Fw: 6, D: 10, C: 8, Cr: 2340, C0r: 1950, nG: 22000, nO: 33000},
    {name: "HK0810", Fw: 8, D: 12, C: 10, Cr: 3950, C0r: 4070, nG: 20000, nO: 31000},
    {name: "HK1010", Fw: 10, D: 14, C: 10, Cr: 4780, C0r: 5510, nG: 19000, nO: 29000},
    {name: "HK1210", Fw: 12, D: 16, C: 10, Cr: 4960, C0r: 6080, nG: 18000, nO: 28000},
    {name: "HK1512", Fw: 15, D: 21, C: 12, Cr: 7490, C0r: 9110, nG: 14000, nO: 21000}];
  const NEEDLE_MU = 0.003, NEEDLE_CUP = {name: "needle cup (steel)", k: 49, E: 190e9, nu: 0.29}, LIFE_H = 2000;
  /* AGMA 2001 rim thickness factor: K_B = 1.6 ln(2.242 / m_B) below m_B = 1.2, else 1.
   * m_B = rim under the tooth root / whole tooth depth. */
  const rimFactor = mB => (!(mB > 0) ? Infinity : mB < 1.2 ? 1.6 * Math.log(2.242 / mB) : 1);
  /* Plain bearing on one joined planet (SI units). v1, v2: [out, around] force on the
   * planet from each stage's teeth and spin (N), spread evenly over each face (faces b,
   * gap between). The support, over [-Lb/2, Lb/2], takes the rest with the pressure of a
   * stiff shaft in a stiff bush: p(z) = -F/Lb - 12 M z / Lb^3 (force and moment balance).
   * Friction moment = mu * r * (normal load), so the loss is mu r w * integral |p| dz.
   * Returns that integral, the peak pressure per length, the peak bending moment in the
   * planet over |z| < zAxle, and, for a pin held at z = +-a, its peak bending moment. */
  /* integral of the bearing pressure magnitude |q(z)| over the bearing (N), exact: q is
   * linear in z, so |q| = sqrt(A z^2 + B z + C) and the integral has a closed form */
  function bearingInteg(v1, v2, b, gap, Lb) {
    const z2 = (b + gap) / 2, F0 = v1[0] + v2[0], F1 = v1[1] + v2[1];
    const M0 = (v2[0] - v1[0]) * z2, M1 = (v2[1] - v1[1]) * z2;
    const c0 = -F0 / Lb, c1 = -F1 / Lb, k0 = 12 * M0 / Math.pow(Lb, 3), k1 = 12 * M1 / Math.pow(Lb, 3);
    const A = k0 * k0 + k1 * k1, C = c0 * c0 + c1 * c1;
    if (!(A > 0)) return Math.sqrt(C) * Lb;
    const u0 = -(c0 * k0 + c1 * k1) / A, e2 = Math.max(0, C / A - u0 * u0), e = Math.sqrt(e2);
    /* |q| = sqrt(A) sqrt((z - u0)^2 + e^2) */
    const G = u => e > 0 ? (u * Math.hypot(u, e) + e2 * Math.asinh(u / e)) / 2 : u * Math.abs(u) / 2;
    return Math.sqrt(A) * (G(Lb / 2 - u0) - G(-Lb / 2 - u0));
  }
  function bearingLoads(v1, v2, b, gap, Lb, zAxle, a) {
    const H = 2 * b + gap, z1 = -(b + gap) / 2, z2 = -z1;
    const F = [v1[0] + v2[0], v1[1] + v2[1]], M = [v1[0] * z1 + v2[0] * z2, v1[1] * z1 + v2[1] * z2];
    /* slices that start and end on every load and support edge, so each slice is
     * wholly in or out of each region */
    const span = Math.max(H, Lb, a ? 2 * a : 0) / 2, n = 3000;
    const cuts = [...new Set([-span, -H / 2, -Lb / 2, -gap / 2, 0, gap / 2, Lb / 2, H / 2, span].concat(a ? [-a, a] : []))].sort((u, v) => u - v);
    let integ = 0, peak = 0, A0 = 0, A1 = 0, B0 = 0, B1 = 0, Mmax = 0;
    let pA0 = 0, pA1 = 0, pB0 = 0, pB1 = 0, pinMax = 0;
    const RB = a ? [(-F[0] - M[0] / a) / 2, (-F[1] - M[1] / a) / 2] : null;      /* pin reactions */
    const RA = a ? [-F[0] - RB[0], -F[1] - RB[1]] : null;
    if (a) { pA0 = RA[0]; pA1 = RA[1]; pB0 = -a * RA[0]; pB1 = -a * RA[1]; }
    const half = Lb / 2 + 1e-15, L3 = Math.pow(Lb, 3), c0 = -F[0] / Lb, c1 = -F[1] / Lb, k0 = 12 * M[0] / L3, k1 = 12 * M[1] / L3;
    const s10 = v1[0] / b, s11 = v1[1] / b, s20 = v2[0] / b, s21 = v2[1] / b, za = zAxle + 1e-15;
    for (let k = 0; k + 1 < cuts.length; k++) {
     const cm = Math.max(1, Math.ceil(n * (cuts[k + 1] - cuts[k]) / (2 * span))), dz = (cuts[k + 1] - cuts[k]) / cm;
     for (let i = 0; i < cm; i++) {
      const s = cuts[k] + (i + 0.5) * (cuts[k + 1] - cuts[k]) / cm;
      let q0 = 0, q1 = 0;
      if (!(Math.abs(s) > half)) { q0 = c0 - k0 * s; q1 = c1 - k1 * s; }
      const m = Math.hypot(q0, q1);
      integ += m * dz; if (m > peak) peak = m;
      let w0 = q0, w1 = q1;
      if (s < -gap / 2 && s > -H / 2) { w0 += s10; w1 += s11; } else if (s > gap / 2 && s < H / 2) { w0 += s20; w1 += s21; }
      A0 += w0 * dz; A1 += w1 * dz; B0 += w0 * dz * s; B1 += w1 * dz * s;
      const ze = s + dz / 2;
      if (Math.abs(ze) <= za) { const mm = Math.hypot(B0 - ze * A0, B1 - ze * A1); if (mm > Mmax) Mmax = mm; }
      if (a && Math.abs(s) <= a) {
        pA0 += -q0 * dz; pA1 += -q1 * dz; pB0 += -q0 * dz * s; pB1 += -q1 * dz * s;
        const pm = Math.hypot(pB0 - ze * pA0, pB1 - ze * pA1); if (pm > pinMax) pinMax = pm;
      }
     }
    }
    integ = bearingInteg(v1, v2, b, gap, Lb);
    return {F, M, integ, peak, axleM: Mmax, pinM: pinMax, R: a ? [Math.hypot(RA[0], RA[1]), Math.hypot(RB[0], RB[1])] : null};
  }
  /* carrier plate size (mm) for a design: axle radius as drawn, hole, inner and outer radius */
  /* with a pin diameter (mm), the plates are the end plates: the hole holds the pin and
   * the planets get a bore 0.2 mm over it */
  const AXLE_OF_PLANET_ROOT = 0.8;   /* planet axle radius as a share of the smaller planet root radius */
  function carrierPlate(S1, P1, S2, P2, m1, sh, pin) {
    sh = sh || shiftSet(S1, P1, S2, P2);
    const m2 = m1 * (S1 + P1) / (S2 + P2), centerDistance = m1 * (S1 + P1) / 2 * sh.cdRatio;
    const axle = AXLE_OF_PLANET_ROOT * Math.min(m1 * (P1 / 2 - 1.25 + sh.x.p1), m2 * (P2 / 2 - 1.25 + sh.x.p2));
    const hole = pin ? pin / 2 : axle + CARRIER.holeClear, rim = plateRimOf(pin), w = hole + rim;
    const out = {centerDistance, axle, hole, rim, rIn: Math.max(0, centerDistance - w), rOut: centerDistance + w, t: plateThicknessOf(m1), z: CARRIER.clear};
    if (pin) { out.pin = pin / 2; out.bore = pin / 2 + CARRIER.boreClear / 2; }
    return out;
  }
  /* air drag (windage) of a part spinning at w (rad/s): a free disk, both faces,
   * radius R, inner radius Ri for a ring (m). Torque M = 0.5 Cm rho w^2 R^5, so power
   * w M grows as w^3 R^5. Cm from DTIC AD0766083 (free disk): "Cm = 3.87/R n/2"
   * (Cochran, laminar) and "Cm = 0.146/Rn 1/5" (von Karman, turbulent), with
   * "Rn = wR2/V"; laminar below Re 3e5. Air at 20 C. A real housing traps air that
   * turns with the gears, so this is high (more so when the housing is close). */
  const AIR = {rho: 1.2, nu: 1.5e-5, reT: 3e5};
  function windage(w, R, Ri) {
    w = Math.abs(w); if (!(w > 0) || !(R > 0)) return 0;
    const Re = w * R * R / AIR.nu, Cm = Re < AIR.reT ? 3.87 / Math.sqrt(Re) : 0.146 / Math.pow(Re, 0.2);
    const r5 = Math.pow(R, 5) - (Ri > 0 ? Math.pow(Ri, 5) : 0);
    return 0.5 * Cm * AIR.rho * w * w * w * r5;
  }
  /* oil churning of one gear dipping in a bath (Changenet and Velex, J. Mech. Des. 130,
   * 062603, 2008, eq. 1 and 2): C_ch = 0.5 rho w^2 Rp^3 Sm Cm, power = C_ch w, with
   * Cm = 1.366 (h/Dp)^0.45 (V0/Dp^3)^0.1 Fr^-0.6 Re^-0.21 for Re_c <= 6000 and
   * Cm = 3.644 (h/Dp)^0.1 (V0/Dp^3)^-0.35 Fr^-0.88 (b/Dp)^0.85 for Re_c >= 9000,
   * linear between. Fr = w^2 Rp / g, Re = w Rp^2 / nu, Re_c = w Rp b / nu. Sm: wetted
   * area, both face segments under the oil plus the dipped arc of the rim. h: depth the
   * gear dips (m), V0: oil volume (m^3), nu: oil (m^2/s). Ri (m, optional): an annulus
   * from Ri to Ra, whose faces are wetted only outside Ri. Fit to single spur gears in
   * a box; a planet set is taken part by part (see analyse). */
  const OIL = {rho: 870, g: 9.81};
  function churn(w, Rp, Ra, b, h, V0, nu, Ri) {
    w = Math.abs(w); if (!(w > 0) || !(h > 0) || !(V0 > 0) || !(nu > 0)) return 0;
    h = Math.min(h, 2 * Ra);
    /* area of a circle of radius R under the oil when it dips depth hR */
    const segment = (R, hR) => { if (!(hR > 0) || !(R > 0)) return 0; const a = Math.acos(1 - Math.min(hR, 2 * R) / R); return R * R * (a - Math.sin(a) * Math.cos(a)); };
    const th = Math.acos(1 - h / Ra), inner = Ri > 0 ? segment(Ri, h - (Ra - Ri)) : 0;
    const Sm = 2 * (segment(Ra, h) - inner) + 2 * th * Ra * b;
    const Dp = 2 * Rp, Fr = w * w * Rp / OIL.g, Re = w * Rp * Rp / nu, Rec = w * Rp * b / nu, v = V0 / (Dp * Dp * Dp);
    const c1 = 1.366 * Math.pow(h / Dp, 0.45) * Math.pow(v, 0.1) * Math.pow(Fr, -0.6) * Math.pow(Re, -0.21);
    const c2 = 3.644 * Math.pow(h / Dp, 0.1) * Math.pow(v, -0.35) * Math.pow(Fr, -0.88) * Math.pow(b / Dp, 0.85);
    const Cm = Rec <= 6000 ? c1 : Rec >= 9000 ? c2 : c1 + (c2 - c1) * (Rec - 6000) / 3000;
    return 0.5 * OIL.rho * w * w * w * Rp * Rp * Rp * Sm * Cm;
  }
  /* mass moment of inertia of a solid (or ring) cylinder, density rho, face h (m) */
  const Jcyl = (rho, R, h, Ri) => rho * Math.PI * h / 2 * (Math.pow(R, 4) - (Ri > 0 ? Math.pow(Ri, 4) : 0));
  const REVERSED_BEND = 0.7;   /* teeth bent both ways each turn (idler-like planets) */
  /* smallest wall when the page gives none (params.smallestWall, mm): two printed lines of
   * the nozzle in p.make, or two 0.4 mm lines */
  const DEFAULT_SMALLEST_WALL_MM = 0.8, SLA_WALL_MM = 0.4;
  const smallestWallOf = p => {
    if (p.smallestWall > 0) return p.smallestWall;
    const mk = p.make || {}, nozzle = mk.nozzle > 0 ? mk.nozzle : mk.method === "print" && mk.tool > 0 ? mk.tool : 0;
    if (mk.method === "cnc" || !(nozzle > 0)) return DEFAULT_SMALLEST_WALL_MM;
    /* resin: Formlabs' supported and unsupported walls, "Recommended: 0.4 mm/400 microns" */
    return Math.max(MS.smallestWall("print", nozzle), nozzle < NOZZLES_MM[0] ? SLA_WALL_MM : 0);
  };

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

  const MESHED = ["s1", "r1", "s2", "r2"];
  /* Profile shift. Free shifts: sun 1, P1, P2 (module units). Every mesh must run at the
   * same working center distance, and the reference center distances already match
   * (R = 2P + S, m2 set by the stages), so every mesh needs the same working pressure
   * angle, which fixes the rest:
   *   ring 1: x_r1 = x_s1 + 2 x_p1;  sun 2: x_s2 = w (S2 + P2) - x_p2;  ring 2: x_r2 = x_s2 + 2 x_p2
   * with w = (x_s1 + x_p1) / (S1 + P1). Sun 2 is virtual when there is none (it only sets
   * ring 2). Positive shifts push the center distance out less than the shift sum, so the
   * sun/planet tips are shortened by k = (x_s + x_p) - y (y = center distance growth) to
   * keep the 0.25 m root clearance. */
  const MIN_CONTACT = 1.1;     /* contact ratio floor: printed teeth with backlash need margin */
  const MAX_SHIFT = 2;         /* shift limit, modules, as in the Bilateral Drive Gear design */
  const MIN_TIP = 0.25;        /* tip thickness floor, in modules (pointed teeth) */
  function shiftSet(S1, P1, S2, P2, xin, sun2, N) {
    xin = xin || {};
    const xs1 = +xin.s1 || 0, xp1 = +xin.p1 || 0, xp2 = +xin.p2 || 0;
    const R1 = 2 * P1 + S1, R2 = 2 * P2 + S2, w = (xs1 + xp1) / (S1 + P1);
    const aw = PS.workingAngle(w), cdRatio = Math.cos(PS.ALPHA) / Math.cos(aw);
    const x = {s1: xs1, p1: xp1, r1: xs1 + 2 * xp1, p2: xp2, s2: w * (S2 + P2) - xp2};
    x.r2 = x.s2 + 2 * xp2;
    const k1 = Math.max(0, (xs1 + xp1) - (S1 + P1) / 2 * (cdRatio - 1));
    const k2 = sun2 ? Math.max(0, (x.s2 + xp2) - (S2 + P2) / 2 * (cdRatio - 1)) : 0;
    const ha = {s1: 1 - k1, p1: 1 - k1, s2: 1 - k2, p2: 1 - k2, r1: 1, r2: 1};
    const g = {
      s1: {x1: x.s1, x2: x.p1, aw, ha1: ha.s1, ha2: ha.p1}, r1: {x1: x.p1, x2: x.r1, aw, ha1: ha.p1, ha2: 1},
      s2: {x1: x.s2, x2: x.p2, aw, ha1: ha.s2, ha2: ha.p2}, r2: {x1: x.p2, x2: x.r2, aw, ha1: ha.p2, ha2: 1}};
    const eps = {s1: GL.contactRatios(S1, P1, false, g.s1).ea, r1: GL.contactRatios(P1, R1, true, g.r1).ea,
                 s2: GL.contactRatios(S2, P2, false, g.s2).ea, r2: GL.contactRatios(P2, R2, true, g.r2).ea};
    const problems = [];
    const gears = [["Sun 1", S1, "s1", false], ["P1", P1, "p1", false], ["Ring 1", R1, "r1", true],
                   ["P2", P2, "p2", false], ["Ring 2", R2, "r2", true]];
    if (sun2) gears.push(["Sun 2", S2, "s2", false]);
    for (const [nm, z, key, internal] of gears) {
      if (!internal && x[key] < PS.undercutX(z) - 1e-9)
        problems.push({kind: "undercut", text: nm + " (" + z + " teeth) is undercut at shift " + x[key].toFixed(2) + ": it needs " + PS.undercutX(z).toFixed(2) + " or more"});
      const sa = PS.tipThickness(z, x[key], ha[key], internal);
      if (sa < MIN_TIP) problems.push({kind: "tip", text: nm + " teeth come to a point (tip " + sa.toFixed(2) + " modules thick, need " + MIN_TIP + ")"});
    }
    /* same range the Bilateral Drive Gear design allowed (Matsuki 2019: -2 <= x <= 2);
     * past it the ring cutter and tip interference this model leaves out get likely */
    for (const [nm, , key] of gears)
      if (Math.abs(x[key]) > MAX_SHIFT + 1e-9) problems.push({kind: "range", text: nm + " shift " + x[key].toFixed(2) + " is past " + MAX_SHIFT + " modules"});
    const meshes = [["Sun 1 / P1", "s1"], ["P1 / ring 1", "r1"], ["P2 / ring 2", "r2"]];
    if (sun2) meshes.push(["Sun 2 / P2", "s2"]);
    for (const [nm, key] of meshes)
      if (eps[key] < MIN_CONTACT) problems.push({kind: "contact", text: nm + " contact ratio " + eps[key].toFixed(2) + ", under " + MIN_CONTACT + ": teeth may lose contact"});
    /* neighbouring planets: a quarter module between tips (shifted tips are bigger, but
     * the center distance grows too) */
    if (N >= 2) {
      const sn = Math.sin(Math.PI / N);
      if ((S1 + P1) * cdRatio * sn <= P1 + 2 * (ha.p1 + x.p1) + 0.25) problems.push({kind: "fit", text: "Stage 1 planet tips under a quarter module apart"});
      if ((S2 + P2) * cdRatio * sn <= P2 + 2 * (ha.p2 + x.p2) + 0.25) problems.push({kind: "fit", text: "Stage 2 planet tips under a quarter module apart"});
    }
    return {x, aw, awDeg: aw * 180 / Math.PI, cdRatio, ha, g, eps, problems};
  }
  /* mesh efficiency of each member's mesh with its planet */
  function meshEtas(S1, P1, S2, P2, mu, sh) {
    if (!(mu > 0)) return {s1: 1, r1: 1, s2: 1, r2: 1};
    const g = (sh || shiftSet(S1, P1, S2, P2)).g;
    return {s1: GL.meshEfficiency(mu, S1, P1, false, g.s1), r1: GL.meshEfficiency(mu, P1, 2 * P1 + S1, true, g.r1),
            s2: GL.meshEfficiency(mu, S2, P2, false, g.s2), r2: GL.meshEfficiency(mu, P2, 2 * P2 + S2, true, g.r2)};
  }
  /* shifts that give the best driven efficiency (then back-driven) with no undercut,
   * pointed tips or low contact ratio. Shifts 0..1 in steps of 0.1: positive shifts only,
   * so the unshifted Lewis and contact stress formulas stay on the safe side. With no
   * friction given, ranks at mu = 0.1. Returns null when no shift in range is valid.
   * need (optional): x => the tool's need over what the size allows (1 or under fits).
   * Big shifts sharpen the tips, and a nozzle can't make sharp tips on small teeth, so
   * then the best shift that fits wins: the SHIFT_TRIES most efficient are tried, then
   * the least shifted. None fits: the one with the smallest need, toolShort: true. */
  const SHIFT_TRIES = 60;
  function bestShifts(S1, P1, S2, P2, d, mu, sun2, N, need) {
    const k = kOf(S1, P1, S2, P2), m = mu > 0 ? mu : 0.1, back = {inp: d.out, out: d.inp, fix: d.fix};
    let best = null;
    const all = [];
    for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10; b++) for (let c = 0; c <= 10; c++) {
      const x = {s1: a / 10, p1: b / 10, p2: c / 10}, sh = shiftSet(S1, P1, S2, P2, x, sun2, N);
      if (sh.problems.length || (sun2 && sh.x.s2 < -1e-9)) continue;
      const eta = meshEtas(S1, P1, S2, P2, m, sh);
      const f = flow(k, d, eta).eff, bk = flow(k, back, eta).eff;
      if (need) all.push({x, fw: f, bk, sum: a + b + c});
      if (!best || f > best.fw + 1e-12 || (Math.abs(f - best.fw) <= 1e-12 && bk > best.bk)) best = {x, fw: f, bk};
    }
    if (!need || !best) return best;
    const seen = new Set(), tries = [best].concat(all.slice().sort((u, v) => v.fw - u.fw || v.bk - u.bk).slice(0, SHIFT_TRIES),
                                                    all.slice().sort((u, v) => u.sum - v.sum || v.fw - u.fw).slice(0, SHIFT_TRIES / 2));
    let least = null;
    for (const c of tries) {
      const key = c.x.s1 + "," + c.x.p1 + "," + c.x.p2;
      if (seen.has(key)) continue;
      seen.add(key);
      const n = need(c.x);
      if (n <= 1 + 1e-9) return {x: c.x, fw: c.fw, bk: c.bk, need: n};
      if (!least || n < least.need) least = {x: c.x, fw: c.fw, bk: c.bk, need: n, toolShort: true};
    }
    return least;
  }
  /* torques per unit input torque with mesh losses, and the efficiency, for drive d.
   * Tries each direction of power at the output and fixed meshes and keeps the
   * consistent one. eff <= 0 means the drive locks (cannot turn this way). */
  function flow(k, d, eta) {
    const q = 1 / (k[d.inp] - k[d.fix]), w = m => (k[m] - k[d.fix]) * q;
    const x = m => (MESHED.includes(m) ? k[m] * q : 0);   /* rolling power per unit torque */
    const fac = (m, dir) => (!MESHED.includes(m) ? 1 : dir > 0 ? eta[m] : 1 / eta[m]);
    const fin = fac(d.inp, x(d.inp)), cands = [];
    for (const so of [1, -1]) for (const sf of [1, -1]) {
      const a = fac(d.out, so) * x(d.out), c = fac(d.fix, sf) * x(d.fix), det = a - c;
      if (det === 0) continue;
      /* T_out + T_fix = -1 ; a T_out + c T_fix = -fin x_in */
      const Tout = (c - fin * x(d.inp)) / det, Tfix = -1 - Tout;
      const okO = !MESHED.includes(d.out) || Math.sign(Tout * x(d.out)) !== -so;
      const okF = !MESHED.includes(d.fix) || Math.sign(Tfix * x(d.fix)) !== -sf;
      if (okO && okF) cands.push({Tout, Tfix, eff: -Tout * w(d.out) / w(d.inp)});
    }
    cands.sort((u, v) => v.eff - u.eff);
    const b = cands[0] || {Tout: 0, Tfix: -1, eff: 0};
    const T = {s1: 0, r1: 0, s2: 0, r2: 0, c: 0};
    T[d.inp] = 1; T[d.out] = b.Tout; T[d.fix] = b.Tfix;
    return {T, eff: b.eff};
  }
  /* power lost in each mesh (W, all planets) from torques T at input speed win (rad/s) */
  function meshLosses(k, d, T, eta, win) {
    const q = win / (k[d.inp] - k[d.fix]), L = {};
    for (const m of MESHED) {
      const xp = T[m] * k[m] * q;
      L[m] = xp > 0 ? (1 - eta[m]) * xp : xp < 0 ? -xp * (1 / eta[m] - 1) : 0;
    }
    return L;
  }

  /* the gears as p.make = {method: "print" | "cnc" | "print+cnc", tool: nozzle or end mill
   * diameter, mm} makes them (lib/made_shape.js): each gear's tip where its involute ends
   * (printed tips are rounded) and form radius where it starts (milled roots are filled),
   * as mesh geometry for the contact ratio and the losses. null: the drawn shape (no
   * method, no tool, or printed then cut with a finishing tool). */
  function madeMeshes(p, sh, m1, m2) {
    const mk = p.make, method = mk && mk.method, tool = mk && mk.tool > 0 ? mk.tool : 0;
    if (!tool || (method !== "print" && method !== "cnc")) return null;
    const {S1, P1, S2, P2} = p, R1 = 2 * P1 + S1, R2 = 2 * P2 + S2, x = sh.x, ha = sh.ha;
    const spec = {s1: [S1, m1, false], p1: [P1, m1, false], r1: [R1, m1, true], p2: [P2, m2, false], r2: [R2, m2, true], s2: [S2, m2, false]};
    const gears = {};
    for (const key in spec) { const [z, mod, internal] = spec[key]; gears[key] = MS.gear(z, mod, internal, x[key], ha[key], method, tool); }
    /* addendum to the made tip, and form radius, in modules */
    const haOf = key => { const [z, mod, internal] = spec[key]; return internal ? z / 2 + x[key] - gears[key].tip / mod : gears[key].tip / mod - z / 2 - x[key]; };
    const formOf = key => gears[key].form / spec[key][1];
    const pair = (meshKey, a, c) => Object.assign({}, sh.g[meshKey], {ha1: haOf(a), ha2: haOf(c), form1: formOf(a), form2: formOf(c)});
    const g = {s1: pair("s1", "s1", "p1"), r1: pair("r1", "p1", "r1"), s2: pair("s2", "s2", "p2"), r2: pair("r2", "p2", "r2")};
    const cr = {s1: GL.contactRatios(S1, P1, false, g.s1), r1: GL.contactRatios(P1, R1, true, g.r1),
      s2: GL.contactRatios(S2, P2, false, g.s2), r2: GL.contactRatios(P2, R2, true, g.r2)};
    return {method, tool, gears, g, cr};
  }

  /* standard tool sizes (mm), and how far under its limit a tool should stay: printed
   * lines run 100 to 120% of the nozzle, and an end mill wobbles (runout) and bends */
  const NOZZLES_MM = [0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.2];
  const END_MILLS_MM = [0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12];
  const TOOL_MARGIN = {nozzle: 0.2, mill: 0.1};
  /* fine tools, for gears too small for any nozzle or end mill above.
   * Resin (SLA/MSLA): the pixel or laser spot rounds tips like a nozzle. Formlabs gives
   * "19 x 24 um pixel size" (12K MSLA), "28 um pixel size" (8K), "50 um pixel size"
   * (Form 4) and "laser-powered SLA with 85 um spot size" (Form 3+).
   * Wire EDM: "EDM wire ranges in diameter from 0.0008 to 0.013 inch" (0.02 to 0.33 mm)
   * and a 0.0008 inch wire leaves a "0.00044-inch radius in a corner", 0.55 x the wire,
   * so it fills roots like an end mill 1.1 x the wire (mmsonline.com). */
  const SLA_SPOTS_MM = [0.024, 0.028, 0.035, 0.05, 0.085];
  const EDM_WIRES_MM = [0.02, 0.03, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.33];
  const EDM_CORNER = 1.1;
  /* fine sizes as the tool they act as (mm), smallest first: SLA spots for print, EDM
   * wires (x EDM_CORNER) for CNC and print, then CNC */
  const fineTools = method => (toolKind(method || "print") === "nozzle" ? SLA_SPOTS_MM.slice() : EDM_WIRES_MM.map(w => +(w * EDM_CORNER).toFixed(4)));
  /* a fine tool's name: "SLA 0.05 mm" or "EDM wire 0.25 mm" */
  const fineToolName = (method, tool) => (toolKind(method || "print") === "nozzle" ? "SLA " + +tool.toFixed(3) : "EDM wire " + +(tool / EDM_CORNER).toFixed(3)) + " mm";
  /* the search box's tool (q: method, tool, maxDiameter, buildOf(tool) = body build mm,
   * fine: true (use fine sizes), false (never) or "auto" (only when the teeth range of
   * the coarse tool has no room), below: only fine sizes under this (mm), for a search
   * that found nothing with a bigger one). Fine: the largest fine size whose range fits, else
   * the smallest with its problem. {tool, fine, name, range} */
  function searchToolOf(q) {
    const method = q.method || "print", buildOf = q.buildOf || (() => 0);
    const rangeOf = (tool, name) => teethRange({method, tool, maxDiameter: q.maxDiameter, build: buildOf(tool), toolName: name});
    const coarse = rangeOf(q.tool, null);
    if (q.fine === false || (q.fine !== true && !coarse.problem)) return {tool: q.tool > 0 ? q.tool : 0, fine: false, name: null, range: coarse};
    const all = fineTools(method), under = all.filter(t => !(q.below > 0) || t < q.below - 1e-9), tools = under.length ? under : all.slice(0, 1);
    for (let i = tools.length - 1; i >= 0; i--) {
      const name = fineToolName(method, tools[i]), range = rangeOf(tools[i], name);
      if (!range.problem || i === 0) return {tool: tools[i], fine: true, name, range};
    }
    return null;
  }
  /* largest nozzle and end mill (mm) the teeth at p.m1 allow. Print: no tooth lost and
   * every contact ratio at least MIN_CONTACT. CNC: that, and no mating tip reaches a
   * filled root. Print, then CNC: the printed tooth must still exist (the mill trims the
   * extra the slicer adds on outside corners), the end mill as for CNC. */
  /* opts (optional): {kind: "nozzle" or "mill" to work out only that one, steps: halvings
   * of the search, 40 by default; 14 is within 0.03% of the limit and much faster} */
  function toolLimits(p, opts) {
    const only = opts && opts.kind, steps = opts && opts.steps > 0 ? opts.steps : 40;
    const {S1, P1, S2, P2} = p, m1 = p.m1, m2 = m1 * (S1 + P1) / (S2 + P2), sh = shiftSet(S1, P1, S2, P2, p.shift, p.sun2);
    const keys = p.sun2 ? ["s1", "r1", "s2", "r2"] : ["s1", "r1", "r2"];
    const made = (method, tool) => madeMeshes({S1, P1, S2, P2, make: {method, tool}}, sh, m1, m2);
    const whole = q => !Object.values(q.gears).some(G => G.gone);
    const meshes = q => whole(q) && keys.every(k => q.cr[k].ea >= MIN_CONTACT);
    const clear = q => meshes(q) && keys.every(k => !(q.cr[k].reach1 > 1) && !(q.cr[k].reach2 > 1));
    const largest = (method, ok) => {
      let lo = 0, hi = 4 * Math.max(m1, m2);
      if (ok(made(method, hi))) return hi;
      for (let i = 0; i < steps; i++) { const mid = (lo + hi) / 2; if (ok(made(method, mid))) lo = mid; else hi = mid; }
      return lo;
    };
    return {nozzle: only === "mill" ? NaN : largest("print", p.make && p.make.method === "print+cnc" ? whole : meshes), mill: only === "nozzle" ? NaN : largest("cnc", clear)};
  }
  /* the largest standard size at least margin under the limit (mm), or 0 */
  const pickTool = (limit, sizes, margin) => sizes.filter(d => d <= limit * (1 - margin) + 1e-9).pop() || 0;

  /* The tool that limits the teeth: the nozzle for print, the end mill for CNC and for
   * print, then CNC (it cuts the final shape). */
  const toolKind = method => method === "print" ? "nozzle" : "mill";
  /* smallest module (mm, the smaller stage's) that a tool (mm) makes for these teeth (p:
   * S1, P1, S2, P2, and shift and sun2 if any): the tool sits TOOL_MARGIN under its
   * limit (toolLimits, which scales with the module).
   * 0 when the teeth are too few for any tool. */
  function smallestModule(p, method, tool) {
    const {S1, P1, S2, P2} = p, kind = toolKind(method), ratio = (S1 + P1) / (S2 + P2);
    const per = toolLimits(Object.assign({}, p, {m1: 1, make: {method}}), {kind, steps: 14})[kind];   /* at m1 = 1 */
    if (!(per > 0) || !(tool > 0)) return 0;
    return tool / ((1 - TOOL_MARGIN[kind]) * per) * Math.min(1, ratio);
  }
  /* tool limit per mm of module for a gear set whose smallest gear has z teeth (the
   * smaller stage's module), from a typical set z, z + 4, z + 2, z + 3 at the least
   * shift that is valid (few teeth need some shift against undercut, which sharpens
   * the tips): the best of the 4 valid shifts with the smallest total */
  const PER_MODULE = new Map();   /* method and z: the same every call, so kept */
  const toolPerModule = (method, z) => {
    const key = method + z;
    if (!PER_MODULE.has(key)) PER_MODULE.set(key, toolPerModuleOf(method, z));
    return PER_MODULE.get(key);
  };
  const toolPerModuleOf = (method, z) => {
    const p = {S1: z, P1: z + 4, S2: z + 2, P2: z + 3}, ratio = (p.S1 + p.P1) / (p.S2 + p.P2);
    let per = 0;
    for (const x of leastShifts(p.S1, p.P1, p.S2, p.P2, false, 3, 4)) per = Math.max(per, toolLimits(Object.assign({}, p, {m1: 1, shift: x, make: {method}}), {kind: toolKind(method), steps: 14})[toolKind(method)]);
    return per / Math.min(1, ratio);
  };
  /* the count valid shifts (no undercut, pointed tips or low contact) with the smallest
   * totals, 0..1 in steps of 0.1 as bestShifts */
  function leastShifts(S1, P1, S2, P2, sun2, N, count) {
    const valid = [];
    for (let sum = 0; sum <= 30 && valid.length < count; sum++)
      for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10; b++) {
        const c = sum - a - b, x = {s1: a / 10, p1: b / 10, p2: c / 10};
        if (c < 0 || c > 10 || valid.length >= count) continue;
        const sh = shiftSet(S1, P1, S2, P2, x, sun2, N);
        if (!sh.problems.length && !(sun2 && sh.x.s2 < -1e-9)) valid.push(x);
      }
    return valid;
  }
  /* smallest module (mm, the smaller stage's) a tool makes on these exact teeth at their
   * least shifts: what the search checks its listed results with. Infinity: none valid.
   * atMost (optional, mm): stops at the first shift that reaches it */
  const toolModuleOf = (S1, P1, S2, P2, method, tool, sun2, N, atMost) => {
    let best = Infinity;
    for (const x of leastShifts(S1, P1, S2, P2, sun2, N, 4)) {
      best = Math.min(best, smallestModule({S1, P1, S2, P2, shift: x, sun2}, method, tool) || Infinity);
      if (best <= atMost) break;
    }
    return best;
  };
  /* Auto teeth range for the search, after freecad.actuators' planetary dialog (max ring
   * teeth = max ring diameter / min module - addendum room; max sun = max ring - 2 x min
   * planet). q: {method, tool (mm), maxDiameter (mm, 0 = none), build (mm: from the
   * bigger ring root out to the body edge, each side)}.
   *   lo: fewest teeth whose tool limit per module is 2/3 of a big gear's (fewer need
   *       shifts against undercut that sharpen the tips past what a tool makes, so a
   *       much bigger module: print 12, CNC 9)
   *   mMin: smallest module the tool makes at lo teeth, mm
   *   rootDiameter: room for the ring roots, mm; ringMax: most ring teeth at mMin
   *   hi: most teeth on a sun or planet: ringMax - 2 x lo (a sun in the biggest ring with
   *       the smallest planets), at most TEETH_HI_MAX (40), as with no diameter limit.
   * problem: a sentence when nothing fits. */
  /* most auto teeth on a sun or planet, as with no diameter limit: 40 searches in about
   * 4 s, 60 in 16 s (a fine tool in a roomy body allows 100 or more); lock Teeth to for more */
  const TEETH_HI_MAX = 40;
  function teethRange(q) {
    const method = q.method || "print", tool = q.tool > 0 ? q.tool : 0, kind = toolKind(method);
    const big = toolPerModule(method, 40);
    let lo = 6;
    while (lo < 30 && !(toolPerModule(method, lo) >= 2 / 3 * big)) lo++;
    const per = toolPerModule(method, lo), mMin = tool > 0 ? tool / ((1 - TOOL_MARGIN[kind]) * per) : 0;
    const out = {lo, hi: 40, mMin, per, rootDiameter: null, ringMax: null, problem: null};
    if (q.maxDiameter > 0) {
      const room = q.maxDiameter - 2 * (q.build || 0);
      out.rootDiameter = room;
      if (!(mMin > 0)) return out;
      /* a ring's root diameter is m x (teeth + 2.5) with no shift */
      out.ringMax = Math.floor(room / mMin - 2.5 + 1e-9);
      out.hi = Math.min(TEETH_HI_MAX, out.ringMax - 2 * lo);
      if (out.hi < lo) out.problem = "Max diameter " + +q.maxDiameter.toFixed(2) + " mm is under the " + +(mMin * (3 * lo + 2.5) + 2 * (q.build || 0)).toFixed(2) +
        " mm the smallest gears need: " + lo + " teeth at the " + +mMin.toFixed(3) + " mm module " + (q.toolName ? "an " + q.toolName : "a " + tool + " mm " + (kind === "nozzle" ? "nozzle" : "end mill")) +
        " makes. Raise the diameter or use a smaller tool.";
    }
    return out;
  }
  /* smallest module (mm) a tool (mm) makes on a set whose smallest gear has z teeth; 0
   * with no tool, Infinity when z is too few for any tool */
  const moduleForTool = (method, tool, z) => {
    if (!(tool > 0)) return 0;
    const per = toolPerModule(method || "print", z);
    return per > 0 ? tool / ((1 - TOOL_MARGIN[toolKind(method || "print")]) * per) : Infinity;
  };
  /* For the search: the largest module 1 that keeps both rings' roots within rootDiameter
   * (mm), or Infinity with none. Its smaller stage must reach mMin. */
  const fitModule1 = (S1, P1, S2, P2, rootDiameter) => {
    if (!(rootDiameter > 0)) return rootDiameter === null || rootDiameter === undefined ? Infinity : 0;
    const ratio = (S1 + P1) / (S2 + P2);
    return rootDiameter / Math.max(2 * P1 + S1 + 2.5, ratio * (2 * P2 + S2 + 2.5));
  };

  /* Planet sleeves (lib/sleeve.js has the contact law and its sources). p.sleeve:
   * {mat: resolved sleeve material, t: shell thickness (mm), preload: squeeze per flank
   * (mm, 0 or missing = auto), tol: print tolerance (mm), nozzle: line width (mm)}.
   * c: what analyse already knows. Per planet mesh: the flank squeezes at the working
   * load, back-flank lift-off, the squeeze limit, mate flank pressure, the core left
   * under the shell, hysteresis and preload drag. Auto preload: per mesh, the least that
   * keeps both flanks touching at its working load (lift-off at W Kv); but one shell
   * meets both of a planet gear's mates and has one shape, so each planet gear takes the
   * larger of its meshes' squeezes, and every mesh of it is worked out at that squeeze. */
  const SLEEVE_TOL_MM = 0.05;      /* printed pitch / profile error, estimate */
  const SLEEVE_NOZZLE_MM = 0.4;
  function sleeveOf(p, c) {
    const s = p.sleeve, mat = s.mat, mm = 1e-3, h = s.t * mm, L = c.b * mm, tol = (s.tol > 0 ? s.tol : SLEEVE_TOL_MM) * mm;
    /* which planet side gets the shell: "P1", "P2", "both", or auto: the slow side. Both
     * sides share the planet's spin, so the pitch line runs slower on the smaller planet
     * gear, and the same torque pushes its teeth harder: that is where a shell's rubbing
     * and heat cost least and its load spreading helps most. Tie: P2 (it drives the output) */
    const side = s.side === "P1" || s.side === "P2" || s.side === "both" ? s.side : "auto";
    const slow = (c.v.r1 || 0) < (c.v.r2 || 0) - 1e-9 ? "P1" : "P2";
    const pick = side === "auto" ? slow : side, on = {1: pick !== "P2", 2: pick !== "P1"};
    const list = [["s1", "P1", 1, false], ["r1", "P1", 1, true], ["r2", "P2", 2, true]].filter(([, , st]) => on[st]);
    if (p.sun2 && on[2]) list.push(["s2", "P2", 2, false]);
    const meshes = {}, rPl = {1: c.rp.s1 * p.P1 / p.S1, 2: c.rp.s2 * p.P2 / p.S2};
    const radius = (m, st, internal) => {
      const a = rPl[st] * Math.sin(c.aw), b = c.rp[m] * Math.sin(c.aw);
      return 1 / (1 / a + (internal ? -1 : 1) / b);
    };
    /* auto preload: lift-off at the mesh's working load (solved for the squeeze) */
    const auto = !(s.preload > 0), used = list.filter(([m]) => c.Ft[m] > 0);
    const preloadOf = (R, W) => {
      if (!auto) return s.preload * mm;
      return SL.crossing(x => L * SL.lineLoad(2 * x, h, mat, R) - W, 0, h / 2, 1e-12 * h);
    };
    let hysW = 0, hys0W = 0, dragW = 0;
    const rate = st => Math.abs(c.qw) * (st === 1 ? p.P1 : p.P2) / (2 * Math.PI);  /* tooth passes per second */
    /* each mesh's own need, then one squeeze per planet gear: the larger */
    const need = {}, stageD0 = {};
    for (const [m, , st, internal] of used) {
      need[m] = preloadOf(radius(m, st, internal), c.Ft[m] / Math.cos(c.aw) * c.Kv[m]);
      stageD0[st] = Math.max(stageD0[st] || 0, need[m]);
    }
    for (const [m, , st, internal] of used) {
      const R = radius(m, st, internal), W = c.Ft[m] / Math.cos(c.aw), Wd = W * c.Kv[m], d0 = stageD0[st], q = SL.mesh({h, mat, R, L, d0});
      const at = q.at(Wd), at0 = q.at(W), loss = 1 - mat.rebound;
      const tight = SL.mesh({h, mat, R, L, d0: d0 + tol});
      const one = {R, W, Wd, d0: d0 / mm, need: need[m] / mm, Fp: q.Fp, lift: q.lift, limit: q.limit, drive: at.drive, back: at.back,
        strain: at.drive / h, peak: q.peak(at.drive), tightFp: tight.Fp, tightPeak: tight.peak(tight.at(Wd).drive)};
      Object.defineProperty(one, "q", {value: q, enumerable: false});
      one.hys = c.N * rate(st) * loss * (q.energy(at0.drive) + q.energy(at0.back));
      one.hys0 = c.N * rate(st) * loss * 2 * q.energy(d0);
      /* the back flank's force rubs as well: extra tangential load 2 F_back cos(a_w) */
      one.drag = c.N * (1 - c.eta[m]) * 2 * q.F(at0.back) * Math.cos(c.aw) * (c.v[m] || 0);
      hysW += one.hys; hys0W += one.hys0; dragW += one.drag;
      meshes[m] = one;
    }
    /* the core: the shell is an involute offset, so the tooth thins by 2 (t - preload)
     * along the base circle; Lewis bending goes as 1 / thickness^2 (taken at the base circle).
     * The shell's lip takes the place of the planet's outer end face (as the shell takes the
     * place of the tooth faces), so the core is t shorter than the face: bending goes as
     * 1 / face width, and the tooth's stiffness as face x thickness^3 */
    const core = {}, d0s = Object.values(meshes).map(q => q.d0);
    const d0min = d0s.length ? Math.min(...d0s) : 0, d0max = d0s.length ? Math.max(...d0s) : 0;
    for (const [st, z, mod, x] of [[1, p.P1, c.m1, c.sh.x.p1], [2, p.P2, c.m2, c.sh.x.p2]]) {
      if (!on[st]) { core[st] = {none: true, sc: 1, face: c.b, factor: 1, stiff: 1}; continue; }
      /* the planet gear's one squeeze sets its core */
      const own = Object.keys(meshes).filter(m => (m === "s1" || m === "r1") === (st === 1)).map(m => meshes[m].d0);
      const d0 = (own.length ? Math.min(...own) : 0) * mm;
      const a0 = PS.ALPHA, db = mod * z * Math.cos(a0), sb = db * ((Math.PI / 2 + 2 * x * Math.tan(a0)) / z + PS.inv(a0));
      const sc = sb - 2 * (s.t - d0 / mm);
      const face = c.b - s.t, ok = sc > 0 && face > 0;
      core[st] = {sb, sc, face, factor: ok ? Math.pow(sb / sc, 2) * c.b / face : Infinity, stiff: ok ? Math.pow(sb / sc, 3) * c.b / face : Infinity};
    }
    const tolMm = tol / mm;
    return {mat, t: s.t, preload: d0max, preloadMin: d0min, auto, tol: tolMm, shared: d0min * mm >= tol, nozzle: s.nozzle > 0 ? s.nozzle : SLEEVE_NOZZLE_MM,
      meshes, core, hysW, hys0W, dragW, side, pick, slow, stages: [1, 2].filter(st => on[st]), play: playOf(c.rp, p, on)};
  }
  /* Output play with the input held: each mesh's play (arc at its pitch line, j) moves
   * ring 2 by w j at ring 2's pitch line. Sun 1 and ring 1 held fix the carrier and the
   * planet's spin; with planet pitch radii p (P1) and q (P2), the kinematics give
   * w = |q - p| / 2p for sun 1, (p + q) / 2p for ring 1 and 1 for ring 2 (sun 2 floats).
   * A sleeved mesh has none. rigid: sum of w with no sleeves; left: what stays. */
  function playOf(rp, p, on) {
    const pr = rp.s1 * p.P1 / p.S1, qr = rp.s2 * p.P2 / p.S2;
    const w = {s1: Math.abs(qr - pr) / (2 * pr), r1: (pr + qr) / (2 * pr), r2: 1};
    const rigid = w.s1 + w.r1 + w.r2, left = (on[1] ? 0 : w.s1 + w.r1) + (on[2] ? 0 : w.r2);
    return {w, rigid, left, ring2Radius: rp.r2};
  }

  /* shock: for each way a hit can break a planet mesh, the output torque at which the
   * first mesh gets there, and the energy all planet meshes then hold (J), which is what
   * a hit can put in before that. Two ways, kept apart because a sleeve moves them
   * opposite ways:
   *   bend: tooth root bending (Lewis, without the speed factor). A sleeved planet bends
   *     on its thinner core, so this falls.
   *   surface: flank pressure on the mate (Hertz for rigid teeth, the thin-layer law on
   *     the sleeve, which spreads the load) or the sleeve's own squeeze limit. This rises.
   * Energy: the planet tooth and the sleeve are springs in series (same force), so each
   * holds its own share. Rigid teeth: ISO 6336's rough mean mesh stiffness, 20 N/(mm um)
   * for steel, scaled by E / 206 GPa (estimate), half of the compliance in the planet
   * tooth (a cantilever, compliance ~ 1 / thickness^3, so a thinner core is softer).
   * The sleeve adds its squeeze work. sleeveShare: the sleeves' part of that energy. */
  const MESH_STIFF_STEEL = 2e10, E_STEEL = 206e9;
  /* Own-weight sag, by beam formulas (no FEA). Two ways to hold it:
   *   sideways (axis level): the body is a tube fixed at ring 1's ears (one end), with the
   *     gear stack's whole weight on it (a solid cylinder of gear material, more than it
   *     weighs, so a high sag). Its deflection, w x^2 (6 L^2 - 4 L x + x^2) / (24 E I),
   *     differs across each stage's face; the planets, held by the carrier and the sun by
   *     the motor shaft, stay straight, so that difference is the mesh's tilt. Each planet
   *     also sags between its two carrier plates (simply supported, w x (L^3 - 2 L x^2 + x^3)
   *     / (24 E I)), adding its own tilt across each face.
   *   upright (axis plumb): each sun and planet is held at its middle (shaft or pin), and
   *     its rim sags. A radial strip of face width b, fixed at the middle, out to the pitch
   *     radius, slopes 2 rho g L^3 / (E b^2) at its end (a strip ignores the hoop that
   *     stiffens a disc, so again a high sag); times the face is the tilt there.
   * Each mesh takes the worse of the two. Returns tilts in m across the face. */
  function sagOf(o) {
    const mm = 1e-3, g = 9.81, gear = o.gear || {}, E = gear.E, rho = gear.rho;
    const none = {mesh: {s1: 0, r1: 0, s2: 0, r2: 0}, sideways: 0, upright: 0, ok: false};
    if (!(E > 0) || !(rho > 0)) return none;
    const b = o.b * mm, L = (2 * o.b + o.gap) * mm;
    const root = Math.max(o.m1 * (o.R1 / 2 + 1.25 + o.sh.x.r1), o.m2 * (o.R2 / 2 + 1.25 + o.sh.x.r2)) * mm, Ro = root + o.t * mm;
    const w = rho * g * Math.PI * Ro * Ro, I = Math.PI * (Math.pow(Ro, 4) - Math.pow(root, 4)) / 4;
    const tube = x => w * x * x * (6 * L * L - 4 * L * x + x * x) / (24 * E * I);
    /* a planet: solid at its root circle, the larger stage's */
    const rP = Math.min(o.m1 * (o.P1 / 2 - 1.25 + o.sh.x.p1), o.m2 * (o.P2 / 2 - 1.25 + o.sh.x.p2)) * mm;
    const wP = rho * g * Math.PI * rP * rP, IP = Math.PI * Math.pow(rP, 4) / 4;
    const beam = x => wP * x * (Math.pow(L, 3) - 2 * L * x * x + Math.pow(x, 3)) / (24 * E * IP);
    const side = {1: Math.abs(tube(b) - tube(0)) + Math.abs(beam(b) - beam(0)), 2: Math.abs(tube(L) - tube(L - b)) + Math.abs(beam(L) - beam(L - b))};
    const rim = rad => 2 * rho * g * Math.pow(rad, 3) / (E * b * b) * b;
    const pitch = {s1: o.m1 * o.S1 / 2 * mm, p1: o.m1 * o.P1 / 2 * mm, s2: o.m2 * o.S2 / 2 * mm, p2: o.m2 * o.P2 / 2 * mm};
    const up = {s1: rim(pitch.s1) + rim(pitch.p1), r1: rim(pitch.p1), s2: rim(pitch.s2) + rim(pitch.p2), r2: rim(pitch.p2)};
    const mesh = {s1: Math.max(side[1], up.s1), r1: Math.max(side[1], up.r1), s2: Math.max(side[2], up.s2), r2: Math.max(side[2], up.r2)};
    const how = {}; for (const m in mesh) how[m] = mesh[m] === up[m] ? "upright" : "sideways";
    return {mesh, how, sideways: Math.max(side[1], side[2]), upright: Math.max(up.s1, up.s2, up.r1, up.r2), tipSideways: tube(L), ok: true};
  }
  /* Face load factor from a tilt f (m) across the face, for a load w per face width
   * (N/m): the teeth give y = w / c under it (c: ISO 6336's rough mean mesh stiffness as
   * above, scaled by E). Springs along the face: while f <= 2 y the whole face touches and
   * the peak load is 1 + f / (2 y) x the mean; past that only part touches and it is
   * sqrt(2 f / y). The same linear-spring result ISO 6336 uses for its face load factor. */
  function sagFactor(f, w, gear) {
    if (!(f > 0) || !(w > 0) || !gear || !(gear.E > 0)) return {K: 1, f: f || 0};
    const y = w / (MESH_STIFF_STEEL * gear.E / E_STEEL), r = f / y;
    return {K: r <= 2 ? 1 + r / 2 : Math.sqrt(2 * r), f, y};
  }
  function shockOf(o) {
    const pre = {s1: "Sun 1 / P1 mesh:", r1: "P1 / ring 1 mesh:", r2: "P2 / ring 2 mesh:", s2: "Sun 2 / P2 mesh:"};
    const stage = {s1: 1, r1: 1, r2: 2, s2: 2};
    const L = o.b * 1e-3, c = MESH_STIFF_STEEL * (o.gear.E / E_STEEL) * L, W = {}, used = [];
    for (const m of ["s1", "r1", "r2"].concat(o.sun2 ? ["s2"] : [])) if (o.Ft[m] > 0) { W[m] = o.Ft[m] / Math.cos(o.aw); used.push(m); }
    if (!used.length) return null;
    const ofMesh = (m, kind) => o.checks.filter(x => x.kind === kind && x.name.indexOf(pre[m]) === 0);
    /* load factor (limit load / working load, speed factor taken out) per mesh */
    const bendLim = m => ({f: ofMesh(m, "bend").reduce((a, x) => Math.min(a, x.sf * (x.Kv || 1)), Infinity), what: "bending"});
    const surfLim = m => {
      const q = o.sl && o.sl.meshes[m];
      if (!q) return {f: ofMesh(m, "contact").reduce((a, x) => Math.min(a, Math.pow(x.sf, x.exp) * (x.Kv || 1)), Infinity), what: "flank pressure"};
      /* mate flank pressure under the sleeve grows with the squeeze: find the load at
       * which it reaches the mate's allowable, capped by the sleeve's squeeze limit */
      const allow = ofMesh(m, "contact").reduce((a, x) => Math.min(a, x.allow), Infinity);
      /* the peak pressure depends on the drive flank squeeze alone, which grows with the
       * load, so solve for the squeeze (preload up to the squeeze limit) and take its load */
      const dl = q.q.dLimit;
      if (!(dl > 0) || q.q.peak(dl) <= allow) return {f: q.limit / W[m], what: "sleeve squeeze"};
      const x = SL.crossing(d => q.q.peak(d) - allow, 0, dl, 1e-12 * dl);
      return {f: q.q.loadAt(x) / W[m], what: "flank pressure"};
    };
    const energy = f => {
      let tooth = 0, sleeve = 0;
      for (const m of used) {
        const Wm = W[m] * f, q = o.sl && o.sl.meshes[m];
        const k = o.sl ? o.sl.core[stage[m]].stiff : 1, cm = 2 * c / (1 + k);
        tooth += o.N * Wm * Wm / (2 * cm);
        if (q) sleeve += o.N * q.q.work(Math.min(Wm, q.limit));
      }
      return {J: tooth + sleeve, share: tooth + sleeve > 0 ? sleeve / (tooth + sleeve) : 0};
    };
    const mode = lim => {
      let f = Infinity, by = null;
      for (const m of used) { const x = lim(m); if (x.f < f) { f = x.f; by = pre[m].replace(" mesh:", "") + " " + x.what; } }
      if (!isFinite(f)) return null;
      const e = energy(f);
      return {T: o.Tout * f, J: e.J, sleeveShare: e.share, by};
    };
    const bend = mode(bendLim), surface = mode(surfLim);
    if (!bend && !surface) return null;
    const worst = !surface || (bend && bend.T <= surface.T) ? bend : surface;
    let Tzero = null;
    if (o.sl) { Tzero = Infinity; for (const m in o.sl.meshes) Tzero = Math.min(Tzero, o.Tout * o.sl.meshes[m].lift / W[m]); }
    /* sleeve stiffness at the working load over the tooth pair's (both in series) */
    let stiffRatio = null;
    if (o.sl) for (const m of used) {
      const q = o.sl.meshes[m]; if (!q || m === "s1" || m === "s2") continue;
      const dd = 1e-9, s = q.q.at(W[m]), ks = (q.q.F(s.drive + dd) - q.q.F(s.drive)) / dd + (s.back > 0 ? (q.q.F(s.back) - q.q.F(Math.max(0, s.back - dd))) / dd : 0);
      const k = o.sl.core[stage[m]].stiff, r = ks / (2 * c / (1 + k));
      stiffRatio = stiffRatio === null ? r : Math.min(stiffRatio, r);
    }
    return {T: worst.T, J: worst.J, by: worst.by, bend, surface, Tzero, meshStiff: c, stiffRatio};
  }

  /* full analysis at module m1 (mm), face width b (mm), wall t (mm) */
  const analyseOnce = p => analyse(p);
  /* Input and output torque match the driven efficiency after every loss. The model puts
   * mesh friction in the tooth torques and charges the other losses (bearings, holding,
   * air, oil, sleeves) to the input, so the output torque is the teeth's and the input
   * torque is powerIn / input speed. With the output torque given that is one pass. With
   * the input torque given, the teeth get what is left after those losses: the tooth
   * torque sc solves torqueIn(sc) = Tin by the secant method; the loss is almost linear in
   * sc, so it lands in 2 to 4 passes. If the losses with no load already take the whole
   * input torque, the drive cannot turn: that is a lock check. */
  function analyse(p) {
    const r = analyseAt(p);
    const given = p.Tout !== undefined && p.Tout !== null ? null : p.Tin;
    if (!(given > 0) || !(r.torqueIn > given * (1 + 1e-9)) || r.eff.lockFw) return r;
    let x0 = given, f0 = r.torqueIn - given, x1 = given * given / r.torqueIn, best = r;
    for (let i = 0; i < 8; i++) {
      const y = analyseAt(p, x1), f1 = y.torqueIn - given;
      best = y;
      if (Math.abs(f1) <= 1e-9 * given || y.eff.lockFw) break;
      const x2 = f1 === f0 ? x1 : x1 - f1 * (x1 - x0) / (f1 - f0);
      x0 = x1; f0 = f1; x1 = x2 > 0 ? x2 : x1 / 4;
      if (x1 < 1e-6 * given) {
        const z = analyseAt(p, 1e-6 * given);
        z.flags.push("Stalls when driven: losses with no load take the whole input torque. Raise the input torque or cut drag.");
        z.checks.push({name: "Locks: losses beat the input torque", kind: "lock", stress: z.torqueIn, allow: given, sf: given / z.torqueIn, exp: 1});
        z.worst = z.checks[z.checks.length - 1];
        z.eff.lockFw = true;
        return z;
      }
    }
    return best;
  }
  function analyseAt(p, toothTorqueIn) {
    const {S1, P1, S2, P2, N} = p, R1 = 2 * P1 + S1, R2 = 2 * P2 + S2;
    const m1 = p.m1, m2 = m1 * (S1 + P1) / (S2 + P2), b = p.b, t = p.t;
    const Ks = p.loadShare || 1, nearTip = p.nearTip !== false;
    const k = kOf(S1, P1, S2, P2), d = p.drive, ratio = ratioOf(k, d);
    const sh = shiftSet(S1, P1, S2, P2, p.shift, p.sun2), aw = sh.aw;
    const made = madeMeshes(p, sh, m1, m1 * (S1 + P1) / (S2 + P2));
    const mu = p.mu || 0, eta = meshEtas(S1, P1, S2, P2, mu, made ? {g: made.g} : sh);
    const fw = flow(k, d, eta), bk = flow(k, {inp: d.out, out: d.inp, fix: d.fix}, eta);
    const sc = toothTorqueIn !== undefined ? toothTorqueIn : p.Tout !== undefined && p.Tout !== null ? (fw.T[d.out] !== 0 ? p.Tout / fw.T[d.out] : 0) : p.Tin;
    const T = {}; for (const m of MEMBERS) T[m] = fw.T[m] * sc;
    /* the same torques with the input power positive, for losses and heat */
    const Tp = {}; for (const m of MEMBERS) Tp[m] = fw.T[m] * Math.abs(sc);
    /* speeds: input rpm -> pitch line speed of each mesh in the carrier frame (m/s) */
    const win = (p.rpm || 0) * Math.PI / 30, qw = win / (k[d.inp] - k[d.fix]);
    /* working pitch radii (profile shift moves the pitch point out by a_w / a) */
    const mm = 1e-3, cr = sh.cdRatio;
    const rp = {s1: m1 * S1 / 2 * cr * mm, r1: m1 * R1 / 2 * cr * mm, s2: m2 * S2 / 2 * cr * mm, r2: m2 * R2 / 2 * cr * mm};
    const centerDistance = m1 * (S1 + P1) / 2 * cr * mm;
    /* signed tangential force each member puts on one planet (planet frame y) */
    const Fp = {}; for (const m of ["s1", "r1", "s2", "r2"]) Fp[m] = T[m] / (N * rp[m]);
    const Fc = T.c / (N * centerDistance);
    const Ft = {}; for (const m in Fp) Ft[m] = Math.abs(Fp[m]) * Ks;
    const v = {}, Kv = {}; for (const m of MESHED) { v[m] = Math.abs(rp[m] * k[m] * qw); Kv[m] = GL.speedFactor(v[m]); }
    const gear = p.gearMat, bm = b * mm;
    const checks = [], flags = [];
    const sag = sagOf({S1, P1, S2, P2, R1, R2, m1, m2, b, t, gap: gapOf(p), sh, gear});
    if (gear && gear.cnc && p.make && p.make.method && p.make.method !== "cnc") flags.push(gear.name + " gears are milled, not printed: set Made by to CNC.");
    /* radial balance of one planet, per stage, outward positive (N): the sun mesh pushes
     * it out, the ring mesh pushes it in (Ft tan a each), and spin throws it out
     * (planet section as a disc at pitch diameter, at carrier speed). A net push in must
     * be held by that stage's sun, a net push out by its ring; either way that member
     * meets the planet on both tooth flanks, Fsup = |R| / (2 tan a) on each, and rubs.
     * A floating sun 2 carries no torque but is what holds stage 2 planets in. */
    const wc = -k[d.fix] * qw, rho = (gear && gear.rho) || 0;
    const spin = (mod, z) => rho * Math.PI / 4 * Math.pow(mod * z * mm, 2) * bm * wc * wc * centerDistance;
    /* P1 and P2 are one rigid body. Its loads (radial push of each stage's teeth and
     * spin) give a net force and a tilting moment; the only things that can push back
     * are the teeth, which lie in the two stage planes (z = -L/2 and +L/2). Two
     * equations (force, moment), two unknown plane reactions: solved below. */
    const gap = gapOf(p), Lp = (b + gap) * mm, z1 = -Lp / 2, z2 = Lp / 2;
    const radial = (F, sp = 1) => {
      const q1 = Math.tan(aw) * (Math.abs(F.s1) - Math.abs(F.r1)) + sp * spin(m1, P1);
      const q2 = Math.tan(aw) * (Math.abs(F.s2) - Math.abs(F.r2)) + sp * spin(m2, P2);
      const Fn = q1 + q2, M = q1 * z1 + q2 * z2;         /* body force and moment */
      const S2 = (Fn * z1 - M) / (z2 - z1), S1 = -Fn - S2; /* plane reactions */
      return {1: -S1, 2: -S2, force: Fn, moment: M};       /* push each plane must hold */
    };
    /* a carrier, when there is one (or it is in the drive), holds the planets instead */
    const ctype = carrierType(p), carrierHolds = ctype !== "none" || [d.inp, d.fix, d.out].includes("c");
    const Rp = radial(Fp), Fsup = {s1: 0, r1: 0, s2: 0, r2: 0}, holder = {};
    for (const st of carrierHolds ? [] : [1, 2]) {
      const sun = "s" + st, ring = "r" + st, R = Rp[st];
      holder[st] = R < 0 ? sun : ring;
      if (R < 0 && st === 2 && !p.sun2) {
        holder[st] = null;
        flags.push("Stage 2 planets pushed in " + (-R).toFixed(1) + " N each with nothing to hold them in mesh. Add sun 2.");
      } else Fsup[holder[st]] = Math.abs(R) / (2 * Math.tan(aw));
    }
    let sl = null, tipLoad = nearTip;
    const UN_mm = dd => +(dd >= 0.1 ? dd.toFixed(2) : dd.toPrecision(2)) + " mm";
    /* face load factor from own-weight sag: the mesh's tilt across the face against the
     * teeth's own give under the load (sagFactor) */
    const Kb = {}; for (const m of MESHED) Kb[m] = Object.assign(sagFactor(sag.mesh[m], (Ft[m] + Fsup[m] * Ks) * Kv[m] / bm, gear), {how: sag.ok ? sag.how[m] : null});
    /* sag as geometry, whatever the load: past the tip clearance (0.25 module) across the
     * face, one end of the teeth runs tip into root while the other loses contact */
    if (sag.ok) for (const [st, mod, ms] of [[1, m1, ["s1", "r1"]], [2, m2, ["s2", "r2"]]]) {
      const f = Math.max(...ms.map(m => sag.mesh[m])) / mm, c = 0.25 * mod, how = sag.how[ms[0]] === "upright" && sag.how[ms[1]] === "upright" ? "upright" : "sideways";
      checks.push({name: "Stage " + st + ": own-weight sag across the face", kind: "sag", stress: f, allow: c, sf: f > 0 ? c / f : Infinity, exp: 1, sagHow: how});
    }
    function bend(name, mem, z, mod, internal, mat, reversed) {
      const Ftm = (Ft[mem] + Fsup[mem] * Ks) * Kv[mem] * Kb[mem].K;
      if (!(Ftm > 0)) return;
      const y = GS.lewisY(z, internal, tipLoad && !(sl && sl.shared && sl.meshes[mem]));
      if (y.extrapolated) flags.push(name.replace(/ bending$/, "") + " (" + z + "-tooth gear): below the Lewis table, bending is extrapolated");
      /* a sleeved planet bends on its thinner core */
      const core = sl && /: P[12] bending$/.test(name) ? sl.core[name.indexOf("P1 bending") >= 0 ? 1 : 2].factor : 1;
      const s = GS.bendingStress(Ftm, bm, mod * mm, y.Y) * core, allow = mat.bendAllow * (reversed ? REVERSED_BEND : 1);
      checks.push({name, kind: "bend", stress: s, allow, sf: allow / s, exp: 1, Y: y.Y, reversed: !!reversed, fullAllow: mat.bendAllow, Kv: Kv[mem], v: v[mem], core, Ksag: Kb[mem].K, sagHow: Kb[mem].how});
    }
    function contact(name, mem, z1, z2, mod, internal, mat1, mat2) {
      const Ftm = (Ft[mem] + Fsup[mem] * Ks) * Kv[mem];
      if (!(Ftm > 0)) return;
      if (sl && sl.meshes[mem]) {
        /* the sleeve spreads the load: peak pressure on the mating flank (thin layer) */
        const q = sl.meshes[mem], allow = mat1.contactAllow;
        checks.push({name: name + " on the sleeve", kind: "contact", stress: q.peak, allow, sf: allow / q.peak, exp: 1.25, Kv: Kv[mem], v: v[mem], sleeve: true});
        return;
      }
      /* Hertz pressure goes as the square root of the load: the peak load per face width
       * is K x the mean (the sleeve, soft, follows the tilt, so it is left out above) */
      const s = GS.contactStress(Ftm * Kb[mem].K, bm, mod * mm, z1, z2, internal, mat1, mat2), allow = Math.min(mat1.contactAllow, mat2.contactAllow);
      checks.push({name, kind: "contact", stress: s, allow, sf: allow / s, exp: 2, Kv: Kv[mem], v: v[mem], Ksag: Kb[mem].K, sagHow: Kb[mem].how});
    }
    /* back-drive carrying the same output torque */
    const Tb = {}; for (const m of MEMBERS) Tb[m] = bk.T[m] * Math.abs(T[d.out]);
    const Fpb0 = {}; for (const m of MESHED) Fpb0[m] = Tb[m] / (N * rp[m]);
    const rev1 = Fp.s1 !== 0 && Fp.r1 !== 0 && Math.sign(Fp.s1) === Math.sign(Fp.r1);
    const rev2 = Fp.s2 !== 0 && Fp.r2 !== 0 && Math.sign(Fp.s2) === Math.sign(Fp.r2);
    if (p.sleeve && p.sleeve.mat && p.sleeve.t > 0) {
      sl = sleeveOf(p, {rp, aw, Ft, Kv, v, qw, eta, N, b, m1, m2, sh});
      /* a preload above the print error keeps two tooth pairs loaded: load at mid
       * height (Lewis LEWIS_MID) in place of the tip (estimate) */
      /* (per mesh, in bend: only the sleeved meshes share their load) */
    }
    bend("Sun 1 / P1 mesh: sun 1 bending", "s1", S1, m1, false, gear);
    bend("Sun 1 / P1 mesh: P1 bending", "s1", P1, m1, false, gear, rev1);
    contact("Sun 1 / P1 mesh: surface", "s1", S1, P1, m1, false, gear, gear);
    bend("P1 / ring 1 mesh: P1 bending", "r1", P1, m1, false, gear, rev1);
    bend("P1 / ring 1 mesh: ring 1 bending", "r1", R1, m1, true, gear);
    contact("P1 / ring 1 mesh: surface", "r1", P1, R1, m1, true, gear, gear);
    bend("P2 / ring 2 mesh: P2 bending", "r2", P2, m2, false, gear, rev2);
    bend("P2 / ring 2 mesh: ring 2 bending", "r2", R2, m2, true, gear);
    contact("P2 / ring 2 mesh: surface", "r2", P2, R2, m2, true, gear, gear);
    if (p.sun2) {
      bend("Sun 2 / P2 mesh: sun 2 bending", "s2", S2, m2, false, gear);
      bend("Sun 2 / P2 mesh: P2 bending", "s2", P2, m2, false, gear, rev2);
      contact("Sun 2 / P2 mesh: surface", "s2", S2, P2, m2, false, gear, gear);
    }
    if (sl) {
      const label = {s1: "Sun 1 / P1", r1: "P1 / ring 1", r2: "P2 / ring 2", s2: "Sun 2 / P2"};
      const mate = {s1: "sun 1", r1: "ring 1", r2: "ring 2", s2: "sun 2"};
      /* sleeve faults go to sl.problems (the page's red bar); the backlash note stays a flag */
      const prob = sl.problems = [];
      for (const m in sl.meshes) {
        const q = sl.meshes[m];
        checks.push({name: label[m] + " mesh: sleeve squeeze", kind: "sleeve", stress: q.strain, allow: sl.mat.strainLim, sf: q.limit > 0 ? q.limit / q.Wd : 0, exp: 1, unit: "strain"});
        if (q.tightPeak > gear.contactAllow) prob.push("A " + UN_mm(sl.tol) + " print error can squeeze the sleeve " + UN_mm(q.d0 + sl.tol) +
          ": " + mate[m] + " flank pressure " + (q.tightPeak / 1e6).toFixed(0) + " MPa, over its " + (gear.contactAllow / 1e6).toFixed(0) + " MPa. Use a softer or thicker sleeve.");
      }
      for (const st of sl.stages) {
        if (!(sl.core[st].sc > 0)) prob.push("P" + st + " has no core left under a " + UN_mm(sl.t) + " sleeve: thinner sleeve or bigger module.");
        else if (!(sl.core[st].face > 0)) prob.push("P" + st + "'s " + UN_mm(sl.t) + " sleeve lip takes its whole " + UN_mm(sl.t + sl.core[st].face) + " face: thinner sleeve or wider face.");
      }
      if (!sl.mat.cast && sl.t < sl.nozzle - 1e-9) prob.push("Sleeve " + UN_mm(sl.t) + " is thinner than one " + UN_mm(sl.nozzle) + " nozzle line: print it thicker or use a finer nozzle.");
      if (sl.stages.length < 2) flags.push("Sleeve on P" + sl.stages[0] + " only: P" + (3 - sl.stages[0]) + "'s meshes keep their play, " +
        (100 * sl.play.left / sl.play.rigid).toFixed(0) + "% of the rigid output play.");
      if (sl.preloadMin < sl.tol) flags.push("Preload " + UN_mm(sl.preloadMin) + " is under the " + UN_mm(sl.tol) + " print error: some teeth will have backlash, others squeeze harder.");
      if (sl.preload / sl.t > sl.mat.strainLim) prob.push("Preload " + UN_mm(sl.preload) + " squeezes the " + UN_mm(sl.t) + " sleeve past its " + (100 * sl.mat.strainLim).toFixed(0) + "% limit.");
    }
    /* the made shape: each mesh keeps contact (ratio at least MIN_CONTACT) and no tip runs
     * into a milled root. SF = target x margin, so it passes exactly when the shape works */
    if (made) {
      const tg = p.target > 0 ? p.target : 1, word = made.method === "print" ? "printed" : "milled";
      const meshes = [["Sun 1 / P1", "s1", "sun 1", "P1"], ["P1 / ring 1", "r1", "P1", "ring 1"], ["P2 / ring 2", "r2", "P2", "ring 2"]];
      if (p.sun2) meshes.push(["Sun 2 / P2", "s2", "sun 2", "P2"]);
      for (const [nm, key, a, c] of meshes) {
        const q = made.cr[key];
        checks.push({name: nm + " mesh: contact ratio as " + word, kind: "made", what: "contact", stress: MIN_CONTACT, allow: q.ea, sf: tg * q.ea / MIN_CONTACT});
        if (q.reach2 > 0) checks.push({name: nm + " mesh: " + c + " tips vs " + word + " " + a + " roots", kind: "made", what: "reach", stress: q.reach2, allow: 1, sf: tg / q.reach2});
        if (q.reach1 > 0) checks.push({name: nm + " mesh: " + a + " tips vs " + word + " " + c + " roots", kind: "made", what: "reach", stress: q.reach1, allow: 1, sf: tg / q.reach1});
      }
    }
    /* the carrier's plain bearings (see bearingLoads). Mid plate: the planet's axle turns
     * in a 3 mm hole between the stages. Pin: the planet turns on its pin along its whole
     * length (2 b + gap), the pin held at the end plates' mid planes. */
    const cr0 = carrierPlate(S1, P1, S2, P2, m1, sh), car = {type: ctype, lossFw: 0, lossBk: 0, lossFwT: 0, lossBkT: 0};
    /* needle bearings: p.bearing === "needle" with the pin carrier */
    const ndl = ctype === "pin" && p.bearing === "needle", oiled = p.oiled !== undefined ? !!p.oiled : mu > 0 && mu < 0.1;
    const NB = dd => NEEDLES.find(x => x.Fw === dd) || null;
    if (ctype !== "none") {
      const target = p.target || 1.5, pinYield = (p.pinMat && p.pinMat.yield) || CARRIER.pinYield, allowB = gear.bendAllow;
      const stageV = (F, Rq) => [[Rq.q1, F.s1 + F.r1], [Rq.q2, F.s2 + F.r2]];
      const rq = (F, sp = 1) => ({q1: Math.tan(aw) * (Math.abs(F.s1) - Math.abs(F.r1)) + sp * spin(m1, P1), q2: Math.tan(aw) * (Math.abs(F.s2) - Math.abs(F.r2)) + sp * spin(m2, P2)});
      const vf = stageV(Fp, rq(Fp)), vb = stageV(Fpb0, rq(Fpb0));
      /* the same with no spin: the part of the bearing load that grows with torque */
      const vf0 = stageV(Fp, rq(Fp, 0)), vb0 = stageV(Fpb0, rq(Fpb0, 0));
      /* a needle bearing in each stage sits at that stage's face middle, where the
       * stage's force acts, so each carries its own stage: load per bearing (N) */
      const nLoad = v => [Math.hypot(v[0][0], v[0][1]), Math.hypot(v[1][0], v[1][1])];
      const nrel = Math.abs(qw) * 30 / Math.PI, lifeH = p.lifeH > 0 ? p.lifeH : LIFE_H;
      const g = gap * mm, bb = b * mm, plateT = plateThicknessOf(m1);
      /* the pin's support: the plate's middle, but no deeper than in a CARRIER.t plate: a
       * stiff pin in a thick plate bears near the plate's inner face (as a beam on an
       * elastic foundation, loaded at its end, whose reaction sits at that end), so a
       * thicker plate does not lengthen the pin's lever */
      const aPin = (b + gap / 2 + CARRIER.clear + Math.min(plateT, CARRIER.t) / 2) * mm;
      const Lb = ctype === "mid" ? plateT * mm : 2 * bb + g, zAx = g / 2;
      /* torque through the planet between its stages */
      const Tax = Math.abs(m2 * P2 / 2 * cr * mm * (Fp.r2 - Fp.s2));
      const rootP1 = m1 * (P1 / 2 - 1.25 + sh.x.p1), rootP2 = m2 * (P2 / 2 - 1.25 + sh.x.p2);
      const ht1 = m1 * (sh.ha.p1 + 1.25), ht2 = m2 * (sh.ha.p2 + 1.25);
      const bendSf = nm => checks.filter(c => c.name.indexOf(nm) >= 0 && c.kind === "bend").reduce((x, c) => Math.min(x, c.sf), Infinity);
      const sfP1 = bendSf(": P1 bending"), sfP2 = bendSf(": P2 bending");
      const bl = bearingLoads(vf[0], vf[1], bb, g, Lb, zAx, ctype === "pin" ? aPin : 0);
      /* everything at one pin diameter d (mm); d = 0 for the mid plate */
      const at = dmm => {
        const nb = ndl ? NB(dmm) : null;
        const rb = ctype === "pin" ? (nb ? dmm / 2 : (dmm + CARRIER.boreClear) / 2) : 0;   /* bore radius, mm */
        const rbo = ctype === "pin" ? (nb ? nb.D / 2 : rb + linT(p)) : 0;                    /* hole in the plastic, mm */
        const rf = (ctype === "pin" ? rb : cr0.axle) * mm;                        /* friction radius */
        const Do = 2 * cr0.axle * mm, Di = 2 * rbo * mm;
        const I = Math.PI * (Math.pow(Do, 4) - Math.pow(Di, 4)) / 64, c = Do / 2;
        const sb = I > 0 ? bl.axleM * c / I : Infinity, tau = I > 0 ? Tax * c / (2 * I) : Infinity;
        const axleVm = Math.sqrt(sb * sb + 3 * tau * tau);
        /* pressure on the plastic: on the bore, or on the lining's outside */
        let press = bl.peak / (2 * (ctype === "pin" ? rbo * mm : rf)), nd = null;
        if (nb) {
          /* the cup presses on the plastic over D x C; rating life ISO 281, exponent 10/3 */
          const Pn = nLoad(vf), Pm = Math.max(Pn[0], Pn[1]);
          press = Pm / (nb.D * mm * nb.C * mm);
          const L10 = Pm > 0 && nrel > 0 ? 1e6 / (60 * nrel) * Math.pow(nb.Cr / Pm, 10 / 3) : Infinity, nlim = oiled ? nb.nO : nb.nG;
          nd = Object.assign({}, nb, {P: Pn, rpm: nrel, L10, lifeH, nlim, oiled, sfStatic: Pm > 0 ? nb.C0r / Pm : Infinity,
                                     sfLife: isFinite(L10) ? Math.pow(L10 / lifeH, 0.3) : Infinity, sfSpeed: nrel > 0 ? nlim / nrel : Infinity});
        }
        const mB1 = (rootP1 - rbo) / ht1, mB2 = (rootP2 - rbo) / ht2;
        const kb1 = ctype === "pin" ? rimFactor(mB1) : 1, kb2 = ctype === "pin" ? rimFactor(mB2) : 1;
        const pinS = ctype === "pin" ? 32 * bl.pinM / (Math.PI * Math.pow(dmm * mm, 3)) : 0;
        const sf = {rim1: sfP1 / kb1, rim2: sfP2 / kb2, axle: allowB / axleVm, press: allowB / press, pin: ctype === "pin" ? pinYield / pinS : Infinity};
        /* the pin side holds when the pin and its bore pressure meet the target; the
         * planet side when the bore does not weaken the teeth (K_B = 1) or they still
         * meet it, and the tube between the stages meets it */
        const pinOk = Math.min(sf.pin, sf.press) >= target && (!nd || (Math.min(nd.sfStatic, nd.sfLife) >= target && nd.sfSpeed >= 1));
        const rimOk = (kb1 === 1 || sf.rim1 >= target) && (kb2 === 1 || sf.rim2 >= target) && sf.axle >= target;
        return {d: dmm, rb, rbo, rf, axleVm, sb, tau, press, mB1, mB2, kb1, kb2, pinS, sf, pinOk, rimOk, needle: nd};
      };
      let ch;
      /* needles: the sizes that fit inside one stage's face */
      const sizes = ndl ? NEEDLES.filter(x => x.C <= b + 1e-9).map(x => x.Fw) : PIN_SIZES;
      const holeR = dd => (ndl ? NB(dd).D / 2 : (dd + CARRIER.boreClear) / 2 + linT(p));
      if (ctype === "mid") ch = at(0);
      else if (p.pin > 0 && (!ndl || NB(+p.pin))) ch = at(+p.pin);
      else {
        const fit = sizes.filter(dd => holeR(dd) < cr0.axle).map(at);
        const pinMin = x => Math.min(x.sf.pin, x.sf.press, x.needle ? Math.min(x.needle.sfStatic, x.needle.sfLife) : Infinity);
        ch = fit.find(x => x.pinOk && x.rimOk) || fit.find(x => x.pinOk) || fit.reduce((u, x) => (!u || pinMin(x) > pinMin(u) ? x : u), null) || at(sizes.length ? sizes[0] : PIN_SIZES[0]);
        ch.auto = true;
        if (ndl && !sizes.length) flags.push("No needle bearing fits a " + b.toFixed(2) + " mm face: widen the gears to 6 mm or more.");
      }
      Object.assign(car, ch, {aPin: aPin / mm, Lb: Lb / mm, axleR: cr0.axle, Tax, F: bl.F, M: bl.M, pinM: bl.pinM, axleM: bl.axleM, pinR: bl.R, integ: bl.integ, peak: bl.peak, linName: ch.needle ? ch.needle.name + " needle bearings" : ctype === "pin" && liningOf(p) ? liningOf(p).mat.name : null});
      if (ctype === "pin") {
        /* largest bore keeping the rim and the planet wall at the target, smallest pin
         * that keeps the pin and its bore pressure there (0.1 mm steps) */
        let maxD = 0, minD = null;
        const steps = []; if (ndl) { for (const dd of sizes) if (holeR(dd) < cr0.axle) steps.push(dd); }
        else for (let dd = 0.5; (dd + CARRIER.boreClear) / 2 + linT(p) < cr0.axle; dd += 0.1) steps.push(dd);
        /* a bigger pin only helps the pin and its bore (pinOk turns on once) and only hurts
         * the rim and the tube (rimOk turns off once), so bisect the steps for both edges:
         * a big module has tens of thousands of 0.1 mm steps */
        const ok = new Map(), atStep = i => { if (!ok.has(i)) ok.set(i, at(steps[i])); return ok.get(i); };
        const edge = test => { let lo = -1, hi = steps.length; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (test(atStep(mid))) hi = mid; else lo = mid; } return hi; };
        if (steps.length) {
          const firstPin = edge(x => x.pinOk), firstBad = edge(x => !x.rimOk);
          if (firstPin < steps.length) minD = steps[firstPin];
          if (firstBad > 0) maxD = steps[firstBad - 1];
        }
        car.maxPin = maxD; car.minPin = minD;
        /* the bore thins the rim under the planet teeth: AGMA K_B on their bending */
        for (const c of checks) if (c.kind === "bend" && (c.name.indexOf(": P1 bending") >= 0 || c.name.indexOf(": P2 bending") >= 0)) {
          const kb = c.name.indexOf("P1") >= 0 ? ch.kb1 : ch.kb2, mB = c.name.indexOf("P1") >= 0 ? ch.mB1 : ch.mB2;
          if (kb > 1) { c.stress *= kb; c.sf = c.allow / c.stress; c.kb = kb; c.mB = mB; }
        }
        checks.push({name: "Carrier pin bending (" + ((p.pinMat && p.pinMat.name) || CARRIER.pinName) + ")", kind: "pin", stress: ch.pinS, allow: pinYield, sf: ch.sf.pin, exp: 1});
        /* each plate holds its pin end in a hole as deep as the plate: the pin's reaction
         * over pin diameter x plate thickness (plates thin with the module) */
        if (bl.R && ch.d > 0) {
          const pm = p.plateMat, allowP = pm && pm.yield > 0 ? pm.yield : allowB, pressP = Math.max(bl.R[0], bl.R[1]) / (ch.d * mm * plateT * mm);
          checks.push({name: "Carrier plate on pin: bearing pressure", kind: "bearing", stress: pressP, allow: allowP, sf: pressP > 0 ? allowP / pressP : Infinity, exp: 1, plateT});
        }
      }
      checks.push({name: ch.needle ? "Planet on needle cup: bearing pressure" : ctype === "pin" ? "Planet on pin: bearing pressure" : "Planet axle in plate: bearing pressure", kind: "bearing", stress: ch.press, allow: allowB, sf: ch.sf.press, exp: 1});
      if (ch.needle) {
        const n = ch.needle, Pm = Math.max(n.P[0], n.P[1]);
        checks.push({name: "Needle bearing " + n.name + ": static load", kind: "needle", stress: Pm, allow: n.C0r, sf: n.sfStatic, exp: 1, unit: "N"});
        if (n.rpm > 0) {
          checks.push({name: "Needle bearing " + n.name + ": life", kind: "needle", stress: n.L10, allow: n.lifeH, sf: n.sfLife, exp: 1, unit: "h", life: true});
          checks.push({name: "Needle bearing " + n.name + ": speed", kind: "needle", stress: n.rpm, allow: n.nlim, sf: n.sfSpeed, exp: 1, unit: "rpm"});
        }
        flags.push("Needle bearings run on the pin: use a hardened steel pin (670 HV or more), not " + ((p.pinMat && p.pinMat.name) || CARRIER.pinName) + ".");
      }
      checks.push({name: ctype === "pin" ? "Planet tube between stages" : "Planet axle between stages", kind: "axle", stress: ch.axleVm, allow: allowB, sf: ch.sf.axle, exp: 1, rim: ch.sb, tau: ch.tau});
      /* tilt the bearing play allows before it pushes back (rad): diametral play / length.
       * Play at the outer end of each face = tilt * (b + gap / 2). */
      car.tilt = ctype === "mid" ? 2 * CARRIER.holeClear / plateThicknessOf(m1) : CARRIER.boreClear / (2 * b + gap);
      car.play = car.tilt * (b + gap / 2);
      if (car.play > 0.1) flags.push("The carrier's play lets each planet tilt " + (car.tilt * 180 / Math.PI).toFixed(1) + " deg, " +
        car.play.toFixed(2) + " mm at the face ends, before it holds: the teeth take the tilt at their ends first.");
      if (mu > 0) {
        if (ch.needle) {
          const rw = N * NEEDLE_MU * ch.d / 2 * mm * Math.abs(qw), sum = v => { const P = nLoad(v); return P[0] + P[1]; };
          car.lossFw = rw * sum(vf); car.lossBk = rw * sum(vb); car.lossFwT = rw * sum(vf0); car.lossBkT = rw * sum(vb0);
        } else {
          const integ = v => bearingInteg(v[0], v[1], bb, g, Lb);
          car.lossFw = N * mu * ch.rf * Math.abs(qw) * bl.integ;
          car.lossBk = N * mu * ch.rf * Math.abs(qw) * integ(vb);
          car.lossFwT = N * mu * ch.rf * Math.abs(qw) * integ(vf0);
          car.lossBkT = N * mu * ch.rf * Math.abs(qw) * integ(vb0);
        }
      }
    }
    /* sun 2 holder: sun 2 floats between the planets (no carrier touches it), so it would
     * slide out. A pin fixed in sun 1 runs through a bore in sun 2 to a cap above it; sun
     * 1's end face stops it the other way. The planets centre sun 2, so the pin carries
     * almost no side load (no loss counted). The two suns turn at different speeds, so
     * sun 2 turns on the pin at (k_s2 - k_s1) q. Pin: the carrier pin size where both
     * suns keep their bending at the target with the bore (AGMA K_B), else the largest
     * size that does. The cap clears sun 2's teeth (radius up to its root - 0.5 mm). */
    let sunHold = null;
    if (p.sun2) {
      const target = p.target || 1.5;
      const rootS1 = m1 * (S1 / 2 - 1.25 + sh.x.s1), rootS2 = m2 * (S2 / 2 - 1.25 + sh.x.s2);
      const htS1 = m1 * (sh.ha.s1 + 1.25), htS2 = m2 * (sh.ha.s2 + 1.25);
      const sunSf = nm => checks.filter(c => c.name.indexOf(nm) >= 0 && c.kind === "bend").reduce((x, c) => Math.min(x, c.sf), Infinity);
      const sf1 = sunSf(": sun 1 bending"), sf2 = sunSf(": sun 2 bending");
      const at = dd => {
        const rb = (dd + CARRIER.boreClear) / 2, mB1 = (rootS1 - rb) / htS1, mB2 = (rootS2 - rb) / htS2;
        const kb1 = rimFactor(mB1), kb2 = rimFactor(mB2);
        return {d: dd, rb, mB1, mB2, kb1, kb2, ok: (kb1 === 1 || sf1 / kb1 >= target) && (kb2 === 1 || sf2 / kb2 >= target)};
      };
      const cap = ctype === "pin" && car.d > 0 ? car.d : 3;
      const fit = PIN_SIZES.filter(dd => dd <= cap && (dd + CARRIER.boreClear) / 2 + 0.5 < Math.min(rootS1, rootS2)).map(at);
      const okd = fit.filter(x => x.ok);
      const ch = okd.length ? okd[okd.length - 1] : fit.length ? fit[0] : at(PIN_SIZES[0]);
      const capR = Math.max(ch.rb + 0.5, Math.min(rootS2 - 0.5, ch.d / 2 + CARRIER.capRim));
      sunHold = Object.assign({}, ch, {capR, capT: plateThicknessOf(m1), relRpm: (k.s2 - k.s1) * qw * 30 / Math.PI});
      if (!fit.length || capR > rootS2 - 0.5) flags.push("Sun 2 is too small for a " + UN_mm(ch.d) + " pin and cap: hold it another way.");
      else if (!ch.ok) flags.push("A " + UN_mm(ch.d) + " pin bore drops the suns' teeth under the target: hold sun 2 another way, or widen the suns.");
      if (ctype === "pin") {
        const cp = carrierPlate(S1, P1, S2, P2, m1, sh, car.d);
        sunHold.plateRin = cp.rIn;
        if (cp.rIn > 0 && capR > cp.rIn - 0.5) flags.push("Sun 2's cap reaches the top carrier plate: open the plate or shrink the cap.");
      }
      for (const c of checks) if (c.kind === "bend" && (c.name.indexOf(": sun 1 bending") >= 0 || c.name.indexOf(": sun 2 bending") >= 0)) {
        const one = c.name.indexOf("sun 1") >= 0, kb = one ? ch.kb1 : ch.kb2;
        if (kb > 1) { c.stress *= kb; c.sf = c.allow / c.stress; c.kb = kb; c.mB = one ? ch.mB1 : ch.mB2; }
      }
    }
    /* mesh heat: VDI 2736 root temperature of each gear. The guideline's housing term
     * R_lambda,G / A_G is taken as 1 / (h A): all the loss leaves through the housing skin
     * (a closed cylinder, outer diameter by both stages plus end walls) at h W/m^2K.
     * h = 0 means open gears (no housing term). */
    const loss = meshLosses(k, d, Tp, eta, win), heat = [];
    /* rubbing of the members that hold the planets in place (both flanks, so 2 Fsup) */
    const supLoss = sup => { let L = 0; for (const m of MESHED) L += N * (1 - eta[m]) * 2 * sup[m] * (v[m] || 0); return L; };
    /* losses split: the part that grows with torque (teeth and bearings under the mesh
     * forces) and spin drag (planets flung out at carrier speed), which does not. The
     * torque part is the loss with spin taken out, or the whole loss when spin lowers it
     * (spin can push a planet against its ring push and unload it). */
    const supF = R => { const f = {s1: 0, r1: 0, s2: 0, r2: 0}; for (const st of carrierHolds ? [] : [1, 2]) { const h = R[st] < 0 ? "s" + st : "r" + st; if (st === 2 && R[st] < 0 && !p.sun2) continue; f[h] = Math.abs(R[st]) / (2 * Math.tan(aw)); } return f; };
    const supFw = {}; for (const m of MESHED) { supFw[m] = N * (1 - eta[m]) * 2 * Fsup[m] * (v[m] || 0); loss[m] += supFw[m]; }
    const lossSupFw = MESHED.reduce((acc, m) => acc + supFw[m], 0);
    if (sl) for (const m in sl.meshes) loss[m] += sl.meshes[m].drag;     /* preload rubbing, as mesh heat */
    const Fpb = Fpb0;
    const lossSupBk = supLoss(supF(radial(Fpb)));
    const lossSupFwT = supLoss(supF(radial(Fp, 0))), lossSupBkT = supLoss(supF(radial(Fpb, 0)));
    const pInFw = Tp[d.inp] * win, pInBk = Math.abs(T[d.out] * (k[d.out] - k[d.fix]) * qw);
    /* torque losses take their share of the power through (eta_t); when that is 0 or less
     * friction beats the input at any torque and the drive locks. Spin drag is a fixed
     * power on top: eff = P_out / (P_in,mesh + all bearing and holding losses). Back-driven:
     * torque losses only, since spin drag is gone when it stands still (self-locking). */
    /* air drag of every turning part, at its speed in the housing (rad/s): suns, rings,
     * each planet (P1 and P2 faces) and the planets' orbit, taken as a disk out to the
     * planet tips at carrier speed. Spin drag only: it never locks the drive. */
    const wOf = m => wc + k[m] * qw, wP = wc + qw, tipP1 = m1 * (P1 / 2 + 1) * mm, tipP2 = m2 * (P2 / 2 + 1) * mm;
    const ringOut = (R, mod) => mod * (R / 2 + 1.25) * mm + t * mm;
    const wind = {s1: windage(wOf("s1"), m1 * (S1 / 2 + 1) * mm), s2: p.sun2 ? windage(wOf("s2"), m2 * (S2 / 2 + 1) * mm) : 0,
      r1: windage(wOf("r1"), ringOut(R1, m1), m1 * (R1 / 2 - 1) * mm), r2: windage(wOf("r2"), ringOut(R2, m2), m2 * (R2 / 2 - 1) * mm),
      planets: N * (windage(wP, tipP1) + windage(wP, tipP2)), orbit: windage(wc, centerDistance + Math.max(tipP1, tipP2))};
    const windW = Object.values(wind).reduce((a, x) => a + x, 0);
    /* oil bath, axis level: p.oilLevel = oil depth / bore diameter (0 = oil film only, no
     * bath), bore = the bigger ring's root circle, length both stages. Each part dips by
     * oil surface - its lowest point. Planets: averaged over 24 orbit positions at their
     * own spin. Their orbit: a disk out to the planet tips at carrier speed, face both
     * stages, scaled by the share of that disk the planets fill. */
    const churnP = {s1: 0, s2: 0, r1: 0, r2: 0, planets: 0, orbit: 0};
    const lvl = p.oilLevel > 0 ? Math.min(1, p.oilLevel) : 0, nu = (p.oilCst > 0 ? p.oilCst : 32) * 1e-6;
    let oilV0 = 0;
    if (lvl > 0 && win > 0) {
      const Rb = Math.max(m1 * (R1 / 2 + 1.25), m2 * (R2 / 2 + 1.25)) * mm, L = (2 * b + gapOf(p)) * mm, ys = -Rb + 2 * Rb * lvl;
      const th = Math.acos(1 - 2 * lvl); oilV0 = Rb * Rb * (th - Math.sin(th) * Math.cos(th)) * L;
      const dip = (yc, Ra) => ys - (yc - Ra), tipS1 = m1 * (S1 / 2 + 1) * mm, tipS2 = m2 * (S2 / 2 + 1) * mm;
      churnP.s1 = churn(wOf("s1"), rp.s1, tipS1, bm, dip(0, tipS1), oilV0, nu);
      if (p.sun2) churnP.s2 = churn(wOf("s2"), rp.s2, tipS2, bm, dip(0, tipS2), oilV0, nu);
      churnP.r1 = churn(wOf("r1"), rp.r1, Rb, bm, dip(0, Rb), oilV0, nu);
      churnP.r2 = churn(wOf("r2"), rp.r2, Rb, bm, dip(0, Rb), oilV0, nu);
      const rP1 = m1 * P1 / 2 * mm, rP2 = m2 * P2 / 2 * mm, K = 24;
      for (let i = 0; i < K; i++) {
        const yc = centerDistance * Math.sin(2 * Math.PI * i / K);
        churnP.planets += N / K * (churn(wP, rP1, tipP1, bm, dip(yc, tipP1), oilV0, nu) + churn(wP, rP2, tipP2, bm, dip(yc, tipP2), oilV0, nu));
      }
      /* the orbit is the annulus Ri..Ro, both stages long (L); each planet fills its own
       * stage only (face bm), so the share filled is N (tipP1^2 + tipP2^2) bm / ((Ro^2 - Ri^2) L) */
      const Ro = centerDistance + Math.max(tipP1, tipP2), Ri = Math.max(0, centerDistance - Math.max(tipP1, tipP2));
      const fill = Math.min(1, N * (tipP1 * tipP1 + tipP2 * tipP2) * bm / ((Ro * Ro - Ri * Ri) * L));
      churnP.orbit = fill * churn(wc, centerDistance, Ro, L, dip(0, Ro), oilV0, nu, Ri);
    }
    const churnW = Object.values(churnP).reduce((a, x) => a + x, 0);
    /* inertia seen at the input shaft (kg m^2): each part's J times (its speed / input
     * speed)^2; planets add their orbit m centerDistance^2. Steady efficiency does not depend on it. */
    const Jp = {sun1: 0, sun2: 0, ring1: 0, ring2: 0, planets: 0};  /* at the input shaft */
    if (rho > 0) {
      const wi = win || 1e-30, add = (part, J, w) => { Jp[part] += J * (w / wi) * (w / wi); };
      add("sun1", Jcyl(rho, rp.s1 / cr, bm), wOf("s1")); if (p.sun2) add("sun2", Jcyl(rho, rp.s2 / cr, bm), wOf("s2"));
      add("ring1", Jcyl(rho, ringOut(R1, m1), bm, rp.r1 / cr), wOf("r1")); add("ring2", Jcyl(rho, ringOut(R2, m2), bm, rp.r2 / cr), wOf("r2"));
      const rP1 = m1 * P1 / 2 * mm, rP2 = m2 * P2 / 2 * mm, mP = rho * Math.PI * bm * (rP1 * rP1 + rP2 * rP2);
      add("planets", N * (Jcyl(rho, rP1, bm) + Jcyl(rho, rP2, bm)), wP); add("planets", N * mP * centerDistance * centerDistance, wc);
    }
    const Jin = Object.values(Jp).reduce((a, x) => a + x, 0), Jout = Jin / (ratio * ratio);
    /* sleeves: preload rubbing and the preload's own hysteresis are there at any torque;
     * the rest of the hysteresis grows with the load */
    const slFix = sl ? sl.dragW + sl.hys0W : 0, slLoad = sl ? sl.hysW - sl.hys0W : 0;
    const lossTot = lossSupFw + car.lossFw + windW + churnW + slFix + slLoad;
    const ltFw = Math.min(lossSupFw + car.lossFw, lossSupFwT + car.lossFwT) + slLoad, dragFw = lossTot - ltFw;
    const etaT = fw.eff - (pInFw > 0 ? ltFw / pInFw : 0), pOut = fw.eff * pInFw;
    const effFw = !(etaT > 0) ? etaT : pInFw > 0 ? pOut / (pInFw + lossTot) : fw.eff;
    const effBk = bk.eff - (pInBk > 0 ? (Math.min(lossSupBk + car.lossBk, lossSupBkT + car.lossBkT) + (sl ? sl.dragW + sl.hysW : 0)) / pInBk : 0);
    const rootR1 = m1 * (R1 / 2 + 1.25 + sh.x.r1), rootR2 = m2 * (R2 / 2 + 1.25 + sh.x.r2);
    const rOutM = (Math.max(rootR1, rootR2) + t) * mm;
    const lenM = (2 * b + gapOf(p) + endsOf(p) + 2 * t) * mm, areaM2 = 2 * Math.PI * rOutM * lenM + 2 * Math.PI * rOutM * rOutM;
    let housingRise = 0;
    if (mu > 0 && win > 0 && !(etaT > 0)) {
      flags.push("Locks when driven: friction beats the input. " + (ndl ? "Oil it" : "Add a carrier, needle bearings, oil it") + " or lower the ratio.");
      /* a check, so sizing never stops on a locked size: friction share of the mesh output */
      checks.push({name: "Locks: friction beats the input", kind: "lock", stress: ltFw / pInFw, allow: fw.eff, sf: fw.eff / (ltFw / pInFw), exp: 1});
    }
    if (mu > 0 && win > 0 && etaT > 0) {
      const amb = p.ambient === undefined ? 25 : p.ambient, lim = p.heatLimit === undefined ? Infinity : p.heatLimit;
      const totalLoss = MESHED.reduce((acc, m) => acc + loss[m], 0) + car.lossFw + windW + churnW + (sl ? sl.hysW : 0), h = p.housingH || 0;
      if (h > 0 && totalLoss > 0) {
        housingRise = totalLoss / (h * areaM2);
        checks.push({name: "Housing heat", kind: "heat", stress: housingRise, allow: lim - amb, sf: (lim - amb) / housingRise, temp: amb + housingRise, limit: lim, ambient: amb});
      }
      const gearsHot = [
        ["Sun 1", [["s1", 1]], [[S1, m1, "s1"]]], ["Ring 1", [["r1", 1]], [[R1, m1, "r1"]]],
        /* P1 and P2 are one body: all four of its meshes heat it, and both its gears cool it */
        ["Planet (P1 + P2)", [["s1", N], ["r1", N], ["s2", N], ["r2", N]], [[P1, m1, "r1"], [P2, m2, "r2"]]],
        ["Ring 2", [["r2", 1]], [[R2, m2, "r2"]]]];
      if (p.sun2) gearsHot.push(["Sun 2", [["s2", 1]], [[S2, m2, "s2"]]]);
      let planetMesh = 0, planetCool = 0;
      for (const [nm, parts, cools] of gearsHot) {
        let P = 0; for (const [m, div] of parts) if (v[m] > 0) P += loss[m] / div;
        let cool = 0; for (const [z, mod, vm] of cools) if (v[vm] > 0) cool += 1 / GL.rootTempRise(1, b, z, v[vm], mod);
        if (nm.indexOf("Planet") === 0) { if (sl) P += sl.hysW / N; planetMesh = P; planetCool = cool; P += car.lossFw / N; }
        const rise = cool > 0 ? P / cool : 0;
        if (!(rise > 0)) continue;
        const tot = rise + housingRise;
        heat.push({gear: nm, rise: tot, temp: amb + tot});
        const allow = lim - amb;
        checks.push({name: nm + " tooth root heat", kind: "heat", stress: tot, allow, sf: allow / tot, temp: amb + tot, limit: lim, ambient: amb});
        /* the sleeve sits on the planet's teeth: their temperature against its softening */
        if (sl && nm.indexOf("Planet") === 0)
          checks.push({name: "Planet sleeve heat (" + sl.mat.name + ")", kind: "heat", stress: tot, allow: sl.mat.heat - amb, sf: (sl.mat.heat - amb) / tot, temp: amb + tot, limit: sl.mat.heat, ambient: amb});
      }
      /* pin hot spot: the pin's rubbing heat starts where the pin touches the bore (a
       * line along the bore, Hertz contact width). Two ways out:
       * (a) along the metal pin (uniform heating over the planet length H, then a further
       *     a - H/2 to each plate's mid plane), through the plate around the hole (radial
       *     conduction out to the plate rim, plate material p.plateMat, else the gear
       *     plastic) and off the plate faces into the housing air at h (the housing
       *     value, 10 W/m^2K if 0);
       * (b) into the planet: from the contact line through the lining (if any) and the
       *     plastic out to the planet root (boreSpread), then off the teeth as VDI 2736
       *     has it, where the planet's own mesh heat also goes.
       * Two nodes (contact, tooth root) above the housing air temperature, solved
       * together with the heat spread evenly along the bore. With no lining the heat
       * stays where it is made, so the hottest point gets the peak load's share,
       * peak / mean of the bearing pressure, through path (b); a metal lining is taken to
       * even it out along its length. */
      if (ctype === "pin" && car.lossFw > 0 && planetCool > 0) {
        const Pb = car.lossFw / N, kp = (p.pinMat && p.pinMat.k) || CARRIER.pinK, kg = gear.k || CARRIER.plasticK;
        const kPlate = (p.plateMat && p.plateMat.k) || p.plateK || kg, hIn = h > 0 ? h : 10;
        const rp = car.d / 2 * mm, A = Math.PI * rp * rp, H = (2 * b + gap) * mm, e = car.aPin * mm - H / 2;
        const Rpin = (H / 8 + e / 2) / (kp * A);
        const cp = carrierPlate(S1, P1, S2, P2, m1, sh, car.d);
        const Rcond = Math.log((cp.hole + cp.rim) / cp.hole) / (2 * Math.PI * kPlate * cp.t * mm);
        const Aconv = 2 * Math.PI * (cp.rOut * cp.rOut - cp.rIn * cp.rIn) * mm * mm / N, Rconv = 1 / (hIn * Aconv);
        const Ra = Rpin + (Rcond + Rconv) / 2;
        const lin = car.needle ? {mat: NEEDLE_CUP, t: car.rbo - car.rb} : liningOf(p), pm = p.pinMat || {}, Ep = pm.E || CARRIER.pinE, np = pm.nu || CARRIER.pinNu;
        const Eb = lin ? (lin.mat.E || CARRIER.pinE) : gear.E, nb = lin ? (lin.mat.nu || CARRIER.pinNu) : (gear.nu || 0.38);
        const wPeak = car.peak, aC = contactHalf(wPeak, rp, car.rb * mm, Ep, np, Eb, nb), phi0 = aC / (car.rb * mm);
        const rRoot = Math.min(m1 * (P1 / 2 - 1.25 + sh.x.p1), m2 * (P2 / 2 - 1.25 + sh.x.p2)) * mm;
        const sp = boreSpread(car.rb * mm, car.rbo * mm, rRoot, lin ? lin.mat.k : kg, kg, phi0);
        const Rg = sp.peak / H, Rc = 1 / planetCool;
        const a11 = 1 / Ra + 1 / Rg, a12 = -1 / Rg, a22 = 1 / Rg + 1 / Rc, det = a11 * a22 - a12 * a12;
        const x0 = (Pb * a22 - a12 * planetMesh) / det, y = (a11 * planetMesh - a12 * Pb) / det;
        const f = lin ? 1 : Math.max(1, car.peak * H / car.integ);
        const x = x0 + (f - 1) * (Pb / H) * sp.peak * (1 - (x0 / Ra) / Pb);
        const tot = housingRise + x, allow = lim - amb;
        car.hot = {temp: amb + tot, rise: x, even: x0, root: amb + housingRise + y, pinShare: (x0 / Ra) / Pb, Pb, Ra, Rg, Rc, Rpin, Rcond, Rconv, kp, kg, kPlate,
                   contactDeg: 2 * phi0 * 180 / Math.PI, spread: sp.peak / sp.even, peakFactor: f, lining: lin ? lin.mat.name : null};
        checks.push({name: "Planet bore on pin heat", kind: "heat", stress: tot, allow, sf: allow / tot, temp: amb + tot, limit: lim, ambient: amb, pinShare: car.hot.pinShare, contactDeg: car.hot.contactDeg, lining: car.hot.lining});
        if (car.needle) checks[checks.length - 1].name = "Planet bore on needle bearing heat";
      }
    }
    /* ring walls: rim bending from the planet loads plus twist from the ring torque */
    const walls = [
      {name: "Ring 1 wall", ring: "r1", z: R1, mod: m1, mat: gear, root: rootR1},
      {name: "Ring 2 wall", ring: "r2", z: R2, mod: m2, mat: gear, root: rootR2}
    ].filter(w => Ft[w.ring] > 0 || T[w.ring] !== 0).map(w => {
      const q = {n: N, rRoot: w.root * mm, Wr: Ft[w.ring] * Math.tan(aw) + 2 * Fsup[w.ring] * Math.tan(aw), Wt: Ft[w.ring], b: bm, T: T[w.ring]};
      const r = HS.ringWall(Object.assign({t: t * mm}, q));
      const allow = w.mat.bendAllow;
      checks.push({name: w.name, kind: "wall", stress: r.vm, allow, sf: allow / r.vm, exp: 0, rim: r.rim.sigma, tau: r.tau});
      return Object.assign({}, w, {q, allow, res: r});
    });
    /* per planet: stage 1 and stage 2 push sideways at the middles of their faces, a
     * distance b + gap apart, and the carrier takes the rest at the middle of the
     * axle. Their moment about that middle tilts the planet on its supports. */
    const F1 = (Fp.s1 + Fp.r1), F2 = (Fp.s2 + Fp.r2), L = Lp;
    const tilt = {F1, F2, Fc, couple: Math.abs(F2 - F1) * L / 2, held: carrierHolds};
    /* with no carrier, the stages' sideways tooth forces twist the joined planet and
     * spur teeth cannot push back sideways: shifting load along the faces moves each
     * stage's force at most b/2, less than the L/2 needed */
    if (!carrierHolds && tilt.couple > 1e-9 && Math.abs(F1 - F2) > 1e-9)
      flags.push("Each planet is twisted " + tilt.couple.toFixed(2) + " Nm by its two stages, and spur teeth alone cannot hold it straight. Add a carrier or support rings at both stages.");
    const rOut = Math.max(rootR1, rootR2) + t;
    for (const pr of sh.problems) flags.push(pr.text + ".");
    const shock = shockOf({sl, checks, Ft, Kv, aw, N, gear, b, Tout: Math.abs(T[d.out]), sun2: p.sun2});
    let worst = null; for (const c of checks) if (!worst || c.sf < worst.sf) worst = c;
    const lockC = checks.find(c => c.kind === "lock"); if (lockC) worst = lockC;  /* nothing else matters if it cannot turn */
    const res = {R1, R2, m1, m2, b, t, ratio, T, Ft, Fp, rev1, rev2, checks, walls, tilt, flags, worst, sag, sagK: Kb,
            housingTorque: T[d.fix], ringLoad: {Ft: Ft.r1, Fr: Ft.r1 * Math.tan(aw)}, outerDiameter: 2 * rOut, shift: sh, made,
            eta, eff: {forward: effFw, back: effBk, locks: !(effBk > 0), lockFw: mu > 0 && win > 0 && !(etaT > 0), torquePart: etaT, dragW: dragFw, windW, wind, churnW, churn: churnP, oil: {level: lvl, cSt: nu * 1e6, V0: oilV0}, meshForward: fw.eff, meshBack: bk.eff},
            support: {carrier: carrierHolds, R: Rp, holder, Fsup, lossW: lossSupFw, spinRpm: wc * 30 / Math.PI}, carrier: car, sunHold, v, Kv, loss, heat,
            inertia: {out: Jout, in: Jin, parts: Jp}, lossW: MESHED.reduce((acc, m) => acc + loss[m], 0) + car.lossFw + windW + churnW + (sl ? sl.hysW : 0) - (etaT > 0 ? 0 : dragFw),
            sleeve: sl, shock, powerIn: etaT > 0 ? pInFw + lossTot : pInFw, housingRise, housingArea: areaM2,
            /* the torques at the shafts: the input pays every loss, the output is the teeth's */
            torqueIn: Math.abs(T[d.inp]) * (etaT > 0 && pInFw > 0 ? (pInFw + lossTot) / pInFw : 1), torqueOut: Math.abs(T[d.out])};
    speedLimits(res, p);
    return res;
  }

  /* speed-up and braking at the input shaft. m: {powerW: motor power at full speed (its
   * torque P / w is held from 0 to full speed), rotorJ: motor rotor (kg m^2), loadJ: load
   * at the output (kg m^2)}. No load torque. Speeding up, what sits behind the teeth
   * costs J / eta (torque part of the driven efficiency); braking, it pushes back through
   * the teeth at the back-driven efficiency (0 if it self-locks). Spin and air drag
   * (eff.dragW at full speed) taken as w^3: it slows the speed-up and helps the brake.
   * J dw/dt = T -/+ c w^2 gives closed forms (atanh up, atan down). */
  function motion(r, p, m) {
    const wm = (p.rpm || 0) * Math.PI / 30;
    if (!(wm > 0) || !r || !r.inertia) return null;
    const P = m.powerW > 0 ? m.powerW : r.powerIn, T = P / wm, c = (r.eff.dragW || 0) / (wm * wm * wm);
    const Jr = m.rotorJ > 0 ? m.rotorJ : 0, Jl = (m.loadJ > 0 ? m.loadJ : 0) * r.ratio * r.ratio, Jg = r.inertia.in;
    const etaU = r.eff.torquePart, etaB = Math.max(0, r.eff.back);
    const parts = Object.assign({rotor: Jr, load: Jl}, r.inertia.parts);
    let top = "rotor"; for (const k in parts) if (parts[k] > parts[top]) top = k;
    const out = {powerW: P, torque: T, J: Jr + Jg + Jl, parts, top, up: Infinity, down: 0};
    out.stuck = !(etaU > 0.01);  /* friction takes 99% of the torque or more */
    if (!out.stuck) {
      const Ju = Jr + (Jg + Jl) / etaU, x = wm * Math.sqrt(c / T);
      out.up = c > 0 ? (x < 1 ? Ju / Math.sqrt(T * c) * Math.atanh(x) : Infinity) : Ju * wm / T;
    }
    const Jd = Jr + (Jg + Jl) * etaB;
    out.down = c > 0 ? Jd / Math.sqrt(T * c) * Math.atan(wm * Math.sqrt(c / T)) : Jd * wm / T;
    out.selfLocks = !(r.eff.back > 0);
    return out;
  }
  /* speed-up limits as a check, so sizing and Max efficiency keep to them. p.speedUp =
   * {min, max} seconds (either may be empty) with p.motor = {powerW, rotorJ, loadJ} as in
   * motion(). Max: fast response; min: momentum (a heavier, slower set). SF here is the
   * target times the share of the limit left, so it passes exactly inside the limits. */
  function speedLimits(r, p) {
    if (p.minModule > 0 && Math.min(r.m1, r.m2) < p.minModule - 1e-9)
      r.flags.push("Module " + Math.min(r.m1, r.m2).toFixed(2) + " mm is under the smallest printable, " + p.minModule + " mm.");
    const L = p.speedUp || {}, lo = L.min > 0 ? L.min : 0, hi = L.max > 0 ? L.max : Infinity;
    if (!(lo > 0) && hi === Infinity) return;
    const mo = motion(r, p, p.motor || {});
    if (!mo) return;
    const t = mo.stuck ? Infinity : mo.up, tg = p.target > 0 ? p.target : 1;
    const sf = t === Infinity ? 0 : tg * Math.min(hi / t, lo > 0 ? t / lo : Infinity);
    r.checks.push({name: "Speed-up time", kind: "time", stress: t, allow: hi, min: lo, sf, slow: t > hi, fast: t < lo});
    r.motion = mo;
    if (!r.worst || sf < r.worst.sf) { const lockC = r.checks.find(c => c.kind === "lock"); r.worst = lockC || r.checks[r.checks.length - 1]; }
  }
  /* smallest module 1 that keeps both stages at or above p.minModule (mm) */
  function moduleFloor(p) {
    if (!(p.minModule > 0)) return 0;
    return p.minModule * Math.max(1, (p.S2 + p.P2) / (p.S1 + p.P1));
  }
  /* sleeve side auto: size (or optimize) with the shell on P1 and on P2, and keep the
   * one that passes and stays tight at the working torque (or has fewer faults, then
   * the higher worst SF); then the smaller outer diameter (within 1%), then the lower loss.
   * For the Max efficiency search (byEff): the higher efficiency first, then the OD.
   * Ties go to the slow side. Its params name the side it kept, so later work on them
   * stays on that side; the result still says auto, with what was tried. */
  function verdict(s, target) {
    const r = s.result;
    let worst = Infinity; for (const c of r.checks) worst = Math.min(worst, c.sf);
    /* faults: a check under the target, a size it could not reach, a lock, a sleeve fault,
     * and sleeved meshes that open (play back) under the working torque */
    const Tw = Math.abs(r.T[s.params.drive.out] || 0), loose = r.shock && r.shock.Tzero !== null && r.shock.Tzero < Tw * (1 - 1e-9);
    const faults = (loose ? 1 : 0) + (worst < target * (1 - 1e-9) ? 1 : 0) + (r.gearUnreachable ? 1 : 0) + (r.wallUnreachable ? 1 : 0) + (r.eff.lockFw ? 1 : 0) + (r.sleeve ? r.sleeve.problems.length : 0);
    return {side: s.params.sleeve.side, pass: !faults, faults, worst, od: r.outerDiameter, eff: r.eff.forward};
  }
  function bothSides(p, run, target, byEff) {
    const s = p.sleeve;
    if (!s || s.side === "P1" || s.side === "P2" || s.side === "both") return run(p);
    const sides = ["P1", "P2"], outs = sides.map(side => run(Object.assign({}, p, {sleeve: Object.assign({}, s, {side})})));
    if (!outs[0] || !outs[1]) return outs[0] || outs[1];
    const vs = outs.map(o => verdict(o, target)), slow = outs[0].result.sleeve.slow;
    const order = slow === "P1" ? [0, 1] : [1, 0];
    const better = (a, b) => {
      if (byEff && outs[a].found !== outs[b].found) return !!outs[a].found;
      const A = vs[a], B = vs[b];
      if (A.pass !== B.pass) return A.pass;
      if (A.faults !== B.faults) return A.faults < B.faults;
      if (!A.pass && Math.abs(A.worst - B.worst) > 0.01 * Math.min(A.worst, B.worst)) return A.worst > B.worst;
      const odNear = Math.abs(A.od - B.od) <= 0.01 * Math.min(A.od, B.od), effNear = Math.abs(A.eff - B.eff) <= 1e-4;
      if (byEff) return !effNear ? A.eff > B.eff : !odNear && A.od < B.od;
      return !odNear ? A.od < B.od : !effNear && A.eff > B.eff;
    };
    const k = better(order[1], order[0]) ? order[1] : order[0], out = outs[k];
    out.result.sleeve = Object.assign({}, out.result.sleeve, {side: "auto", tried: vs});
    return out;
  }
  /* sizes what is unlocked. lock: {m1, b, t} booleans. Every gear check (bending,
   * surface, heat) gets safer as the module or face width grows, so the smallest value
   * that meets the target is found by bisection (on a log scale). */
  function size(p, lock, target) { return bothSides(p, x => sizeOne(x, lock, target), target, false); }
  function sizeOne(p, lock, target) {
    let q = Object.assign({}, p, {target});
    /* the passes below revisit the same sizes (each pass rescans the module or face at
     * the new wall), so each size is worked out once; only m1, b and t change here */
    const seen = new Map(), analyse = x => {
      const k = x.m1 + "," + x.b + "," + x.t + "," + x.housingMinWall;
      let y = seen.get(k);
      if (!y) { y = analyseOnce(x); seen.set(k, y); }
      return Object.assign({}, y);
    };
    let r = analyse(q);
    /* a locked size ranks under every size that turns (its heat is not even known), and
     * among locked sizes the one nearest to turning ranks highest */
    const gearSf = x => { let m = Infinity; for (const c of x.checks) if (c.kind === "lock") return c.sf - 10; else if (c.kind !== "wall") m = Math.min(m, c.sf); return m; };
    const key = !lock.m1 ? "m1" : !lock.b ? "b" : null;
    /* gear size and wall depend on each other (the wall sets the housing skin that sheds
     * heat), so size both a few times until they settle */
    /* what the last pass found: a later pass, at a slightly different wall, looks there first */
    let last = null;
    for (let pass = 0; pass < 4; pass++) {
      const before = [q.m1, q.b, q.t];
      if (key && isFinite(gearSf(r))) {
        /* safety need not grow with size (spin force grows faster than the teeth), so
         * scan a log grid for the first size that meets the target, then bisect */
        const lo0 = Math.log(key === "m1" ? Math.max(0.02, moduleFloor(q)) : 0.05), hi0 = Math.log(key === "m1" ? 500 : 5000), n = 60, step = (hi0 - lo0) / n;
        let anyLock = false;
        const at = x => { q[key] = Math.exp(x); const y = analyse(q); if (y.eff.lockFw) anyLock = true; return gearSf(y); };
        /* lo fails, hi passes; cell: the grid step the first pass found them in */
        let lo = null, hi = null, cell = null, best = lo0, bestSf = -Infinity;
        const look = x => { const sf = at(x); if (sf > bestSf) { bestSf = sf; best = x; } return sf; };
        const scan = (a, z, k) => {
          for (let i = 0; i <= k; i++) {
            const x = a + (z - a) * i / k;
            if (look(x) >= target) { hi = x; lo = i > 0 ? a + (z - a) * (i - 1) / k : x; return; }
          }
        };
        /* teeth pass from some size up while spin heat on the pins fails from a slightly
         * bigger one, so the passing window can be narrower than one grid step (0.90 to
         * 0.98 mm of module), or missing: climb to the best size between a and z (bending
         * rises, heat falls, so one hill; golden section, to 1e-4 of the size), stopping
         * at the first size that passes. a is a size that failed. */
        const climb = (a, z) => {
          const g = (Math.sqrt(5) - 1) / 2;
          let u = a, w = z, x1 = w - g * (w - u), x2 = u + g * (w - u), f1 = look(x1), f2 = look(x2);
          while (f1 < target && f2 < target && w - u > 1e-4) {
            if (f1 >= f2) { w = x2; x2 = x1; f2 = f1; x1 = w - g * (w - u); f1 = look(x1); }
            else { u = x1; x1 = x2; f1 = f2; x2 = u + g * (w - u); f2 = look(x2); }
          }
          if (f1 >= target || f2 >= target) { hi = f1 >= target ? x1 : x2; lo = a; }
        };
        /* the wall moved a little: so did the size that passes, or the best one */
        let warm = false;
        if (last && last.x !== null) {
          /* a narrow bracket around the last size that passed, then its grid step */
          for (const [a, z] of [[last.x - 1e-7, last.x + 1e-7], last.cell]) if (at(z) >= target && (a <= lo0 || at(a) < target)) { lo = Math.max(lo0, a); hi = z; cell = last.cell; break; }
          warm = hi !== null;
        } else if (last) {
          /* nothing passed last time: climb again around the best size then; trust it
           * unless the best got clearly worse */
          const a = Math.max(lo0, last.best - step);
          if (a <= lo0 || at(a) < target) climb(a, Math.min(hi0, last.best + step));
          warm = hi !== null || bestSf > last.bestSf - 0.05;
        }
        if (!warm) {
          lo = hi = null; best = lo0; bestSf = -Infinity;
          scan(lo0, hi0, n);
          if (hi === null) climb(Math.max(lo0, best - step), Math.min(hi0, best + step));
        }
        if (hi !== null && !cell) cell = [lo, hi];
        if (hi === null) {
          last = {x: null, best, bestSf};
          q[key] = Math.exp(best); r = analyse(q); r.gearUnreachable = true; r.locksSmall = anyLock && !r.eff.lockFw;
        } else {
          /* to 1e-10 of the size (log scale) */
          for (let i = 0; i < 60 && hi - lo > 1e-10; i++) { const mid = (lo + hi) / 2; if (at(mid) >= target) hi = mid; else lo = mid; }
          last = {x: hi, cell};
          q[key] = Math.exp(hi); r = analyse(q);
        }
      }
      if (!lock.t) {
        const smallest = smallestWallOf(q);
        let need = Math.max(smallest, q.housingMinWall || 0), ok = true;  /* housingMinWall: what the housing needs */
        for (const w of r.walls) {
          const t = HS.sizeWall(w.q, w.allow, target, smallest * 1e-3, 1);
          if (t === null) ok = false; else need = Math.max(need, t * 1e3);
        }
        q.t = ok ? need : 1000;
        const gu = r.gearUnreachable, ls = r.locksSmall;
        r = analyse(q);
        r.wallUnreachable = !ok;
        if (gu) { r.gearUnreachable = true; r.locksSmall = ls; }
      }
      /* settled: no size moved by more than 1e-9 of itself */
      const moved = [q.m1, q.b, q.t].some((v, i) => !(Math.abs(v - before[i]) <= 1e-9 * Math.abs(before[i])));
      if (!moved || !key || lock.t) break;
    }
    return {params: q, result: r};
  }

  /* most efficient size: varies the unlocked module 1 and face width (lock: {m1, b, t})
   * for the highest driven efficiency with every gear, pin and heat check at the target.
   * Efficiency against size is mostly one hill, but pin and needle sizes come in steps and
   * the best point usually sits on a check's limit, so a log grid finds the hill and a
   * pattern search climbs it. Sizes within 0.1% of the best efficiency are then shrunk
   * to the least material (module^2 x face). Returns null when nothing is free. */
  function optimize(p, lock, target) { return bothSides(p, x => optimizeOne(x, lock, target), target, true); }
  function optimizeOne(p, lock, target) {
    const vm = !lock.m1, vb = !lock.b;
    if (!vm && !vb) return null;
    const base = size(p, lock, target), q0 = base.params;
    /* an unlocked wall is sized again at the end (size below), so it need not pass here;
     * a locked one stays as it is and must */
    /* p.maxOuterDiameter (mm, optional): sizes over it do not count, as for a max diameter */
    const odMax = p.maxOuterDiameter > 0 ? p.maxOuterDiameter : Infinity;
    const ok = r => !r.eff.lockFw && r.outerDiameter <= odMax + 1e-9 && r.checks.every(c => (c.kind === "wall" && !lock.t) || c.sf >= target);
    const m0 = Math.log(q0.m1), b0 = Math.log(q0.b);
    /* module within 5x of the sized one, face 2 to 80 mm */
    const floorModule = moduleFloor(q0), mf = floorModule > 0 ? Math.log(floorModule) : -Infinity;  /* smallest printable */
    const mr = vm ? [Math.max(mf, m0 - Math.log(5)), Math.max(mf, m0) + Math.log(5)] : [m0, m0], br = vb ? [Math.log(2), Math.log(80)] : [b0, b0];
    const clamp = (x, r) => Math.min(r[1], Math.max(r[0], x));
    const M1 = lm => vm ? Math.exp(lm) : q0.m1, B = lb => vb ? Math.exp(lb) : q0.b;  /* a locked one stays exact */
    const cache = new Map();
    const run = (lm, lb) => {
      lm = clamp(lm, mr); lb = clamp(lb, br);
      const k = lm.toFixed(5) + "," + lb.toFixed(5);
      if (!cache.has(k)) {
        const r = analyse(Object.assign({}, q0, {m1: M1(lm), b: B(lb)}));
        cache.set(k, {lm, lb, eff: r.eff.forward, ok: ok(r), vol: 2 * lm + lb, od: r.outerDiameter});
      }
      return cache.get(k);
    };
    const nm = vm ? 16 : 0, nb = vb ? 10 : 0;
    const pts = [run(m0, b0)];
    for (let i = 0; i <= nm; i++) for (let j = 0; j <= nb; j++)
      pts.push(run(mr[0] + (mr[1] - mr[0]) * (nm ? i / nm : 0), br[0] + (br[1] - br[0]) * (nb ? j / nb : 0)));
    /* pattern search from a start: f to maximise, g extra feasibility */
    const climb = (start, f, g) => {
      let x = start, st = vm ? (mr[1] - mr[0]) / nm : (br[1] - br[0]) / nb;
      while (st > 2e-4) {
        let moved = false;
        for (const [dm, db] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          if ((dm && !vm) || (db && !vb)) continue;
          const y = run(x.lm + dm * st, x.lb + db * st);
          if (y.ok && g(y) && f(y) > f(x) + 1e-12) { x = y; moved = true; break; }
        }
        if (!moved) st /= 2;
      }
      return x;
    };
    let best = null;
    for (const s of pts.filter(x => x.ok).sort((u, w) => w.eff - u.eff).slice(0, 3)) {
      const x = climb(s, y => y.eff, () => true); if (!best || x.eff > best.eff) best = x;
    }
    /* what each outer diameter can reach: the best efficiency at or below it. Sizes
     * within 0.05 mm of OD count as one: face width alone does not move the OD, and a
     * column of face widths at one OD is no trade to pick from */
    const frontier = () => {
      const f = [...cache.values()].filter(x => x.ok).sort((u, w) => u.od - w.od), out = [];
      for (const x of f) {
        const y = {od: x.od, eff: x.eff, m1: M1(x.lm), b: B(x.lb)}, last = out[out.length - 1];
        if (last && x.od - last.od < 0.05) { if (x.eff > last.eff) out[out.length - 1] = y; }
        else if (!last || x.eff > last.eff + 0.0005) out.push(y);
      }
      return out;
    };
    const start = {eff: base.result.eff.forward, od: base.result.outerDiameter, ok: pts[0].ok};
    if (!best) return {params: q0, result: base.result, before: start, found: false, frontier: []};
    const floor = Math.max(best.eff - 0.001, pts[0].ok ? pts[0].eff : 0);  /* never below where it started */
    let lean = best;
    for (const s of [best].concat(pts.filter(x => x.ok && x.eff >= floor))) {
      const x = climb(s, y => -y.vol, y => y.eff >= floor);
      if (x.vol < lean.vol) lean = x;
    }
    const out = size(Object.assign({}, q0, {m1: M1(lean.lm), b: B(lean.lb)}), {m1: true, b: true, t: lock.t}, target);
    out.before = start; out.found = true; out.frontier = frontier();
    return out;
  }

  const api = {boreSpread, madeMeshes, toolLimits, pickTool, toolKind, smallestModule, teethRange, fitModule1, moduleForTool, toolModuleOf, leastShifts, NOZZLES_MM, END_MILLS_MM, TOOL_MARGIN, TEETH_HI_MAX, plateThicknessOf, MODULE_REF_MM, sagOf, sagFactor, SLA_SPOTS_MM, EDM_WIRES_MM, EDM_CORNER, SLA_WALL_MM, fineTools, fineToolName, searchToolOf, optimize, motion, windage, churn, moduleFloor, contactHalf, liningOf, kOf, ratioOf, torques, flow, meshEtas, meshLosses, analyse, size, MEMBERS, REVERSED_BEND, DEFAULT_SMALLEST_WALL_MM, AXLE_OF_PLANET_ROOT, smallestWallOf, GAP_MM, HOUSED_GAP_MM, CARRIER, gapOf, isSun1InRing1HeldRing2OutPinCarrier, endsOf, carrierType, carrierPlate, bearingLoads, rimFactor, PIN_SIZES, plateRimOf, NEEDLES, NEEDLE_MU, LIFE_H,
    shiftSet, bestShifts, MIN_CONTACT, MIN_TIP, MAX_SHIFT};
  root.gbox = root.gbox || {};
  root.gbox.splitRing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
