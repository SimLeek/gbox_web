/* Mesh losses, speed factor and tooth heating for spur gears. Shared by gearbox pages.
 *
 * Mesh efficiency: eta = 1 - mu * H_V, with Ohlendorf's tooth loss factor
 *   H_V = pi (u + 1) / (z1 u) * (1 - eps_a + eps_1^2 + eps_2^2)        (spur, beta_b = 0)
 * u = z2 / z1, negative for an internal gear, z1 the external pinion. eps_1, eps_2 are the
 * addendum contact ratios of standard full-depth teeth (addendum 1 m, 20 deg). Mesh loss
 * power is P_loss = mu * H_V * P (FVA Workbench "Power loss", Ohlendorf / Wimmer).
 *
 * Speed factor: Barth, cast profile, Kv = (3.05 + v) / 3.05, v in m/s (Shigley eq. 14-4a).
 * 3D printed teeth are closer to a cast profile than a cut one, so the cast curve is used.
 *
 * Tooth root temperature, VDI 2736 part 2 (Hachmann / Strickle), open gears:
 *   T_root = T_0 + P mu H_V * k / (b z (v m)^0.75) * ED^0.64
 * k = 2100 K (m/s)^0.75 mm^1.75 / W (the guideline's value for POM/PA), b and m in mm,
 * v in m/s, ED = 1 (runs without stops). The housing term R_lambda,G / A_G is left out
 * (open gears), so a closed housing runs hotter than this. */
(function (root) {
  "use strict";
  const ALPHA = 20 * Math.PI / 180;
  const K_ROOT = 2100, ED = 1;

  /* addendum contact ratios {e1, e2, ea} of pinion z1 (external) with gear z2 */
  function contactRatios(z1, z2, internal) {
    const ta = Math.tan(ALPHA), c = Math.cos(ALPHA);
    const pathOut = z => {               /* external gear: pitch point to its tip */
      const r = z / 2, rb = r * c, ra = r + 1;
      return Math.sqrt(ra * ra - rb * rb) - r * Math.sin(ALPHA);
    };
    const pathIn = z => {                /* internal gear: pitch point to its (inner) tip */
      const r = z / 2, rb = r * c, ra = r - 1;
      return ra > rb ? r * Math.sin(ALPHA) - Math.sqrt(ra * ra - rb * rb) : r * Math.sin(ALPHA);
    };
    const pb = Math.PI * c;              /* base pitch, module 1 */
    let s1 = pathOut(z1), s2 = internal ? pathIn(z2) : pathOut(z2);
    /* a path past the other gear's tangent point would be interference: cap it there */
    s2 = Math.min(s2, z1 / 2 * Math.sin(ALPHA));
    if (!internal) s1 = Math.min(s1, z2 / 2 * Math.sin(ALPHA));
    const e1 = s1 / pb, e2 = s2 / pb;
    return {e1, e2, ea: e1 + e2, tan: ta};
  }
  /* Ohlendorf tooth loss factor; z1 = external pinion, z2 = mate (internal: ring teeth) */
  function lossFactor(z1, z2, internal) {
    const {e1, e2, ea} = contactRatios(z1, z2, internal);
    const u = (internal ? -z2 : z2) / z1;
    return Math.PI * (u + 1) / (z1 * u) * (1 - ea + e1 * e1 + e2 * e2);
  }
  function meshEfficiency(mu, z1, z2, internal) { return 1 - mu * lossFactor(z1, z2, internal); }
  /* Barth speed factor, cast profile */
  function speedFactor(v) { return (3.05 + Math.abs(v)) / 3.05; }
  /* VDI 2736 root temperature rise (K) for loss power Ploss (W) on a gear of z teeth */
  function rootTempRise(Ploss, bmm, z, vms, mmm) {
    if (!(Ploss > 0) || !(vms > 0)) return 0;
    return Ploss * K_ROOT / (bmm * z * Math.pow(vms * mmm, 0.75)) * Math.pow(ED, 0.64);
  }
  const api = {ALPHA, K_ROOT, contactRatios, lossFactor, meshEfficiency, speedFactor, rootTempRise};
  root.gbox = root.gbox || {};
  root.gbox.gearLosses = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
