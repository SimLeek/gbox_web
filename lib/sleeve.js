/* Planet sleeves: a thin printed elastomer shell over each planet's teeth, pressed on
 * over a core printed thinner by the shell, squeezed by an interference (preload) on
 * both tooth flanks so the meshes run without backlash.
 *
 * Shell lips on the planet's two outer end faces hold it on (the carrier end plates
 * press them with a pin carrier); the inner faces meet the rigid planet tube.
 *
 * Contact of the shell with a mating tooth (rigid next to the shell):
 *   a thin, nearly incompressible layer on a rigid core, pressed by a cylinder whose
 *   radius R is the flank curvature at the pitch point (1/R = 1/rho_planet +- 1/rho_mate,
 *   rho = r_pitch sin(a_w), minus for a ring), frictionless on top (lubricated teeth).
 *   Load per length (arXiv 1802.09363, eq 38, fit to their plane strain solution):
 *     P / P_H = 1 + 0.900 (h/a)^-1.77, P_H = pi a^2 E* / (4 R)  (Hertz, eq 35)
 *   and Johnson's thin-layer limit (eq 37) P = E* a^5 / (30 R h^3), taking the larger.
 *   Half width a from the squeeze d: a^2 = 6 R d. This is derived (not quoted): the
 *   thin-layer pressure p ~ (a^2 - x^2)^2 of eq 36 with an incompressible layer that
 *   flows sideways under a frictionless top. It is exact only in the thin limit.
 *   E* = E / (1 - nu^2) with nu = 0.5. The layer is taken as stuck to the core (pressed
 *   and gripped, not glued); if it slipped it would be softer.
 *   Finite bulk modulus K adds a squeeze of (mean pressure) h / K in series.
 * Preload: each flank starts squeezed by d0. Transmitted normal force W moves the
 * teeth by D: W = F(d0 + D) - F(d0 - D). The back flank lifts off (backlash returns)
 * at W = F(2 d0): 2 F(d0) for a linear spring, as for a preloaded bearing pair (SKF:
 * K_a = F_0 (1 + c_A / c_B)); more here, since this layer stiffens as it is squeezed.
 * Hysteresis: each tooth pass squeezes and releases both flanks; the share of the
 * stored energy not returned is 1 - rebound resilience (ISO 4662: "The ratio of the
 * energy returned to the energy applied is termed the resilience."). Rebound is a
 * single-impact number at room temperature, so this is an estimate at gear speeds.
 * Squeeze limit: the drive flank squeeze over the shell thickness, at most
 * strainLim (estimate: 25% as in the ISO 815 compression set test, or 0.66 x break
 * stress / modulus for stiff grades). */
