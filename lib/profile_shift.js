/* Profile shifted spur gears (20 deg, full depth). Shared by gearbox pages.
 *
 * Module 1 throughout; multiply lengths by the module. Shift x moves the cutting tool
 * x * m away from the gear center, for an internal gear away from its axis too (so a
 * positive ring shift moves ring teeth outward and makes them thinner: ISO 21771 with
 * the ring's shift sign flipped, so every shift in these pages is positive outward).
 *
 * Working pressure angle of a mesh (Niemann / ISO 21771):
 *   external: inv aw = inv a + 2 tan a (x1 + x2) / (z1 + z2)
 *   internal: inv aw = inv a + 2 tan a (x2 - x1) / (z2 - z1)
 * Working center distance a_w = a cos a / cos aw.
 * Tip and root radii: external ra = z/2 + ha + x, rf = z/2 - 1.25 + x;
 *   internal (ring) tip ra = z/2 - ha + x, root rf = z/2 + 1.25 + x.
 * Tooth at the pitch circle: external pi/2 + 2 x tan a; ring pi/2 - 2 x tan a (its space
 *   is pi/2 + 2 x tan a, which is what keeps the mesh tight at the working angle above).
 * Tip thickness at ra: external sa = 2 ra ((pi/2 + 2 x tan a) / z + inv a - inv aa),
 *   ring sa = 2 ra ((pi/2 - 2 x tan a) / z - inv a + inv aa).
 * Undercut (rack cutter): external needs x >= 1 - z sin^2 a / 2. */
(function (root) {
  "use strict";
  const ALPHA = 20 * Math.PI / 180;
  const inv = a => Math.tan(a) - a;
  /* angle whose involute is v (Newton, starts high so it converges for v > 0) */
  function invInv(v) {
    let a = Math.max(0.3, Math.cbrt(3 * v));
    for (let i = 0; i < 40; i++) { const t = Math.tan(a), f = t - a - v; a -= f / (t * t); if (Math.abs(f) < 1e-15) break; }
    return a;
  }
  /* working pressure angle (rad) from the shift sum per tooth sum, w = (x1 +- x2) / (z1 +- z2) */
  function workingAngle(w) { return invInv(inv(ALPHA) + 2 * Math.tan(ALPHA) * w); }
  function tipThickness(z, x, ha, internal) {
    const r = z / 2, rb = r * Math.cos(ALPHA), h = ha === undefined ? 1 : ha;
    if (!internal) {
      const ra = r + h + x; if (ra <= rb) return 0;
      return 2 * ra * ((Math.PI / 2 + 2 * x * Math.tan(ALPHA)) / z + inv(ALPHA) - inv(Math.acos(rb / ra)));
    }
    const ra = r - h + x; if (ra <= rb) return Infinity;      /* ring tip inside base circle: flat */
    return 2 * ra * ((Math.PI / 2 - 2 * x * Math.tan(ALPHA)) / z - inv(ALPHA) + inv(Math.acos(rb / ra)));
  }
  function undercutX(z) { return 1 - z * Math.pow(Math.sin(ALPHA), 2) / 2; }
  /* limits every gearbox page checks its shifts against */
  const MIN_CONTACT = 1.1;     /* contact ratio floor: printed teeth with backlash need margin */
  const MAX_SHIFT = 2;         /* shift limit, modules, as in the Bilateral Drive Gear design */
  const MIN_TIP = 0.25;        /* tip thickness floor, in modules (pointed teeth) */
  const api = {ALPHA, inv, invInv, workingAngle, tipThickness, undercutX, MIN_CONTACT, MAX_SHIFT, MIN_TIP};
  root.gbox = root.gbox || {};
  root.gbox.profileShift = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
