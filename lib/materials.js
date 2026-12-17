/* Gear materials (printed plastics, milled metals) and the allowable stresses used by
 * the strength checks.
 * Allowables follow freecad.actuators planetary_dialog.py: bending limit is about
 * 0.66 * yield, contact (pitting) limit is about 0.5 * tensile strength. Red under
 * 1.0, yellow under 1.5 safety factor.
 *
 * Plastic values are for printed specimens, flat (XY) print direction, from the makers'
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
 * ABS 1.10, Nylon 1.14, PC 1.18-1.20 (1.19 used). Used for planet spin-out force.
 * k (W/mK) is the thermal conductivity of printed 100% infill samples at about 22 deg C:
 * PLA 0.182, PET-G 0.198, ABS 0.172 (Table 5 of "Experimental Investigation of Thermal
 * Conductivity of Selected 3D-Printed Materials", https://pmc.ncbi.nlm.nih.gov/articles/PMC12428860/).
 * Nylon and PC were not measured there: 0.2 is assumed. Used for the pin hot spot.
 *
 * Milled metal gears (cnc: true; they can't be printed), from the makeitfrom.com rows
 * "Elastic (Young's, Tensile) Modulus", "Poisson's Ratio", "Tensile Strength: Ultimate
 * (UTS)", "Tensile Strength: Yield (Proof)", "Fatigue Strength", "Maximum Temperature:
 * Mechanical" (taken as the heat limit; degree sign dropped), "Density" and "Thermal
 * Conductivity":
 *   7075-T6 Aluminum: "70 GPa", "0.32", "560 MPa", "480 MPa", "160 MPa", "200 C", "3.0 g/cm3", "130 W/m-K"
 *   6061-T6 Aluminum: "69 GPa", "0.33", "310 MPa", "270 MPa", "96 MPa", "170 C", "2.7 g/cm3", "170 W/m-K"
 *   Half Hard H02 C36000 Brass: "100 GPa", "0.31", "360 MPa", "140 MPa", (none), "120 C", "8.2 g/cm3", "120 W/m-K"
 * A metal tooth is bent many millions of times, so its bending limit is the smaller of
 * 0.66 x yield and the fatigue strength where the page gives one. The contact limit
 * keeps the 0.5 x tensile rule (an estimate for these metals as for the plastics).
 *
 * PIN_MATERIALS: metal carrier pins. yield and k (thermal conductivity) are the
 * makeitfrom.com "Tensile Strength: Yield (Proof)" and "Thermal Conductivity" rows:
 *   Steel S235: "200 to 220 MPa", "49 W/m-K"  (EN-1.0038-S235JR-Non-Alloy-Steel, low end used)
 *   Stainless 304: "230 MPa", "16 W/m-K"     (Annealed-304-Stainless-Steel)
 *   Brass C360: "140 MPa", "120 W/m-K"        (Half-Hard-H02-C36000-Brass)
 *   Copper C110: "260 MPa", "390 W/m-K"       (Half-Hard-H02-C11000-Copper)
 *   Aluminum 6061-T6: "270 MPa", "170 W/m-K"  (6061-T6-Aluminum)
 * Hardened dowel pins are far stronger: override the yield.
 * E and nu are the "Elastic (Young's, Tensile) Modulus" and "Poisson's Ratio" rows of the
 * same pages: S235 190 GPa 0.29, 304 200 GPa 0.28, brass 100 GPa 0.31, copper 120 GPa
 * 0.34, 6061-T6 69 GPa 0.33. Used for the pin's contact width.
 * The same metals serve as bore linings and carrier plates. Default for every metal part:
 * brass (corrosion resistant; all brass leaves no galvanic pair between the parts). */