(function (root) {
  "use strict";
  const MPa = 1e6;
  /* E: modulus (flexural or tensile, Pa); uts: break stress (Pa); heat: softening
   * limit (Vicat, else HDT, deg C); rebound: rebound resilience (0..1); est: fields
   * that are estimates, not from the source. */
  const SLEEVE_MATERIALS = {
    "Pebax 2533 (77A)": {E: 12 * MPa, uts: 32 * MPa, heat: 58, rebound: 0.70, est: [], src: "Arkema Pebax brochure: Shore A 77, flexural modulus 12 MPa, break 32 MPa, Vicat 58 C, resilience 70% (ISO 4662)"},
    "Pebax 3533 (82A)": {E: 21 * MPa, uts: 39 * MPa, heat: 77, rebound: 0.69, est: [], src: "Arkema Pebax brochure: Shore A 82, flexural modulus 21 MPa, break 39 MPa, Vicat 77 C, resilience 69%"},
    "Pebax 4033 (90A)": {E: 77 * MPa, uts: 40 * MPa, heat: 131, rebound: 0.66, est: [], src: "Arkema Pebax brochure: Shore A 90, flexural modulus 77 MPa, break 40 MPa, Vicat 131 C, resilience 66%"},
    "Pebax 5533 (54D)": {E: 170 * MPa, uts: 52 * MPa, heat: 142, rebound: 0.57, est: [], src: "Arkema Pebax brochure: Shore D 54, flexural modulus 170 MPa, break 52 MPa, Vicat 142 C, resilience 57%"},
    "NinjaFlex (85A)": {E: 12.4 * MPa, uts: 25.5 * MPa, heat: 60, rebound: 0.45, est: ["rebound"], src: "NinjaTek specs: tensile modulus 1800 psi, ultimate 3700 psi, HDT 60 C. Rebound not given"},
    "Cheetah (95A)": {E: 26.2 * MPa, uts: 39 * MPa, heat: 74, rebound: 0.40, est: ["rebound"], src: "NinjaTek specs: tensile modulus 3800 psi, ultimate 5650 psi, HDT 74 C. Rebound not given"},
    "Ultrafuse TPU 95A": {E: 48.4 * MPa, uts: 44.2 * MPa, heat: 70, rebound: 0.40, est: ["heat", "rebound"], src: "BASF Ultrafuse TPU 95A TDS: Young's modulus 48.4 MPa, break 44.2 MPa (XY). Softening and rebound not given"},
    "Armadillo (75D)": {E: 396 * MPa, uts: 47.6 * MPa, heat: 46, rebound: 0.35, est: ["rebound"], src: "NinjaTek specs: tensile modulus 57500 psi, ultimate 6900 psi, HDT 46 C. Rebound not given"},
    "Hytrel 4056 (37D)": {E: 64 * MPa, uts: 26 * MPa, heat: 100, rebound: 0.60, est: ["heat", "rebound"], src: "DuPont Hytrel guide: Shore D 37, flexural modulus 64 MPa, break 26 MPa, melts 152 C. Softening and rebound not given"},
    "Hytrel 5526 (51D)": {E: 200 * MPa, uts: 43 * MPa, heat: 150, rebound: 0.55, est: ["heat", "rebound"], src: "DuPont Hytrel guide: Shore D 51, flexural modulus 200 MPa, break 43 MPa, melts 203 C. Softening and rebound not given"},
    "PP (generic)": {E: 1300 * MPa, uts: 32 * MPa, heat: 90, rebound: 0.30, est: ["E", "uts", "heat", "rebound"], src: "No data sheet: typical polypropylene values"}
  };
  const DEFAULT_SLEEVE = "Pebax 2533 (77A)";
  const BULK = 2000 * MPa;          /* Orfeo et al. 2023 use K = 2000 MPa for rubber (estimate here) */
  const STRAIN_CAP = 0.25;          /* ISO 815 compression set squeezes 25% (estimate) */
  const NU = 0.5;
  function resolveSleeve(name, overrides) {
    const m = SLEEVE_MATERIALS[name] || SLEEVE_MATERIALS[DEFAULT_SLEEVE];
    const r = Object.assign({name: SLEEVE_MATERIALS[name] ? name : DEFAULT_SLEEVE, K: BULK}, m);
    r.est = m.est.concat(["strainLim", "K"]);
    for (const q in overrides || {}) if (overrides[q] !== undefined && overrides[q] !== null && isFinite(overrides[q])) r[q] = overrides[q];
    if (!(r.strainLim > 0)) r.strainLim = Math.min(STRAIN_CAP, 0.66 * r.uts / r.E);
    return r;
  }

  /* load per length (N/m) at squeeze d (m): layer h (m), modulus E (Pa), contact radius R (m) */
  function incompressible(d, h, E, R) {
    if (!(d > 0)) return 0;
    const Es = E / (1 - NU * NU), a = Math.sqrt(6 * R * d), PH = Math.PI * a * a * Es / (4 * R);
    const ha = h / a;
    if (ha >= 5) return PH;
    return Math.max(PH * (1 + 0.9 * Math.pow(ha, -1.77)), Es * Math.pow(a, 5) / (30 * R * h * h * h));
  }
  /* with the bulk squeeze in series: d = d_shape + (P / 2a) h / K, solved for P */
  function lineLoad(d, h, mat, R) {
    if (!(d > 0)) return 0;
    /* the bulk squeeze is a small part, so a damped fixed point settles in a few steps */
    const a = Math.sqrt(6 * R * d), soft = h / (2 * a * mat.K);
    let P = incompressible(d, h, mat.E, R);
    for (let i = 0; i < 12; i++) P = 0.5 * (P + incompressible(Math.max(0, d - P * soft), h, mat.E, R));
    return P;
  }
  const halfWidth = (d, R) => Math.sqrt(6 * R * Math.max(0, d));
  /* one mesh of one planet: L face (m), R contact radius (m), d0 preload (m), W normal force (N) */
  function mesh(o) {
    const {h, mat, R, L, d0} = o, F = d => L * lineLoad(d, h, mat, R);
    const inv = W => { let lo = 0, hi = h; for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (F(x) < W) lo = x; else hi = x; } return (lo + hi) / 2; };
    const energy = d => { const n = 16; let s = 0; for (let i = 0; i < n; i++) s += F((i + 0.5) / n * d); return s * d / n; };
    const Fp = F(d0), lift = F(2 * d0);
    /* squeezes of the drive and back flanks at normal force W */
    const at = W => {
      if (W >= lift) return {drive: inv(W), back: 0};
      let lo = 0, hi = d0;
      for (let i = 0; i < 40; i++) { const D = (lo + hi) / 2; if (F(d0 + D) - F(d0 - D) < W) lo = D; else hi = D; }
      const D = (lo + hi) / 2; return {drive: d0 + D, back: d0 - D};
    };
    /* the largest W that keeps the drive flank within the squeeze limit */
    const dl = mat.strainLim * h, limit = dl <= d0 ? 0 : dl >= 2 * d0 ? F(dl) : F(dl) - F(2 * d0 - dl);
    return {F, inv, energy, at, Fp, lift, limit, dLimit: dl,
      /* work the load does moving the teeth from 0 to W (J): squeeze energy change */
      work: W => { const s = at(W); return energy(s.drive) + energy(s.back) - 2 * energy(d0); },
      /* peak pressure on the mating flank (Pa), eq 36 shape */
      peak: d => { const a = halfWidth(d, R); return a > 0 ? 15 * F(d) / (16 * a * L) : 0; }};
  }
  const api = {SLEEVE_MATERIALS, DEFAULT_SLEEVE, BULK, STRAIN_CAP, resolveSleeve, incompressible, lineLoad, halfWidth, mesh};
  root.gbox = root.gbox || {};
  root.gbox.sleeve = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
