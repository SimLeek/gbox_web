/* A shaft (or a gear's hub) on two plain bearings: what each bearing carries, its
 * pressure, and the friction it costs. Shared by gearbox pages whose gears turn on their
 * own shafts (bevel; a spur pair later). No DOM.
 *
 * Statics of a rigid shaft along s. A load is a force (Fu, Fv across the shaft, Fs along
 * it) at axial place s and radial offset (ru, rv) from the axis, in N and m. In the plane
 * of u and s the moments about s = 0 are, per load, s Fu - ru Fs (an axial force off the
 * axis tips the shaft, as a bevel gear's thrust at its pitch radius does), and per bearing
 * s_i R_iu; forces and moments sum to zero, so
 *   R1 + R2 = -sum F,   s1 R1 + s2 R2 = -sum (s F - r Fs)
 * and the same in v. The axial forces go to the thrust face.
 *
 * Plain bearing: pressure = load / (bore x land width), the projected area. Friction
 * torque mu R d / 2. Thrust face, an annulus ri..ro: pressure Fs / (pi (ro^2 - ri^2)),
 * friction torque mu Fs (2/3) (ro^3 - ri^3) / (ro^2 - ri^2) (uniform pressure). */
(function (root) {
  "use strict";
  /* loads: [{s, Fu, Fv, Fs, ru, rv}]; bearings at s1 and s2 (s1 != s2). Returns the
   * bearing forces [u, v] (N, what the bearing pushes on the shaft), their sizes, and the
   * axial sum (N) */
  function reactions(loads, s1, s2) {
    let Fu = 0, Fv = 0, Mu = 0, Mv = 0, Fs = 0;
    for (const l of loads) {
      const fu = l.Fu || 0, fv = l.Fv || 0, fs = l.Fs || 0, s = l.s || 0;
      Fu += fu; Fv += fv; Fs += fs;
      Mu += s * fu - (l.ru || 0) * fs; Mv += s * fv - (l.rv || 0) * fs;
    }
    const L = s2 - s1;
    if (!(Math.abs(L) > 0)) throw new Error("shaft bearings: the two bearings are at one place");
    /* R1 + R2 = -F; s1 R1 + s2 R2 = -M */
    const solve = (F, M) => { const R2 = (-M + s1 * F) / L; return [-F - R2, R2]; };
    const [u1, u2] = solve(Fu, Mu), [v1, v2] = solve(Fv, Mv);
    return {R1: [u1, v1], R2: [u2, v2], r1: Math.hypot(u1, v1), r2: Math.hypot(u2, v2), axial: Fs};
  }
  /* plain bearing: pressure (Pa) of load R (N) on bore d (m) over land width w (m) */
  const pressure = (R, d, w) => (d > 0 && w > 0 ? Math.abs(R) / (d * w) : Infinity);
  /* friction torque (N*m) of a plain bearing carrying R (N) on bore d (m) */
  const journalTorque = (mu, R, d) => mu * Math.abs(R) * d / 2;
  /* thrust annulus ri..ro (m): pressure (Pa) and friction torque (N*m) */
  const thrustPressure = (F, ri, ro) => (ro > ri ? Math.abs(F) / (Math.PI * (ro * ro - ri * ri)) : Infinity);
  const thrustTorque = (mu, F, ri, ro) => (ro > ri ? mu * Math.abs(F) * 2 / 3 * (ro * ro * ro - ri * ri * ri) / (ro * ro - ri * ri) : 0);
  const api = {reactions, pressure, journalTorque, thrustPressure, thrustTorque};
  root.gbox = root.gbox || {};
  root.gbox.shaftBearings = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
