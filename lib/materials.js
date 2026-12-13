/* Printable materials and the allowable stresses used by the strength checks.
 * Allowables follow freecad.actuators planetary_dialog.py: bending limit is about
 * 0.66 * yield, contact (pitting) limit is about 0.5 * tensile strength. Red under
 * 1.0, yellow under 1.5 safety factor.
 *
 * Values are for printed specimens, flat (XY) print direction, from the makers'
 * data sheets. Tensile strength is the larger of the yield and break stresses
 * (these filaments break below their yield stress). Poisson's ratio is not in the
 * data sheets; the values here are typical for each polymer and only move the
 * contact stress by a few percent. Every field can be overridden in the page.
 *   PLA, ABS: Ultimaker 3 TDS (utwente.nl copy), ISO 527 printed specimens.
 *   PETG, Nylon, PC: Ultimaker TDS v1.00 / v5.00, ASTM D3039, XY (flat) column.
 * Layer-to-layer (Z) strength is much lower; print gears and housing flat.
 * heat (deg C) is the tooth temperature limit: heat deflection at 0.455 MPa (ISO 75-2/B,
 * printed) where the sheet gives it, else the glass transition (ISO 11357).
 *   PETG 76.2, Nylon 89.2, PC 104.5 (HDT, TDS above); PLA ~60, ABS 97 (Tg, UM3 TDS).
 * rho (kg/m^3) is the specific gravity from the same sheets: PLA 1.24, PETG 1.27,
 * ABS 1.10, Nylon 1.14, PC 1.18-1.20 (1.19 used). Used for planet spin-out force. */
(function (root) {
  "use strict";
  const MPa = 1e6, GPa = 1e9;
  const MATERIALS = {
    "PLA (Ultimaker)":   {E: 2.3465 * GPa, nu: 0.36, yield: 49.5 * MPa, uts: 49.5 * MPa, rho: 1240, heat: 60, src: "Ultimaker PLA TDS: modulus 2346.5 MPa, yield 49.5 MPa, break 45.6 MPa"},
    "PETG (Ultimaker)":  {E: 1.939 * GPa,  nu: 0.38, yield: 46.2 * MPa, uts: 46.2 * MPa, rho: 1270, heat: 76.2, src: "Ultimaker PETG TDS v1.00, XY: modulus 1939 MPa, yield 46.2 MPa, break 38.5 MPa"},
    "ABS (Ultimaker)":   {E: 1.6815 * GPa, nu: 0.35, yield: 39.0 * MPa, uts: 39.0 * MPa, rho: 1100, heat: 97, src: "Ultimaker ABS TDS: modulus 1681.5 MPa, yield 39.0 MPa, break 33.9 MPa"},
    "Nylon (Ultimaker)": {E: 2.331 * GPa,  nu: 0.39, yield: 63.1 * MPa, uts: 63.1 * MPa, rho: 1140, heat: 89.2, src: "Ultimaker Nylon TDS v5.00, XY: modulus 2331 MPa, yield 63.1 MPa, break 40.4 MPa"},
    "PC (Ultimaker)":    {E: 2.394 * GPa,  nu: 0.37, yield: 53.3 * MPa, uts: 53.3 * MPa, rho: 1190, heat: 104.5, src: "Ultimaker PC TDS v5.00, XY: modulus 2394 MPa, yield 53.3 MPa, break 43.2 MPa"}
  };
  const BEND_OF_YIELD = 0.66, CONTACT_OF_UTS = 0.5;
  /* a material with allowables; overrides is {E, nu, bendAllow, contactAllow, heat} (any subset) */
  function resolve(name, overrides) {
    const m = MATERIALS[name] || MATERIALS["PLA (Ultimaker)"];
    const r = {name, E: m.E, nu: m.nu, bendAllow: BEND_OF_YIELD * m.yield, contactAllow: CONTACT_OF_UTS * m.uts, heat: m.heat, rho: m.rho, src: m.src};
    for (const k in overrides || {}) if (overrides[k] !== undefined && overrides[k] !== null && isFinite(overrides[k])) r[k] = overrides[k];
    return r;
  }
  /* safety factor rating, same thresholds as planetary_dialog.py */
  function rate(sf) { return !(sf >= 1) ? "red" : sf < 1.5 ? "yellow" : "ok"; }
  const api = {MATERIALS, BEND_OF_YIELD, CONTACT_OF_UTS, resolve, rate};
  root.gbox = root.gbox || {};
  root.gbox.materials = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
