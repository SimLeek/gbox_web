/* Mesh losses, speed factor and tooth heating for spur gears. Shared by gearbox pages.
 *
 * Mesh efficiency: eta = 1 - mu * H_V, with Ohlendorf's tooth loss factor
 *   H_V = pi (u + 1) / (z1 u) * (1 - eps_a + eps_1^2 + eps_2^2)        (spur, beta_b = 0)
 * u = z2 / z1, negative for an internal gear, z1 the external pinion. eps_1, eps_2 are the
 * addendum contact ratios (pinion tip side and mate tip side of the pitch point). Mesh loss
 * power is P_loss = mu * H_V * P (FVA Workbench "Power loss", Ohlendorf / Wimmer). This is
 * the same as Matsuki et al. 2019 (Bilateral Drive Gear) eq. 77-78:
 *   eta = 1 - mu pi (1/z1 +- 1/z2) (eps1^2 + eps2^2 - eps1 - eps2 + 1).
 * Profile shift: pass g = {x1, x2, aw, ha1, ha2} (shifts, working pressure angle, addendum
 * coefficients); the contact path is then measured at the working pitch point.
 * Made shape (lib/made_shape.js): ha1, ha2 can be the addenda to where the involute ends
 * (printed tips are rounded), and form1, form2 (radii, modules) where each gear's involute
 * starts (a milled root is filled). A mate's tip that reaches past a form radius runs into
 * that root: reach1, reach2 = mate tip path / room to the form radius (over 1 = it hits),
 * and the path is cut at the form radius.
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
  function contactRatios(z1, z2, internal, g) {
    g = g || {};
    const x1 = g.x1 || 0, x2 = g.x2 || 0, aw = g.aw || ALPHA;
    const ha1 = g.ha1 === undefined ? 1 : g.ha1, ha2 = g.ha2 === undefined ? 1 : g.ha2;
    const ta = Math.tan(ALPHA), c = Math.cos(ALPHA), sw = Math.sin(aw), cw = Math.cos(aw);
    const pathOut = (z, x, ha) => {      /* external gear: working pitch point to its tip */
      const rb = z / 2 * c, ra = z / 2 + ha + x;
      return Math.sqrt(Math.max(0, ra * ra - rb * rb)) - rb / cw * sw;
    };
    const pathIn = (z, x, ha) => {       /* internal gear: working pitch point to its (inner) tip */
      const rb = z / 2 * c, ra = z / 2 - ha + x;
      return ra > rb ? rb / cw * sw - Math.sqrt(ra * ra - rb * rb) : rb / cw * sw;
    };
    const pb = Math.PI * c;              /* base pitch, module 1 */
    let s1 = pathOut(z1, x1, ha1), s2 = internal ? pathIn(z2, x2, ha2) : pathOut(z2, x2, ha2);
    /* room from the working pitch point to where each gear's involute starts: the base
     * circle's tangent point, or a filled root's form radius */
    /* a form radius within rounding of the base circle is the base circle */
    const rb1 = z1 / 2 * c, rb2 = z2 / 2 * c, f1 = g.form1 > rb1 * (1 + 1e-9) ? g.form1 : 0, f2 = g.form2 > rb2 * (1 + 1e-9) || (internal && g.form2 > 0) ? g.form2 : 0;
    const room2 = rb1 / cw * sw - (f1 > rb1 ? Math.sqrt(f1 * f1 - rb1 * rb1) : 0);  /* mate tip into gear 1 */
    const room1 = internal ? (f2 > 0 && isFinite(f2) ? Math.sqrt(f2 * f2 - rb2 * rb2) - rb2 / cw * sw : Infinity)
      : rb2 / cw * sw - (f2 > rb2 ? Math.sqrt(f2 * f2 - rb2 * rb2) : 0);           /* gear 1 tip into the mate */
    const reach2 = f1 > 0 && s2 > 0 ? s2 / Math.max(room2, 1e-12) : 0, reach1 = f2 > 0 && isFinite(room1) && s1 > 0 ? s1 / Math.max(room1, 1e-12) : 0;
    /* a path past the other gear's tangent point would be interference: cap it there */
    s2 = Math.min(s2, room2);
    s1 = Math.min(s1, room1);
    s1 = Math.max(0, s1); s2 = Math.max(0, s2);
    const e1 = s1 / pb, e2 = s2 / pb;
    return {e1, e2, ea: e1 + e2, tan: ta, reach1, reach2};
  }
  /* Ohlendorf tooth loss factor; z1 = external pinion, z2 = mate (internal: ring teeth) */
  function lossFactor(z1, z2, internal, g) {
    const {e1, e2, ea} = contactRatios(z1, z2, internal, g);
    const u = (internal ? -z2 : z2) / z1;
    return Math.PI * (u + 1) / (z1 * u) * (1 - ea + e1 * e1 + e2 * e2);
  }
  function meshEfficiency(mu, z1, z2, internal, g) { return 1 - mu * lossFactor(z1, z2, internal, g); }
  /* Barth speed factor, cast profile */
  function speedFactor(v) { return (3.05 + Math.abs(v)) / 3.05; }
  /* VDI 2736 root temperature rise (K) for loss power Ploss (W) on a gear of z teeth */
  function rootTempRise(Ploss, bmm, z, vms, mmm) {
    if (!(Ploss > 0) || !(vms > 0)) return 0;
    return Ploss * K_ROOT / (bmm * z * Math.pow(vms * mmm, 0.75)) * Math.pow(ED, 0.64);
  }
  /* air and oil drag, moved from split_ring_calc.js unchanged: any spinning part */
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
  const api = {ALPHA, K_ROOT, contactRatios, lossFactor, meshEfficiency, speedFactor, rootTempRise, AIR, windage, OIL, churn, Jcyl};
  root.gbox = root.gbox || {};
  root.gbox.gearLosses = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
