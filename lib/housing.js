/* Ring rim and housing wall stresses. Shared by every gearbox type.
 *
 * A ring gear's rim (root circle to outer wall, thickness t, width b) is loaded at
 * n equally spaced planets by a radial (spreading) force Wr and a tangential force
 * Wt each; the tangential loads are carried away as a uniform shear flow into the
 * housing wall. Thin ring results, derived by Castigliano with cyclic symmetry
 * (derivations/ring.py) and checked against a frame finite element model
 * (derivations/ring_fe.py) and Roark's two-load case (M = W R / pi):
 *   theta = pi/n, phi in [0, 2 theta] measured from a load point,
 *   M(phi) = -(R/(2 theta sin theta)) * (Wr (theta cos(phi-theta) - sin theta)
 *            + Wt (theta sin theta - phi sin theta + theta sin(phi-theta)))
 *   N(phi) = (Wr (sin phi tan theta + cos phi) + Wt (sin phi - cos phi tan theta)) / (2 tan theta)
 * Rim stress sigma = |N|/(b t) + 6|M|/(b t^2), loads taken at the rim's mean radius.
 * The wall also carries the member's torque T as shear tau = T / (2 pi R^2 t)
 * (thin-walled tube). The check uses von Mises sqrt(sigma^2 + 3 tau^2). */
(function (root) {
  "use strict";
  function rimMoment(phi, n, R, Wr, Wt) {
    const th = Math.PI / n, s = Math.sin(th);
    return -(R / (2 * th * s)) * (Wr * (th * Math.cos(phi - th) - s) + Wt * (th * s - phi * s + th * Math.sin(phi - th)));
  }
  function rimNormal(phi, n, Wr, Wt) {
    const ta = Math.tan(Math.PI / n);
    return (Wr * (Math.sin(phi) * ta + Math.cos(phi)) + Wt * (Math.sin(phi) - Math.cos(phi) * ta)) / (2 * ta);
  }
  /* worst rim stress over the span between two planets */
  function rimStress(n, R, Wr, Wt, b, t) {
    const span = 2 * Math.PI / n, steps = 240;
    let worst = {sigma: 0, M: 0, N: 0, phi: 0};
    for (let k = 0; k <= steps; k++) {
      const phi = span * k / steps;
      const M = rimMoment(phi, n, R, Wr, Wt), N = rimNormal(phi, n, Wr, Wt);
      const sigma = Math.abs(N) / (b * t) + 6 * Math.abs(M) / (b * t * t);
      if (sigma > worst.sigma) worst = {sigma, M, N, phi};
    }
    return worst;
  }
  function wallShear(T, R, t) { return Math.abs(T) / (2 * Math.PI * R * R * t); }
  /* rim + torsion check for a ring whose root circle has radius rRoot */
  function ringWall(p) {
    const R = p.rRoot + p.t / 2;
    const rim = rimStress(p.n, R, p.Wr, p.Wt, p.b, p.t);
    const tau = wallShear(p.T, R, p.t);
    const vm = Math.sqrt(rim.sigma * rim.sigma + 3 * tau * tau);
    return {R, rim, tau, vm};
  }
  /* smallest wall t in [tMin, tMax] whose von Mises stress meets allow / target */
  function sizeWall(p, allow, target, tMin, tMax) {
    const need = allow / target, ok = t => ringWall(Object.assign({}, p, {t})).vm <= need;
    if (!ok(tMax)) return null;
    let lo = tMin, hi = tMax;
    if (ok(lo)) return lo;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
    return hi;
  }
  const api = {rimMoment, rimNormal, rimStress, wallShear, ringWall, sizeWall};
  root.gbox = root.gbox || {};
  root.gbox.housing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