(function (root) {
  "use strict";
  const MPa = 1e6, GPa = 1e9;
  const MATERIALS = {
    "PLA (Ultimaker)":   {E: 2.3465 * GPa, nu: 0.36, yield: 49.5 * MPa, uts: 49.5 * MPa, rho: 1240, heat: 60, k: 0.182, src: "Ultimaker PLA TDS: modulus 2346.5 MPa, yield 49.5 MPa, break 45.6 MPa"},
    "PETG (Ultimaker)":  {E: 1.939 * GPa,  nu: 0.38, yield: 46.2 * MPa, uts: 46.2 * MPa, rho: 1270, heat: 76.2, k: 0.198, src: "Ultimaker PETG TDS v1.00, XY: modulus 1939 MPa, yield 46.2 MPa, break 38.5 MPa"},
    "ABS (Ultimaker)":   {E: 1.6815 * GPa, nu: 0.35, yield: 39.0 * MPa, uts: 39.0 * MPa, rho: 1100, heat: 97, k: 0.172, src: "Ultimaker ABS TDS: modulus 1681.5 MPa, yield 39.0 MPa, break 33.9 MPa"},
    "Nylon (Ultimaker)": {E: 2.331 * GPa,  nu: 0.39, yield: 63.1 * MPa, uts: 63.1 * MPa, rho: 1140, heat: 89.2, k: 0.2, src: "Ultimaker Nylon TDS v5.00, XY: modulus 2331 MPa, yield 63.1 MPa, break 40.4 MPa"},
    "PC (Ultimaker)":    {E: 2.394 * GPa,  nu: 0.37, yield: 53.3 * MPa, uts: 53.3 * MPa, rho: 1190, heat: 104.5, k: 0.2, src: "Ultimaker PC TDS v5.00, XY: modulus 2394 MPa, yield 53.3 MPa, break 43.2 MPa"},
    "Aluminum 7075-T6 (milled)": {E: 70 * GPa, nu: 0.32, yield: 480 * MPa, uts: 560 * MPa, fatigue: 160 * MPa, rho: 3000, heat: 200, k: 130, cnc: true,
      src: "makeitfrom.com 7075-T6: 70 GPa, Poisson 0.32, UTS 560 MPa, yield 480 MPa, fatigue 160 MPa, 200 C, 3.0 g/cm3, 130 W/m-K"},
    "Aluminum 6061-T6 (milled)": {E: 69 * GPa, nu: 0.33, yield: 270 * MPa, uts: 310 * MPa, fatigue: 96 * MPa, rho: 2700, heat: 170, k: 170, cnc: true,
      src: "makeitfrom.com 6061-T6: 69 GPa, Poisson 0.33, UTS 310 MPa, yield 270 MPa, fatigue 96 MPa, 170 C, 2.7 g/cm3, 170 W/m-K"},
    "Brass C360 (milled)":       {E: 100 * GPa, nu: 0.31, yield: 140 * MPa, uts: 360 * MPa, rho: 8200, heat: 120, k: 120, cnc: true,
      src: "makeitfrom.com Half Hard H02 C36000: 100 GPa, Poisson 0.31, UTS 360 MPa, yield 140 MPa, 120 C, 8.2 g/cm3, 120 W/m-K"}
  };
  const PIN_MATERIALS = {
    "Steel S235":       {yield: 200 * MPa, k: 49,  E: 190 * GPa, nu: 0.29, src: "makeitfrom.com EN 1.0038 S235JR: yield 200 to 220 MPa, 49 W/m-K, 190 GPa, Poisson 0.29"},
    "Stainless 304":    {yield: 230 * MPa, k: 16,  E: 200 * GPa, nu: 0.28, src: "makeitfrom.com Annealed 304: yield 230 MPa, 16 W/m-K, 200 GPa, Poisson 0.28"},
    "Brass C360":       {yield: 140 * MPa, k: 120, E: 100 * GPa, nu: 0.31, src: "makeitfrom.com Half Hard H02 C36000: yield 140 MPa, 120 W/m-K, 100 GPa, Poisson 0.31"},
    "Copper C110":      {yield: 260 * MPa, k: 390, E: 120 * GPa, nu: 0.34, src: "makeitfrom.com Half Hard H02 C11000: yield 260 MPa, 390 W/m-K, 120 GPa, Poisson 0.34"},
    "Aluminum 6061-T6": {yield: 270 * MPa, k: 170, E: 69 * GPa, nu: 0.33, src: "makeitfrom.com 6061-T6: yield 270 MPa, 170 W/m-K, 69 GPa, Poisson 0.33"}
  };
  /* a pin material; overrides is {yield, k} (any subset) */
  const DEFAULT_METAL = "Brass C360";
  function resolvePin(name, overrides) {
    const m = PIN_MATERIALS[name] || PIN_MATERIALS[DEFAULT_METAL];
    const r = {name: PIN_MATERIALS[name] ? name : DEFAULT_METAL, yield: m.yield, k: m.k, E: m.E, nu: m.nu, src: m.src};
    for (const q in overrides || {}) if (overrides[q] !== undefined && overrides[q] !== null && isFinite(overrides[q])) r[q] = overrides[q];
    return r;
  }
  const BEND_OF_YIELD = 0.66, CONTACT_OF_UTS = 0.5;
  /* a material with allowables; overrides is {E, nu, bendAllow, contactAllow, heat, k} (any subset) */
  function resolve(name, overrides) {
    const m = MATERIALS[name] || MATERIALS["PLA (Ultimaker)"];
    const bend = Math.min(BEND_OF_YIELD * m.yield, m.fatigue > 0 ? m.fatigue : Infinity);
    const r = {name, E: m.E, nu: m.nu, bendAllow: bend, contactAllow: CONTACT_OF_UTS * m.uts, heat: m.heat, rho: m.rho, k: m.k, cnc: !!m.cnc, src: m.src};
    for (const k in overrides || {}) if (overrides[k] !== undefined && overrides[k] !== null && isFinite(overrides[k])) r[k] = overrides[k];
    return r;
  }
  /* safety factor rating, same thresholds as planetary_dialog.py */
  function rate(sf) { return !(sf >= 1) ? "red" : sf < 1.5 ? "yellow" : "ok"; }
  const api = {MATERIALS, PIN_MATERIALS, DEFAULT_METAL, BEND_OF_YIELD, CONTACT_OF_UTS, resolve, resolvePin, rate};
  root.gbox = root.gbox || {};
  root.gbox.materials = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
