/* Pin carrier parts shared by every planetary-family gearbox (split ring, planetary): the
 * carrier constants, plate thickness, planet bore linings, pin sizes, needle bearings, the
 * hot spot under a pin, and the plain bearing loads along one planet's pin. Moved out of
 * split_ring_calc.js unchanged. A one-stage planet passes its face as two halves with no
 * gap between (v1 = v2 = half the load, b = half the face, gap = 0). No DOM. */
(function (root) {
  "use strict";
  /* the carrier: a free plate in the gap with a bearing hole on each joined planet's
   * axle. 3 mm thick, 0.5 mm clear of each gear face, holes 0.25 mm over the axle,
   * 2 mm of plate around each hole. With it the gap is 4 mm. */
  const CARRIER = {t: 3, clear: 0.5, holeClear: 0.25, rim: 2, boreClear: 0.2, pinYield: 140e6, pinK: 120, pinE: 100e9, pinNu: 0.31, pinName: "Brass C360", plasticK: 0.2, capRim: 3};
  /* carrier plate thickness (mm): CARRIER.t at module 1, in step with the module (a
   * 0.2 mm module gearbox does not need 3 mm plates, a 3 mm one needs more), at least
   * the default smallest wall. The plates' pin bearing pressure is checked. */
  const MODULE_REF_MM = 1;
  const plateThicknessOf = m1 => Math.max(0.8, CARRIER.t * (m1 > 0 ? m1 : MODULE_REF_MM) / MODULE_REF_MM);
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
  const AXLE_OF_PLANET_ROOT = 0.8;   /* largest planet bore radius as a share of the (smaller) planet root radius */
  const api = {AXLE_OF_PLANET_ROOT, CARRIER, MODULE_REF_MM, plateThicknessOf, liningOf, linT, boreSpread, clausen2, contactHalf, PIN_SIZES, plateRimOf, NEEDLES, NEEDLE_MU, NEEDLE_CUP, LIFE_H, rimFactor, bearingInteg, bearingLoads};
  root.gbox = root.gbox || {};
  root.gbox.carrierPins = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
