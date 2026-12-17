/* Planet sleeves: a thin printed elastomer shell over each planet's teeth, pressed on
 * over a core printed thinner by the shell, squeezed by an interference (preload) on
 * both tooth flanks so the meshes run without backlash.
 *
 * Shell lips take the place of the planet's two outer end faces (the core is printed
 * shorter by the lip, as it is thinner by the shell) and hold it on; the inner faces
 * meet the rigid planet tube.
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
   * limit (Vicat, else HDT, deg C; a service limit for rubbers); rebound: rebound
   * resilience (0..1); cast: moulded, not printed (no nozzle limit); est: fields that
   * are estimates, not from the source. */
  /* Young's modulus (Pa) from Shore A hardness S, Gent's relation (Gent 1958, Trans. IRI
   * 34, 46): E = 0.0981 (56 + 7.62336 S) / (0.137505 (254 - 2.54 S)) MPa. An estimate,
   * for rubbers whose sheets give a hardness but no modulus. */
  const shoreAtoE = S => 0.0981 * (56 + 7.62336 * S) / (0.137505 * (254 - 2.54 * S)) * MPa;
  /* Cast (not printed) shells: silicone and nitrile rubber, moulded onto the core or cast
   * in a printed mould. Softer than any filament, so the mates see far lower pressure. */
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
    "Ultrafuse TPU 85A": {E: 20 * MPa, uts: 34 * MPa, heat: 60, rebound: 0.45, est: ["heat", "rebound"], src: "BASF Ultrafuse TPU 85A TDS v2.5: Young's Modulus ISO 527 20 MPa, Stress at Break 34 MPa (flat), Shore A 85. Softening and rebound not given"},
    "Silicone 30A (cast, Elastosil LR 3003/30)": {cast: true, E: shoreAtoE(30), uts: 7.0 * MPa, heat: 180, rebound: 0.61, est: ["E"],
      src: "Wacker ELASTOSIL LR 3003/30 A/B sheet: Hardness Shore A 30, Tensile strength 7.0 N/mm2, Rebound resilience 61 % ISO 4662, heat stabilizers above 180 C. E from Shore A (Gent)"},
    "Silicone 60A (cast, Elastosil LR 3003/60)": {cast: true, E: shoreAtoE(60), uts: 9.4 * MPa, heat: 180, rebound: 0.67, est: ["E", "heat"],
      src: "Wacker ELASTOSIL LR 3003/60 A/B sheet: Shore A 60, Tensile Strength 9.40 MPa, Rebound Resilience 67 % DIN 53512. E from Shore A (Gent); heat as the 30A grade"},
    "Nitrile rubber 70A (cast, FST 70 NBR NB702201)": {cast: true, E: shoreAtoE(70), uts: 12.3 * MPa, heat: 100, rebound: 0.13, est: ["E"],
      src: "Freudenberg 70 NBR NB702201 sheet: Shore A 70, Tensile strength 12.3 MPa, Rebound resilience DIN 53512 13 %, static -35 to 100 C. E from Shore A (Gent)"},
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
  /* with the bulk squeeze in series: d = d_shape + (P / 2a) h / K, solved for P.
   * g(P) = P - incompressible(d - P soft) rises through 0 below P0, so a
   * bracketed secant (Illinois) finds the root, to 1e-10 of P0 (or to a residual of
   * 1e-10 of P0), in a few steps */
  function lineLoad(d, h, mat, R) {
    if (!(d > 0)) return 0;
    const a = Math.sqrt(6 * R * d), soft = h / (2 * a * mat.K), P0 = incompressible(d, h, mat.E, R);
    const g = P => P - incompressible(Math.max(0, d - P * soft), h, mat.E, R);
    /* P1 = the load at the squeeze left after P0's bulk squeeze: g(P1) <= 0 <= g(P0), a
     * narrow bracket when the bulk squeeze is small */
    const P1 = P0 - g(P0);
    if (!(P1 < P0)) return P0;
    let lo = P1, hi = P0, glo = g(P1), ghi = P0 - P1, side = 0;
    if (!(glo < 0)) return P1;
    for (let i = 0; i < 60 && hi - lo > 1e-10 * P0; i++) {
      const P = (lo * ghi - hi * glo) / (ghi - glo), gp = g(P);
      if (Math.abs(gp) <= 1e-10 * P0) return P;
      if (gp < 0) { lo = P; glo = gp; if (side === -1) ghi /= 2; side = -1; }
      else { hi = P; ghi = gp; if (side === 1) glo /= 2; side = 1; }
    }
    return (lo * ghi - hi * glo) / (ghi - glo);
  }
  /* x in [lo, hi] where the rising function f crosses 0, to within tol: a bracketed
   * secant (Illinois), which keeps the bracket and so can't do worse than halving
   * for long; it takes a few steps where 34 halvings took 34 */
  function crossing(f, lo, hi, tol) {
    let flo = f(lo), fhi = f(hi), side = 0;
    if (!(flo < 0)) return lo;
    if (!(fhi > 0)) return hi;
    for (let i = 0; i < 100 && hi - lo > tol; i++) {
      let x = (lo * fhi - hi * flo) / (fhi - flo);
      if (!(x > lo && x < hi) || i % 8 === 7) x = (lo + hi) / 2;     /* halve now and then */
      const fx = f(x);
      if (fx === 0) return x;
      if (fx < 0) { lo = x; flo = fx; if (side === -1) fhi /= 2; side = -1; }
      else { hi = x; fhi = fx; if (side === 1) flo /= 2; side = 1; }
    }
    return (lo + hi) / 2;
  }
  const halfWidth = (d, R) => Math.sqrt(6 * R * Math.max(0, d));
  /* one mesh of one planet: L face (m), R contact radius (m), d0 preload (m), W normal force (N) */
  function mesh(o) {
    /* F and at are called again and again for the same squeezes and loads (sizing,
     * shock, stiffness), so both keep what they have worked out */
    const {h, mat, R, L, d0} = o, Fs = new Map(), ats = new Map();
    const F = d => { let v = Fs.get(d); if (v === undefined) { v = L * lineLoad(d, h, mat, R); Fs.set(d, v); } return v; };
    /* to 6e-11 of the shell thickness */
    const tol = 6e-11 * h;
    const inv = W => crossing(x => F(x) - W, 0, h, tol);
    const energy = d => { const n = 16; let s = 0; for (let i = 0; i < n; i++) s += F((i + 0.5) / n * d); return s * d / n; };
    const Fp = F(d0), lift = F(2 * d0);
    /* squeezes of the drive and back flanks at normal force W */
    const at = W => {
      let r = ats.get(W);
      if (r) return r;
      if (W >= lift) r = {drive: inv(W), back: 0};
      else {
        const D = crossing(x => F(d0 + x) - F(d0 - x) - W, 0, d0, tol); r = {drive: d0 + D, back: d0 - D};
      }
      ats.set(W, r);
      return r;
    };
    /* the normal force that squeezes the drive flank by d (the inverse of at(W).drive) */
    const loadAt = d => d <= d0 ? 0 : d >= 2 * d0 ? F(d) : F(d) - F(2 * d0 - d);
    /* the largest W that keeps the drive flank within the squeeze limit */
    const dl = mat.strainLim * h, limit = loadAt(dl);
    return {F, inv, energy, at, loadAt, Fp, lift, limit, dLimit: dl,
      /* work the load does moving the teeth from 0 to W (J): squeeze energy change */
      work: W => { const s = at(W); return energy(s.drive) + energy(s.back) - 2 * energy(d0); },
      /* peak pressure on the mating flank (Pa), eq 36 shape */
      peak: d => { const a = halfWidth(d, R); return a > 0 ? 15 * F(d) / (16 * a * L) : 0; }};
  }
  const api = {SLEEVE_MATERIALS, DEFAULT_SLEEVE, BULK, STRAIN_CAP, shoreAtoE, resolveSleeve, incompressible, lineLoad, halfWidth, mesh, crossing};
  root.gbox = root.gbox || {};
  root.gbox.sleeve = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
