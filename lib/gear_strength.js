/* Tooth bending and contact stress for spur gears, 20 degree full depth, no
 * profile shift. Shared by every gearbox type.
 *
 * Bending (Lewis): sigma = Ft / (b * m * Y). freecad.actuators fits Y with
 * form_factor(); that fit tracks the "load near middle of tooth" column but reads
 * 4% to 27% high below 20 teeth (0.527 vs 0.415 at 12 teeth), so the table itself
 * is used here, interpolated linearly in 1/z. Source: roymech.org Useful_Tables/
 * Drive/Gears.html, Lewis form factor table, 20 deg FD columns. Load near the tip
 * is the conservative case for printed gears, whose pitch errors let one tooth
 * carry the load at its tip. Internal (ring) teeth use the rack value, which is
 * lower than a real internal tooth's, so it errs safe. Below the table (10 teeth
 * for tip load, 12 for middle) Y is extrapolated and flagged.
 *
 * Contact (Hertz, ISO 6336 form): sigmaH = ZE * ZH * sqrt(Ft/(b*d1) * (u +- 1)/u)
 * with ZH = sqrt(2/(sin a cos a)), ZE = sqrt(1/(pi*((1-nu1^2)/E1 + (1-nu2^2)/E2))),
 * d1 the smaller (pinion) pitch diameter, u = z2/z1 >= 1, "-" for an internal mesh.
 * For one material this equals the planetary_dialog.py formula times
 * 1/sqrt(cos a) (3% higher at 20 deg); its ring formula used (1 + R/S) where an
 * internal mesh needs (1 - P/R). */
(function (root) {
  "use strict";
  const ALPHA = 20 * Math.PI / 180;
  const RACK = 1e9;
  const LEWIS_TIP = [[10, 0.201], [11, 0.226], [12, 0.245], [13, 0.264], [14, 0.276], [15, 0.289], [16, 0.295], [17, 0.302], [18, 0.308], [19, 0.314], [20, 0.32], [21, 0.326], [22, 0.33], [23, 0.333], [24, 0.337], [25, 0.34], [26, 0.344], [27, 0.348], [28, 0.352], [29, 0.355], [30, 0.358], [31, 0.361], [32, 0.364], [33, 0.367], [34, 0.371], [35, 0.373], [36, 0.377], [37, 0.38], [38, 0.384], [39, 0.386], [40, 0.389], [43, 0.397], [45, 0.399], [50, 0.408], [55, 0.415], [60, 0.421], [65, 0.425], [70, 0.429], [75, 0.433], [80, 0.436], [90, 0.442], [100, 0.446], [150, 0.458], [200, 0.463], [300, 0.471], [RACK, 0.484]];
  const LEWIS_MID = [[12, 0.415], [13, 0.443], [14, 0.468], [15, 0.49], [16, 0.503], [17, 0.512], [18, 0.522], [19, 0.534], [20, 0.544], [21, 0.553], [22, 0.559], [23, 0.565], [24, 0.572], [25, 0.58], [26, 0.584], [27, 0.588], [28, 0.592], [29, 0.599], [30, 0.606], [31, 0.611], [32, 0.617], [33, 0.623], [34, 0.628], [35, 0.633], [36, 0.639], [37, 0.645], [38, 0.65], [39, 0.655], [40, 0.659], [43, 0.668], [45, 0.678], [50, 0.694], [55, 0.704], [60, 0.713], [65, 0.721], [70, 0.728], [75, 0.735], [80, 0.739], [90, 0.747], [100, 0.755], [150, 0.778], [200, 0.787], [300, 0.801], [RACK, 0.823]];

  /* Lewis Y for z teeth; internal gears use the rack row. Returns {Y, extrapolated} */
  function lewisY(z, internal, nearTip) {
    const t = nearTip === false ? LEWIS_MID : LEWIS_TIP;
    if (internal) return {Y: t[t.length - 1][1], extrapolated: false};
    const x = 1 / z;
    let i = t.findIndex(r => r[0] >= z);
    let extrapolated = false;
    if (i <= 0) { i = 1; extrapolated = z < t[0][0]; }
    const [z0, y0] = t[i - 1], [z1, y1] = t[i];
    const x0 = 1 / z0, x1 = z1 >= RACK ? 0 : 1 / z1;
    const Y = y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    return {Y: Math.max(Y, 0.05), extrapolated};
  }
  function bendingStress(Ft, b, m, Y) { return Ft / (b * m * Y); }
  function ZE(mat1, mat2) { return Math.sqrt(1 / (Math.PI * ((1 - mat1.nu * mat1.nu) / mat1.E + (1 - mat2.nu * mat2.nu) / mat2.E))); }
  function ZH(alpha) { const a = alpha === undefined ? ALPHA : alpha; return Math.sqrt(2 / (Math.sin(a) * Math.cos(a))); }
  /* contact stress for a mesh of z1 (pinion side) with z2; internal: z2 is the ring */
  function contactStress(Ft, b, m, z1, z2, internal, mat1, mat2) {
    let zp = z1, zw = z2;
    if (!internal && zw < zp) { zp = z2; zw = z1; }
    const u = zw / zp, d1 = m * zp;
    const k = internal ? (u - 1) / u : (u + 1) / u;
    return ZE(mat1, mat2) * ZH() * Math.sqrt(Ft / (b * d1) * k);
  }
  const REVERSED_BEND = 0.7;   /* teeth bent both ways each turn (idler-like planets) */
  /* ISO 6336's rough mean mesh stiffness for steel, N/m per m of face, and steel's E */
  const MESH_STIFF_STEEL = 2e10, E_STEEL = 206e9;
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
  const api = {ALPHA, LEWIS_TIP, LEWIS_MID, lewisY, bendingStress, contactStress, ZE, ZH, REVERSED_BEND, MESH_STIFF_STEEL, E_STEEL, sagFactor};
  root.gbox = root.gbox || {};
  root.gbox.gearStrength = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
