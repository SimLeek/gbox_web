/* Speeds, torques and power flow for any planetary-family gearbox (split ring, planetary),
 * moved out of split_ring_calc.js unchanged. No DOM.
 *
 * Every member m turns at w = wc + k[m] * q (wc: carrier speed, q: the planets' spin in the
 * carrier frame); k is the gearbox type's own (split_ring_calc.js kOf, planetary_calc.js
 * kOf), k.c = 0. A drive d = {inp, fix, out} names three members.
 * eta: mesh efficiency of each meshed member with its planet; its keys are the meshed
 * members unless meshed (a list) is given. */
(function (root) {
  "use strict";
  /* every member of k at 0 N*m */
  const zeros = k => { const T = {}; for (const m in k) T[m] = 0; return T; };
  function ratioOf(k, d) { return (k[d.out] - k[d.fix]) / (k[d.inp] - k[d.fix]); }
  /* member torques (N*m) from the input torque, or from the output torque if given */
  function torques(k, d, Tin, Tout) {
    const r = ratioOf(k, d), T = zeros(k);
    if (Tout !== undefined && Tout !== null) Tin = -Tout * r;
    T[d.inp] = Tin; T[d.out] = -Tin / r; T[d.fix] = -T[d.inp] - T[d.out];
    return T;
  }

  /* torques per unit input torque with mesh losses, and the efficiency, for drive d.
   * Tries each direction of power at the output and fixed meshes and keeps the
   * consistent one. eff <= 0 means the drive locks (cannot turn this way). */
  function flow(k, d, eta, meshed) {
    const MESHED = meshed || Object.keys(eta);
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
    const T = zeros(k);
    T[d.inp] = 1; T[d.out] = b.Tout; T[d.fix] = b.Tfix;
    return {T, eff: b.eff};
  }
  /* power lost in each mesh (W, all planets) from torques T at input speed win (rad/s) */
  function meshLosses(k, d, T, eta, win, meshed) {
    const MESHED = meshed || Object.keys(eta);
    const q = win / (k[d.inp] - k[d.fix]), L = {};
    for (const m of MESHED) {
      const xp = T[m] * k[m] * q;
      L[m] = xp > 0 ? (1 - eta[m]) * xp : xp < 0 ? -xp * (1 / eta[m] - 1) : 0;
    }
    return L;
  }
  const api = {zeros, ratioOf, torques, flow, meshLosses};
  root.gbox = root.gbox || {};
  root.gbox.epicyclic = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
