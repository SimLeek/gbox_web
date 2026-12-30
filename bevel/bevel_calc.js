/* Bevel only: straight bevel gears on shafts at any angle, as a pair (input a, output b)
 * or, at 90 degrees only, a box of four (a, b and two idlers c, d on the other two sides,
 * as in a car differential). Every tooth formula comes from lib/gear_pair.js on the
 * pair's two virtual spur gears; this file adds the cone geometry, the bevel forces, the
 * bearings on each hub and the box's load split. No DOM.
 *
 * Cones (shaft angle S, apex at the origin): tan(d_in) = sin S / (z_out / z_in + cos S),
 * d_out = S - d_in; outer cone distance R = m z / (2 sin d), m the outer module. Face b
 * up to R / 3 (the usual bevel limit: past it the inner teeth get too small to print).
 * Tredgold: each gear acts as a spur gear of z / cos d teeth (its virtual gear) at the
 * mid face module m (R - b / 2) / R; bending, surface, contact ratio, efficiency and the
 * tool floor are those of that pair (lib/gear_pair.js), as ISO 10300 rates bevels. Shifts
 * are opposite (output = -input): no center distance to hold, the angle stays 20 deg.
 * The tool floor is set by the inner end, where the teeth are smallest.
 *
 * Forces at the mid face, Ft the tooth force there: each gear is pushed off its axis by
 * Ft tan(a) cos d and along it, away from the apex, by Ft tan(a) sin d. Each gear turns
 * on its own hub in a boss of the housing (bevel_housing.js): two plain bearings at the
 * boss's ends (lib/shaft_bearings.js), the axial push on the boss's inner end.
 *
 * Box (90 deg): a = c and b = d. Power from a reaches b two ways, a -> b and a -> d ->
 * c -> b, so each mesh carries about half, and the pushes off each axis come from two
 * opposite sides and cancel; the axial pushes add. Load sharing x is the busiest mesh's
 * load over an even share (1 = even, 2 = one path carries all), worked out from each
 * path's give and the loop error (boxShare) unless given: the tooth and bearing checks
 * use it, the efficiency the even split. Idlers c and d are bent one way by one
 * mate and the other way by the other, so they get the reversed bending allowable.
 *
 * Pulley (p.pulley): the wire wraps the output shaft in a room across the box
 * (bevel_housing.js pulleyRoom); its pull loads the output's hub and a far bearing.
 * Sleeve (p.sleeve): an elastomer shell on the output gear's teeth (sleeveOf). */
(function (root) {
  "use strict";
  const U = root.gbox || {};
  const need = (file, name) => (typeof module !== "undefined" ? require("../lib/" + file) : U[name]);
  const GP = need("gear_pair.js", "gearPair"), GL = need("gear_losses.js", "gearLosses"), SB = need("shaft_bearings.js", "shaftBearings");
  const SZ = need("sizing.js", "sizing"), MT = need("make_tools.js", "makeTools"), IS = need("input_shaft.js", "inputShaft"), SC = need("screws.js", "screws");
  const SL = need("sleeve.js", "sleeve"), PS = need("profile_shift.js", "profileShift"), MA = need("materials.js", "materials");
  /* the green bar's progress (lib/progress.js); a page from before it still works without */
  const PR = need("progress.js", "progress") || {at() {}, step() {}, part: (f0, f1, fn) => fn()};
  const BH = typeof module !== "undefined" ? require("./bevel_housing.js") : U.bevelHousing;
  const DEG = Math.PI / 180, ALPHA = 20 * DEG, mm = 1e-3;
  /* shaft angles allowed, and the largest cone angle (near 90 the gear is a crown gear,
   * whose teeth are not this file's) */
  const ANGLE_MIN = 10, ANGLE_MAX = 170, DELTA_MAX = 85;
  /* face width as a fraction of the cone distance: the limit (past it the inner teeth get
   * too small to print), the least auto searches, and where auto starts (the shifts are
   * compared there). Narrower than a fifth, the gears only grow: the hub bearings carry
   * less as they do, so efficiency keeps rising, and the pick would chase it to wide thin
   * gears */
  const FACE_MAX = 1 / 3, FACE_MIN = 1 / 5, FACE_AUTO = 0.3;
  const BOX_ANGLE = 90;
  const NAMES = {a: "input", b: "output", c: "idler c", d: "idler d"};
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const isBoxAngle = deg => Math.abs(deg - BOX_ANGLE) < 1e-9;

  /* each gear's axis, from the apex toward the gear, in the split plane (x, z) */
  function axes(deg) {
    const s = deg * DEG;
    return {a: [-1, 0, 0], b: [-Math.cos(s), 0, Math.sin(s)], c: [1, 0, 0], d: [Math.cos(s), 0, -Math.sin(s)]};
  }
  function coneAngles(zIn, zOut, deg) {
    const s = deg * DEG, d1 = Math.atan2(Math.sin(s), zOut / zIn + Math.cos(s));
    return [d1, s - d1];
  }
  /* input turns per output turn */
  const ratioOf = (zIn, zOut) => zOut / zIn;
  /* one gear's blank (mm, along its own axis from the apex: radius r, height h): tips and
   * roots at the outer end (on the back cone, square to the pitch cone), a flat back face
   * just under the outer roots, the inner end scaled toward the apex by k = (R - b) / R */
  function body(z, delta, R, m, b, x) {
    const c = Math.cos(delta), s = Math.sin(delta), rp = R * s, k = (R - b) / R;
    const rTip = rp + m * (1 + x) * c, hTip = R * c - m * (1 + x) * s;
    const rRoot = rp - m * (1.25 - x) * c, rc = 0.995 * rRoot, hPlane = R * c + (rp - rc) * Math.tan(delta);
    const Rm = R - b / 2, mMid = m * Rm / R;
    return {z, delta, R, m, b, x, k, rp, rTip, hTip, rRoot, rc, hPlane, hFront: k * hPlane, rTipIn: k * rTip, hTipIn: k * hTip,
            zv: z / c, Rm, mMid, rMid: mMid * z / 2, hMid: Rm * c, mInner: m * k};
  }
  /* p: {zIn, zOut, angle (deg), m (mm), b (mm), x1, box} */
  function geometry(p) {
    const [d1, d2] = coneAngles(p.zIn, p.zOut, p.angle), R = p.m * p.zIn / (2 * Math.sin(d1)), u = axes(p.angle);
    const x1 = +p.x1 || 0, b = p.b, problems = [];
    const gears = {a: Object.assign(body(p.zIn, d1, R, p.m, b, x1), {key: "a", u: u.a}), b: Object.assign(body(p.zOut, d2, R, p.m, b, -x1), {key: "b", u: u.b})};
    if (p.box) { gears.c = Object.assign(body(p.zIn, d1, R, p.m, b, x1), {key: "c", u: u.c}); gears.d = Object.assign(body(p.zOut, d2, R, p.m, b, -x1), {key: "d", u: u.d}); }
    if (!(p.angle >= ANGLE_MIN && p.angle <= ANGLE_MAX)) problems.push("Shaft angle " + p.angle + " deg: " + ANGLE_MIN + " to " + ANGLE_MAX + " deg.");
    if (!(d2 > 0) || d2 / DEG > DELTA_MAX) problems.push("Output cone angle " + (+(d2 / DEG).toFixed(1)) + " deg, over " + DELTA_MAX + ": that is a crown gear (later). A smaller angle or ratio.");
    if (!(d1 > 0) || d1 / DEG > DELTA_MAX) problems.push("Input cone angle " + (+(d1 / DEG).toFixed(1)) + " deg, over " + DELTA_MAX + ": a smaller angle.");
    if (p.box && !isBoxAngle(p.angle)) problems.push("Box needs 90 deg: its four cone angles add to 2 x the angle one way and to 360 deg - 2 x the angle the other.");
    if (b > FACE_MAX * R * (1 + 1e-9)) problems.push("Face " + (+b.toFixed(2)) + " mm is over cone distance / 3 (" + (+(FACE_MAX * R).toFixed(2)) + " mm): the inner teeth get too small.");
    /* meshes, driver first: the pair, or the box's two paths */
    const meshes = p.box ? [["a", "b"], ["a", "d"], ["d", "c"], ["c", "b"]] : [["a", "b"]];
    return {d1, d2, R, gears, meshes, problems, ratio: ratioOf(p.zIn, p.zOut), box: !!p.box};
  }

  /* Tooth phases and speeds for the 3D view: gear k turned by psi_k (rad) meshes with
   * every mate, and turns spin_k x the input's angle. At a mesh the contact lies in the
   * split plane, at angle phi_w = 0 or pi in each gear's frame (bevel_housing.js frameOf),
   * where a turn moves the teeth along y by sigma = cos(phi_w). A tooth's place there,
   * in pitches along y, is t = sigma (psi - phi_w) / p (p = 2 pi / z); mating teeth
   * need t_j = t_k + 1/2, and turning keeps that when spin_j = sigma_k sigma_j z_k / z_j
   * spin_k. ok: every mesh holds (the box closes its loop). */
  function phases(geo) {
    const G = geo.gears, keys = Object.keys(G), F = {}, psi = {a: 0}, spin = {a: 1};
    for (const k of keys) F[k] = BH.frameOf(G[k].u);
    const face = (k, j) => {
      const u = G[k].u, v = G[j].u, c = v[0] * u[0] + v[1] * u[1] + v[2] * u[2], w = [v[0] - c * u[0], v[1] - c * u[1], v[2] - c * u[2]];
      const phi = Math.atan2(w[0] * F[k].e2[0] + w[1] * F[k].e2[1] + w[2] * F[k].e2[2], w[0] * F[k].e1[0] + w[1] * F[k].e1[1] + w[2] * F[k].e1[2]);
      return {phi, sigma: Math.cos(phi) >= 0 ? 1 : -1};
    };
    const pitch = k => 2 * Math.PI / G[k].z, frac = v => v - Math.floor(v);
    const tOf = (k, j) => { const f = face(k, j); return f.sigma * (psi[k] - f.phi) / pitch(k); };
    let changed = true;
    while (changed) {
      changed = false;
      for (const [m1, m2] of geo.meshes) for (const [k, j] of [[m1, m2], [m2, m1]]) {
        if (!(k in psi) || j in psi) continue;
        const fk = face(k, j), fj = face(j, k), tj = tOf(k, j) + 0.5;
        psi[j] = fj.phi + fj.sigma * pitch(j) * tj;
        spin[j] = fk.sigma * fj.sigma * G[k].z / G[j].z * spin[k];
        changed = true;
      }
    }
    const ok = geo.meshes.every(([k, j]) => { const d = frac(tOf(j, k) - tOf(k, j) - 0.5 + 1e-9); return d < 1e-6 || d > 1 - 1e-6; });
    return {psi, spin, ok};
  }

  /* bending section modulus (m^3) of a round shaft d (m) with a hole h (m) straight
   * across it, the worse of the two ways it can face the bend (the shaft turns): the
   * hole's strip out of the circle, I = pi d^4 / 64 less the strip's own I (Simpson),
   * over the farthest fibre left. Small holes match pi d^3 / 32 - h d^2 / 6; a hole as
   * wide as the shaft leaves 0. */
  function netModulus(d, h) {
    const r = d / 2;
    if (!(h > 0)) return Math.PI * d * d * d / 32;
    if (h >= d) return 0;
    const n = 200, a = h / 2, dx = 2 * a / n, I0 = Math.PI * Math.pow(r, 4) / 4;
    let across = 0, along = 0;
    for (let i = 0; i <= n; i++) {
      const x = -a + i * dx, w = i === 0 || i === n ? 1 : i % 2 ? 4 : 2, half = Math.sqrt(r * r - x * x);
      across += w * 2 / 3 * half * half * half; along += w * x * x * 2 * half;
    }
    across *= dx / 3; along *= dx / 3;
    return Math.min((I0 - across) / Math.sqrt(r * r - a * a), (I0 - along) / r);
  }
  /* both shafts for the torques the design is asked for (input: the ideal share) */
  function shaftsFor(p, yieldPa) {
    const r = ratioOf(p.zIn, p.zOut), Tout = p.Tout > 0 ? p.Tout : (p.Tin || 0) * r, Tin = p.Tin > 0 ? p.Tin : Tout / r;
    const wall = MT.smallestWallOf(p), common = {target: p.target || 1.5, yield: yieldPa, rpm: p.rpm || 0, tool: p.make && p.make.tool, wall};
    const si = p.shaftIn || {}, so = p.shaftOut || {};
    /* each shaft and the hub round it, sized together (lib/input_shaft.js inHub) */
    return {a: IS.inHub(Object.assign({T: Tin, ratio: r, kind: si.kind, size: si.size, min: si.min, hubName: "the input gear"}, common)),
            b: IS.inHub(Object.assign({T: Tout, ratio: 1 / r, kind: so.kind, size: so.size, min: so.min, hubName: "the output gear"}, common))};
  }
  /* the smallest unlocked shafts (mm by key a, b) that pass every check a bigger shaft
   * eases (c.grows) at design p, from the sizes holding needs up; null where none grows
   * or none up to 10 x passes */
  function growShafts(p, yieldPa) {
    const target = p.target || 1.5, out = {a: null, b: null}, lockOf = {a: p.shaftIn || {}, b: p.shaftOut || {}};
    const easedOk = (q, k) => analyse(q).checks.filter(c => c.grows === k).every(c => c.sf >= target - 1e-9);
    for (const k of ["a", "b"]) {
      if (lockOf[k].size > 0 || easedOk(p, k)) continue;
      const at = s => { const L = Object.assign({}, lockOf[k], {size: s}), q = Object.assign({}, p, k === "a" ? {shaftIn: L} : {shaftOut: L});
                        return Object.assign(q, {shafts: Object.assign({}, p.shafts, {[k]: shaftsFor(q, yieldPa)[k]})}); };
      const s0 = p.shafts[k].size;
      out[k] = IS.solveSize(s => easedOk(at(s), k), s0, 10 * s0);
    }
    return out;
  }
  /* auto design with the shafts sized alongside the gears: the gears sized with the
   * shafts' own checks set aside, the shafts grown to pass those at that size, then
   * sized again with them; the smaller box of that and the plain auto design wins (a
   * bigger shaft can beat bigger gears). Unlocked shafts' sizes come back as minimums in
   * params.shaftIn.min / shaftOut.min. */
  function designWithShafts(p, lock, target, yieldPa) {
    target = target || p.target || 1.5;
    const plain = autoDesign(p, lock, target);
    if ((p.shaftIn || {}).size > 0 && (p.shaftOut || {}).size > 0) return plain;
    const teeth = autoDesign(Object.assign({}, p, {gate: c => sizeGate(c) && !c.grows}), lock, target);
    const grow = growShafts(Object.assign({}, teeth.params, {gate: undefined}), yieldPa);
    if (!grow.a && !grow.b) return plain;
    const withMin = (L, m) => (m ? Object.assign({}, L, {min: m}) : L);
    const p2 = Object.assign({}, p, {shaftIn: withMin(p.shaftIn || {}, grow.a), shaftOut: withMin(p.shaftOut || {}, grow.b)});
    p2.shafts = shaftsFor(p2, yieldPa);
    const grown = autoDesign(p2, lock, target), fits = fitsOf(p);
    const okOf = c => c.ok && fits(c) && c.result.checks.filter(x => x.grows).every(x => x.sf >= target - 1e-9);
    if (okOf(grown) && (!okOf(plain) || grown.result.volume < plain.result.volume)) return Object.assign(grown, {grown: true});
    return plain;
  }

  /* Loads and checks. p: {zIn, zOut, angle, box, m, b, t (wall), x1, Tout | Tin, rpm, mu,
   * loadShare, nearTip, gearMat, make, target, ambient, heatLimit, housingH, shafts (from
   * shaftsFor), smallestWall}. With Tin given, the output torque is solved so the input
   * pays every loss (as the planetary page does). */
  function analyse(p) {
    const given = p.Tout !== undefined && p.Tout !== null ? null : p.Tin;
    if (!(given > 0)) return analyseAt(p, p.Tout);
    const r = ratioOf(p.zIn, p.zOut);
    let x0 = given * r, y0 = analyseAt(p, x0), f0 = y0.torqueIn - given, x1 = x0 * given / y0.torqueIn, best = y0;
    for (let i = 0; i < 8; i++) {
      const y = analyseAt(p, x1), f1 = y.torqueIn - given;
      best = y;
      if (Math.abs(f1) <= 1e-9 * given) break;
      const x2 = f1 === f0 ? x1 : x1 - f1 * (x1 - x0) / (f1 - f0);
      x0 = x1; f0 = f1; x1 = x2 > 0 ? x2 : x1 / 4;
    }
    return best;
  }
  function analyseAt(p, Tout) {
    Tout = Math.abs(Tout || 0);
    const geo = geometry(p), G = geo.gears, ga = G.a, gb = G.b, box = geo.box, gear = p.gearMat, target = p.target || 1.5;
    const sh = GP.shiftSet(ga.zv, gb.zv, ga.x, gb.x, ["Input", "Output"]);
    const made = GP.madeMesh(ga.zv, gb.zv, ga.mInner, sh, p.make);
    const mu = p.mu || 0, eta = GP.meshEta(mu, ga.zv, gb.zv, made ? made.g : sh.g);
    const ratio = geo.ratio, win = (p.rpm || 0) * Math.PI / 30, w = {a: win, b: win / ratio, c: win, d: win / ratio};
    /* the box's load sharing: given (p.loadShare), or worked out from each path's give and
     * the loop error (boxShare); the output sleeve's give is found at the share it gets */
    const sleeveSpec = p.sleeve && p.sleeve.mat && p.sleeve.t > 0 ? p.sleeve : null, Ft0 = Tout / (gb.rMid * mm);
    const v0 = win * ga.rMid * mm, Kv0 = GL.speedFactor(v0);
    const sleeveAt = Fb => sleeveOf(sleeveSpec, {ga, gb, Fbusy: Fb, Kv: Kv0, b: p.b, eta, v: v0, wOut: w.b, nMesh: 2, FtEven: 0.5 * Ft0, mate: gear, make: p.make});
    const loopError = p.loopError >= 0 && p.loopError !== null && p.loopError !== undefined && p.loopError !== "" ? +p.loopError : loopErrorOf(p.make);
    let share = {Ks: 1, given: false, loopError: 0};
    if (box && p.loadShare > 0) share = {Ks: Math.min(2, Math.max(1, p.loadShare)), given: true, loopError};
    else if (box) {
      share = boxShare({Ft: Ft0, E: gear.E, b: p.b, loopError, sleeve: null});
      for (let i = 0; i < 2 && sleeveSpec; i++) share = boxShare({Ft: Ft0, E: gear.E, b: p.b, loopError, sleeve: sleeveAt(Ft0 * share.Ks / 2)});
    }
    const Ks = share.Ks, sDir = box ? Ks / 2 : 1, sOther = 1 - sDir;
    const shafts = p.shafts || {}, wallMin = MT.smallestWallOf(p);
    const rhOf = k => { const s = shafts[k === "c" ? "a" : k === "d" ? "b" : k]; return s && s.rh > 0 ? s.rh : Math.max(2, 0.4 * G[k].rc); };
    /* the box round the gears; each boss wall as its hub's load needs (bossWalls, mm by
     * gear key), found after a first pass with the thinnest */
    const pulleyOf = bossWalls => (p.pulley && shafts.b ? Object.assign({}, p.pulley, {rShaft: shafts.b.rOut, farWall: bossWalls.far || 0}) : null);
    const lipOut = p.sleeve && p.sleeve.mat && p.sleeve.t > 0 ? lipOf(p.sleeve) : 0;
    const layoutOf = bossWalls => BH.layout({gears: Object.keys(G).map(k => ({key: NAMES[k], u: G[k].u, body: G[k], rh: rhOf(k), bossWall: bossWalls[k] || 0, lip: k === "b" ? lipOut : 0})), t: p.t, limits: {smallestWall: wallMin}, pulley: pulleyOf(bossWalls)});
    let H = layoutOf({});
    const bossOf = k => H.bosses[NAMES[k]];
    const checks = [], flags = geo.problems.slice();
    if (gear && gear.cnc && p.make && p.make.method && p.make.method !== "cnc") flags.push(gear.name + " gears are milled, not printed: set Made by to CNC.");

    /* each gear's meshes: [mate, share of Ft for the checks and bearings] */
    const meshShare = box ? {ab: sDir, ad: sOther, dc: sOther, cb: sOther} : {ab: 1};
    const matesOf = k => geo.meshes.filter(([x, y]) => x === k || y === k).map(([x, y]) => ({mate: x === k ? y : x, share: meshShare[x + y]}));
    const dirTo = (k, j) => { const u = G[k].u, v = G[j].u, c = u[0] * v[0] + u[2] * v[2], wx = v[0] - c * u[0], wz = v[2] - c * u[2], n = Math.hypot(wx, wz); return [wx / n, 0, wz / n]; };
    /* Pulley (bevel_housing.js pulleyRoom): the wire pulls the output shaft square to it,
     * out through the opening it leaves by, with F = Tout / (shaft radius + wire / 2), at
     * the middle of the room. Either way round (the wire may wrap either way), so the
     * worst of +-each opening's way. With a far bearing the shaft is a beam held at the
     * output hub's inner bearing (s1) and the far bearing (sF): the far one takes
     * F (s1 - sw) / (s1 - sF), the rest goes on the hub at s1. Without one the shaft hangs
     * from the hub, so the hub takes F and its moment. In the box the shaft turns in idler
     * d's bore the other way, so that bearing rubs at twice the output's speed: its
     * friction counts twice on the output. */
    const PR = H.pulley && H.pulley.ok ? H.pulley : null, sb = shafts.b;
    let wire = null;
    if (PR && sb) {
      const wd = p.pulley.wire > 0 ? p.pulley.wire : 1, r = sb.rOut + wd / 2, F = Tout / (r * mm), Bb = bossOf("b"), s1 = Bb.s1, sw = PR.wireAt;
      const sF = PR.far.bearing ? -(PR.far.s0 + PR.far.s1) / 2 : null, farShare = sF !== null ? (s1 - sw) / (s1 - sF) : 0;
      const ways = [];
      for (const o of PR.openings) ways.push(o.dir, o.dir.map(x => -x));
      wire = {F, r, d: wd, sw, s1, sF, farShare, ways, Ffar: farShare * F};
    }
    /* bearing loads and friction torque (N*m) on gear k for output tooth force Ft (N); way:
     * the wire's pull on the output shaft (unit, 3D), or null */
    function bearingsAt(k, Ft, way) {
      const g = G[k], B = bossOf(k), ms = matesOf(k), uDir = dirTo(k, ms[0].mate), loads = [];
      for (const {mate, share} of ms) {
        const sgn = dirTo(k, mate)[0] * uDir[0] + dirTo(k, mate)[2] * uDir[2] > 0 ? 1 : -1, F = share * Ft;
        loads.push({s: g.hMid * mm, ru: sgn * g.rMid * mm, Fu: -sgn * F * Math.tan(ALPHA) * Math.cos(g.delta), Fv: sgn * F, Fs: F * Math.tan(ALPHA) * Math.sin(g.delta)});
      }
      let farTorque = 0;
      if (way && wire) {
        const near = wire.F * (1 - wire.farShare), along = way[0] * uDir[0] + way[2] * uDir[2];
        loads.push({s: (wire.sF !== null ? wire.s1 : wire.sw) * mm, Fu: near * along, Fv: near * way[1], Fs: 0});
        if (wire.Ffar > 0) farTorque = (PR.far.kind === "idler" ? 2 : 1) * SB.journalTorque(mu, wire.Ffar, 2 * PR.far.bore * mm);
      }
      const r = SB.reactions(loads, B.s1 * mm, B.s2 * mm), d = 2 * B.bore * mm, lw = B.land * mm;
      const journal = SB.journalTorque(mu, r.r1, d) + SB.journalTorque(mu, r.r2, d) + farTorque, thrust = SB.thrustTorque(mu, r.axial, B.thrustRi * mm, B.thrustRo * mm);
      const wind = w[k] > 0 ? GL.windage(w[k], g.rTip * mm) / w[k] : 0;
      return {r, press: SB.pressure(Math.max(r.r1, r.r2), d, lw), thrustPress: SB.thrustPressure(r.axial, B.thrustRi * mm, B.thrustRo * mm),
              journal, thrust, wind, torque: journal + thrust + wind, loads, way};
    }
    /* the output with the wire: its worst way */
    function bearingsOf(k, Ft) {
      if (k !== "b" || !wire) return bearingsAt(k, Ft, null);
      let worst = null;
      for (const way of wire.ways) { const b = bearingsAt(k, Ft, way); if (!worst || Math.max(b.r.r1, b.r.r2) > Math.max(worst.r.r1, worst.r.r2)) worst = b; }
      return worst || bearingsAt(k, Ft, null);
    }
    /* output tooth force: the output torque plus the output's own friction (which grows
     * with the force a little), to convergence; then every bearing at that force */
    const forceOf = () => {
      let F = Tout / (gb.rMid * mm);
      for (let pass = 0; pass < 30; pass++) {
        const next = (Tout + bearingsOf("b", F).torque) / (gb.rMid * mm);
        if (Math.abs(next - F) <= 1e-13 * Math.max(1, F)) { F = next; break; }
        F = next;
      }
      return F;
    };
    const allowB = gear.bendAllow;
    let Ft = forceOf();
    const brg = {};
    for (const k of Object.keys(G)) brg[k] = bearingsOf(k, Ft);
    /* boss walls: the hub's larger bearing reaction R pushes on half the bore and pulls
     * the boss apart across its two sides: hoop stress R / (2 t land), so t = target R /
     * (2 land allow); where that is over 2 smallest walls, the box is laid out again */
    const hoopWall = k => target * Math.max(brg[k].r.r1, brg[k].r.r2) / (2 * bossOf(k).land * mm * allowB) / mm;
    const need = {};
    for (const k of Object.keys(G)) if (hoopWall(k) > bossOf(k).rbo - bossOf(k).bore + 1e-9) need[k] = Math.ceil(100 * hoopWall(k)) / 100;
    /* the pair's far end boss: the wire's far share on its land */
    const farB = PR && PR.far.kind === "boss" ? PR.far.boss : null, farWall = farB && wire ? target * wire.Ffar / (2 * farB.land * mm * allowB) / mm : 0;
    if (farB && farWall > farB.rbo - farB.bore + 1e-9) need.far = Math.ceil(100 * farWall) / 100;
    if (Object.keys(need).length) {
      H = layoutOf(need); Ft = forceOf();
      for (const k of Object.keys(G)) brg[k] = bearingsOf(k, Ft);
    }
    /* efficiency at the even split (box), driver force = driven force / eta per mesh */
    const ra = ga.rMid * mm, rb = gb.rMid * mm;
    let Fa;
    if (!box) Fa = Ft / eta;
    else {
      const half = 0.5 * Ft, Fcb = half / eta, Fdc = Fcb / eta + brg.c.torque / (eta * ra), Fad = (Fdc * rb + brg.d.torque) / (eta * rb);
      Fa = half / eta + Fad;
    }
    let torqueIn = Fa * ra + brg.a.torque, effForward = Tout > 0 ? Tout / (torqueIn * ratio) : (box ? 0.5 * eta + 0.5 * Math.pow(eta, 3) : eta);
    const meshEff = box ? 0.5 * eta + 0.5 * Math.pow(eta, 3) : eta;

    /* teeth: the busiest mesh (Ft x its share), at the mid face of the virtual gears */
    const v = win * ra, Kv = GL.speedFactor(v), Fbusy = Ft * (box ? Math.max(sDir, sOther) : 1);
    const tq = {Ft: Fbusy, Kv, b: p.b * mm, m: ga.mMid * mm, z1: ga.zv, z2: gb.zv, mat1: gear, mat2: gear, nearTip: p.nearTip !== false};
    const main = GP.toothChecks(Object.assign({}, tq, {names: ["Input", "Output"], mesh: "Input / output"}));
    checks.push(...main.checks); flags.push(...main.flags);
    if (box) {
      const idle = GP.toothChecks(Object.assign({}, tq, {names: ["Idler c", "Idler d"], mesh: "Idler c / idler d", reversed: [true, true]}));
      checks.push(...idle.checks.filter(c => c.kind === "bend"));
    }
    checks.push(...GP.madeChecks(made, ["Input", "Output"], "Input / output", target));
    /* output sleeve: its core bends the output's teeth harder, the input's flank meets the
     * shell (not rigid teeth), and its squeeze and rubbing are paid at the input */
    let sleeve = null;
    if (p.sleeve && p.sleeve.mat && p.sleeve.t > 0) {
      sleeve = sleeveOf(p.sleeve, {ga, gb, Fbusy, Kv, b: p.b, eta, v, wOut: w.b, nMesh: box ? 2 : 1, FtEven: box ? 0.5 * Ft : Ft, mate: gear, make: p.make});
      const bend = checks.find(c => c.kind === "bend" && c.name === "Input / output mesh: output bending"), f = sleeve.core.factor;
      if (bend) { bend.stress *= f; bend.sf = bend.allow / bend.stress; bend.core = f; }
      const surface = checks.findIndex(c => c.kind === "contact" && c.name === "Input / output mesh: surface");
      if (surface >= 0) checks.splice(surface, 1);
      checks.push({name: "Input flank on the output sleeve", kind: "contact", stress: sleeve.peak, allow: gear.contactAllow, sf: gear.contactAllow / sleeve.peak, exp: 1.25, Kv, sleeve: true});
      checks.push({name: "Output sleeve squeeze", kind: "sleeve", stress: sleeve.strain, allow: sleeve.mat.strainLim, sf: sleeve.limit > 0 ? sleeve.limit / sleeve.Wd : 0, exp: 1});
      if (win > 0) {
        torqueIn += (sleeve.hysW + sleeve.dragW) / win;
        if (Tout > 0) effForward = Tout / (torqueIn * ratio);
      }
    }
    /* hubs in their bosses; grows: the shaft whose hub a bigger shaft widens */
    const shaftKey = k => (k === "c" ? "a" : k === "d" ? "b" : k);
    const gearOnlyB = wire ? bearingsAt("b", Ft, null) : null;
    for (const k of Object.keys(G)) {
      const b = k === "b" && gearOnlyB ? gearOnlyB : brg[k], nm = cap(NAMES[k]), B = bossOf(k);
      /* an idler's two meshes push from opposite sides: no load, no check */
      if (b.press > 0) checks.push({name: nm + " hub in its boss: bearing pressure", kind: "bearing", stress: b.press, allow: allowB, sf: allowB / b.press, exp: 1, grows: shaftKey(k)});
      const R = Math.max(b.r.r1, b.r.r2), hoop = R > 0 ? R / (2 * (B.rbo - B.bore) * mm * B.land * mm) : 0;
      if (hoop > 0) checks.push({name: nm + " boss wall: hub push", kind: "boss", stress: hoop, allow: allowB, sf: allowB / hoop, exp: 1});
      if (b.thrustPress > 0) checks.push({name: nm + " back face on its boss: thrust", kind: "thrust", stress: b.thrustPress, allow: allowB, sf: allowB / b.thrustPress, exp: 1});
      if (isFinite(B.room)) checks.push({name: nm + " boss clears the " + B.nearest + " gear", kind: "fit", stress: 1, allow: B.room, sf: target * B.room, exp: 1});
    }
    /* pulley: the output hub with the wire, the far bearing, and the shaft bent across
     * the room (steel; its inner radius; at the tie hole, less the hole: netModulus). The
     * checks a bigger output shaft eases carry grows "b". The tie hole (wire + 0.4 mm) counts whether it is cut in the shaft's
     * solid (p.pulley.tie) or left for the maker to drill. None is sized: the module does
     * not move the wire. */
    let pulley = null;
    if (PR) {
      pulley = {room: PR, wire, far: PR.far, tie: 0, cut: !!p.pulley.tie};
      if (wire) {
        const bw = brg.b, dS = 2 * sb.rRoot * mm, Z = netModulus(dS, 0);
        const tie = wire.d + 0.4, Zt = netModulus(dS, tie * mm);
        checks.push({name: "Output hub with the wire: bearing pressure", kind: "pulley", stress: bw.press, allow: allowB, sf: allowB / bw.press, exp: 1, grows: "b"});
        let M, Zat, where;
        if (wire.sF !== null) {
          const L1 = wire.s1 - wire.sw, L2 = wire.sw - wire.sF;
          M = wire.F * L1 * L2 / (L1 + L2) * mm; Zat = tie ? Zt : Z; where = tie ? "at the tie hole" : "at the wire";
          const fp = SB.pressure(wire.Ffar, 2 * PR.far.bore * mm, PR.far.land * mm);
          checks.push({name: "Far end bearing: pressure", kind: "pulley", stress: fp, allow: allowB, sf: allowB / fp, exp: 1, grows: "b"});
          const fb = PR.far.boss, hoopFar = fb ? wire.Ffar / (2 * (fb.rbo - fb.bore) * mm * fb.land * mm) : 0;
          if (hoopFar > 0) checks.push({name: "Far end boss wall: wire push", kind: "boss", stress: hoopFar, allow: allowB, sf: allowB / hoopFar, exp: 1});
          pulley.farPress = fp;
        } else { M = wire.F * Math.max(0, wire.s1 - wire.sw) * mm; Zat = Z; where = "at the hub"; }
        const sig = Zat > 0 ? M / Zat : Infinity, sf = sig > 0 ? SC.STEEL_YIELD / sig : Infinity;
        checks.push({name: "Output shaft bending " + where, kind: "pulley", stress: sig, allow: SC.STEEL_YIELD, sf, exp: 1, grows: "b"});
        if (tie >= 2 * sb.rRoot) flags.push("Tie hole " + (+tie.toFixed(2)) + " mm is as wide as the shaft's " + (+(2 * sb.rRoot).toFixed(2)) + " mm core: it cuts the shaft in two. A thinner wire or a bigger shaft.");
        else if (tie >= sb.rRoot) flags.push("Tie hole " + (+tie.toFixed(2)) + " mm is half the shaft or more: a thinner wire or a bigger shaft.");
        if (PR.length < 3 * wire.d) flags.push("Pulley room " + (+PR.length.toFixed(2)) + " mm along the shaft: under 3 wire widths.");
        Object.assign(pulley, {tie, M, bendSf: sf});
      }
    }
    /* shafts: hold in their hubs, and fit the gears: the bore through the inner end
     * keeps a smallest wall, and the back face reaches 2 smallest walls past the boss's
     * bore, so it has a thrust face */
    for (const k of ["a", "b"]) {
      const s = shafts[k];
      if (!s) continue;
      const g = G[k], room = Math.min((g.k * g.rc - wallMin) / s.rOut, g.rc / (bossOf(k).bore + 2 * wallMin));
      checks.push({name: cap(NAMES[k]) + " shaft: fits its gear", kind: "fit", stress: 1, allow: room, sf: target * room, exp: 1});
      checks.push({name: cap(NAMES[k]) + " shaft " + s.name + " " + (+s.size.toFixed(2)) + " mm in its hub", kind: "shaft", stress: 1, allow: s.sf, sf: s.sf, exp: 1});
    }
    /* heat: each gear's mesh losses at its tooth roots (VDI 2736), plus the housing */
    /* each mesh's loss (W): its driver's force x (1 - eta) x the pitch speed, at the even split */
    const meshLoss = {ab: 0, ad: 0, dc: 0, cb: 0};
    if (win > 0) for (const key of Object.keys(meshShare)) meshLoss[key] = (box ? 0.5 : 1) * Ft / eta * (1 - eta) * v;
    const meshW = Object.values(meshLoss).reduce((s, x) => s + x, 0);
    const lossW = Math.max(0, torqueIn * win - Tout * w.b), heat = [];
    let housingRise = 0;
    if (mu > 0 && win > 0) {
      const amb = p.ambient === undefined ? 25 : p.ambient, lim = p.heatLimit === undefined ? Infinity : p.heatLimit, allow = lim - amb, h = p.housingH || 0;
      const areaM2 = H.area * mm * mm;
      if (h > 0 && lossW > 0) {
        housingRise = lossW / (h * areaM2);
        checks.push({name: "Housing heat", kind: "heat", stress: housingRise, allow, sf: allow / housingRise, temp: amb + housingRise, limit: lim, ambient: amb});
      }
      const cool = g => 1 / GL.rootTempRise(1, p.b, g.zv, v, g.mMid);
      for (const k of Object.keys(G)) {
        const P = geo.meshes.filter(([x, y]) => x === k || y === k).reduce((s, [x, y]) => s + meshLoss[x + y], 0);
        const n = matesOf(k).length, rise = P > 0 ? P / (n * cool(G[k])) : 0;
        if (!(rise > 0)) continue;
        const tot = rise + housingRise;
        heat.push({gear: cap(NAMES[k]), rise: tot, temp: amb + tot});
        checks.push({name: cap(NAMES[k]) + " tooth root heat", kind: "heat", stress: tot, allow, sf: allow / tot, temp: amb + tot, limit: lim, ambient: amb});
        /* the sleeve sits on the output's teeth: their heat plus its own hysteresis, against its softening */
        if (k === "b" && sleeve) {
          const st = tot + sleeve.hysW / (n * cool(gb)), sa = sleeve.mat.heat - amb;
          checks.push({name: "Output sleeve heat (" + sleeve.mat.name + ")", kind: "heat", stress: st, allow: sa, sf: sa / st, temp: amb + st, limit: sleeve.mat.heat, ambient: amb, sized: true});
        }
      }
    }
    for (const pr of sh.problems) flags.push(pr.text + ".");
    /* what the hubs push across the split, either turning direction: the screws' load */
    let up = 0, down = 0;
    for (const k of Object.keys(G)) for (const R of [brg[k].r.R1, brg[k].r.R2]) { const f = -R[1]; if (f > 0) up += f; else down -= f; }
    /* and the far bearing's share of a wire pulling up or down */
    if (wire) { const fy = wire.Ffar * Math.max(0, ...wire.ways.map(v => Math.abs(v[1]))); up += fy; down += fy; }
    let worst = null; for (const c of checks) if (!worst || c.sf < worst.sf) worst = c;
    return {p, geo, gears: G, shift: sh, made, eta, meshEff, ratio, Ft, Ks, share, checks, flags, worst, layout: H, bearings: brg, shafts,
            torqueIn, torqueOut: Tout, Fsep: Math.max(up, down), pulley, sleeve, lossW, meshW, heat, housingRise,
            eff: {forward: effForward, mesh: meshEff}, diameterIn: 2 * ga.rTip, diameterOut: 2 * gb.rTip, volume: H.volume,
            size: {width: H.width, depth: H.depth, height: H.height}, phases: phases(geo)};
  }

  /* Box load sharing. The two paths, a -> b (one mesh) and a -> d -> c -> b (three),
   * carry the same normal force through each of their meshes (a = c and b = d in size), so
   * each path is its meshes' compliances in series. Both end at the output, so
   * F1 C1 = F2 C2 +- e, F1 + F2 = W: e the loop error (print or cut error round the four
   * meshes, which one path closes first), W the normal force at the output. A path that
   * would pull goes slack (backlash). Ks = the busier path's force over W / 2.
   * A rigid mesh: c_gamma = 20 N / (mm um) for steel, the usual mean mesh stiffness per
   * face width (ISO 6336-1), scaled by E / 206 GPa for other materials (an approximation:
   * a plastic tooth is near steel's shape). A sleeved mesh adds the sleeve's squeeze
   * beyond its preload per newton (lib/sleeve.js), at that path's load. c: {Ft (N), E (Pa),
   * b (mm), loopError (mm), sleeve (sleeveOf's result or null, on the output)} */
  const MESH_STIFFNESS = 20e9, STEEL_E = 206e9, LOOP_ERROR_MM = {print: 0.05, cnc: 0.01};
  const loopErrorOf = make => (make && make.method === "cnc" ? LOOP_ERROR_MM.cnc : LOOP_ERROR_MM.print);
  function boxShare(c) {
    const mm = 1e-3, W = c.Ft / Math.cos(ALPHA), e = Math.max(0, c.loopError || 0) * mm;
    if (!(W > 0)) return {Ks: e > 0 ? 2 : 1, given: false, loopError: c.loopError, direct: 0.5};
    const rigid = 1 / (MESH_STIFFNESS * (c.E > 0 ? c.E : 2e9) / STEEL_E * c.b * mm);
    const s = c.sleeve, q = s ? SL.mesh({h: s.t * mm, mat: s.mat, R: s.R, L: c.b * mm, d0: s.preload * mm}) : null;
    const give = F => (q && F > 0 ? Math.max(0, q.at(F).drive - s.preload * mm) / F : 0);   /* m/N */
    let worst = null;
    for (const sign of [1, -1]) {
      let F1 = W / 2;
      for (let i = 0; i < 60; i++) {
        const C1 = rigid + give(F1), C2 = 3 * rigid + give(W - F1);
        const next = Math.min(W, Math.max(0, (W * C2 + sign * e) / (C1 + C2)));
        if (Math.abs(next - F1) < 1e-9 * W) { F1 = next; break; }
        F1 = (F1 + next) / 2;
      }
      const busy = Math.max(F1, W - F1);
      if (!worst || busy > worst.busy) worst = {busy, direct: F1 / W};
    }
    return {Ks: Math.min(2, Math.max(1, worst.busy / (W / 2))), given: false, loopError: c.loopError, direct: worst.direct, rigid, sleeveGive: give(worst.busy)};
  }

  /* Output sleeve (lib/sleeve.js has the contact law and its sources; the split ring's
   * planet sleeves work the same way). s: {mat (resolved), t: shell (mm), preload: squeeze
   * per flank (mm, 0 or missing = auto), tol: print error (mm), lip (mm, 0 = none)}. The
   * output is the slow, high torque side, where a shell's rubbing and heat cost least.
   * Rated at the mid face on the virtual gears: contact radius 1/R = 1/(r_out sin a) +
   * 1/(r_in sin a), r the virtual pitch radii, a = 20 deg (the shifts are opposite).
   * Each of the output's meshes (the pair's one, the box's two) is rated at the busiest
   * mesh's load. Auto preload: the least squeeze that keeps both flanks touching at that
   * load x Kv. Losses at the even split, per mesh: hysteresis, (1 - rebound) of each
   * squeeze cycle, one per output tooth pass; and the back flank's force rubbing.
   * Core: the tooth less t - d0 on each flank (as made), so Lewis bending goes as
   * (s_b / s_core)^2 at the base circle (mid face); it must stay above 0 at the inner end
   * too, where the teeth are smallest. Lip: the shell runs on over the back face, from
   * the root down by lip mm (2 t at least), in a recess t deep so the back face stays
   * flat; the core's teeth are t shorter at the back (bending x b / (b - t)), and the
   * boss's thrust bears only inside the lip (bevel_housing.js). */
  const SLEEVE_TOL_MM = 0.05, SLEEVE_NOZZLE_MM = 0.4;
  const lipOf = s => (s.lip > 0 ? Math.max(s.lip, 2 * s.t) : 0);
  function sleeveOf(s, c) {
    const mm = 1e-3, mat = s.mat, h = s.t * mm, L = c.b * mm, tol = (s.tol >= 0 ? s.tol : SLEEVE_TOL_MM) * mm, problems = [];
    const rv = g => g.mMid * g.zv / 2 * mm, R = 1 / (1 / (rv(c.gb) * Math.sin(ALPHA)) + 1 / (rv(c.ga) * Math.sin(ALPHA)));
    const W = c.Fbusy / Math.cos(ALPHA), Wd = W * c.Kv, auto = !(s.preload > 0);
    const d0 = auto ? SL.crossing(x => L * SL.lineLoad(2 * x, h, mat, R) - Wd, 0, h / 2, 1e-12 * h) : s.preload * mm;
    const q = SL.mesh({h, mat, R, L, d0}), at = q.at(Wd), tight = SL.mesh({h, mat, R, L, d0: d0 + tol});
    const at0 = q.at(c.FtEven / Math.cos(ALPHA)), rate = c.wOut * c.gb.z / (2 * Math.PI), loss = 1 - mat.rebound;
    const hysW = c.nMesh * rate * loss * (q.energy(at0.drive) + q.energy(at0.back));
    const dragW = c.nMesh * (1 - c.eta) * 2 * q.F(at0.back) * Math.cos(ALPHA) * c.v;
    const sbOf = mod => mod * c.gb.zv * Math.cos(ALPHA) * ((Math.PI / 2 + 2 * c.gb.x * Math.tan(ALPHA)) / c.gb.zv + PS.inv(ALPHA));
    const thin = 2 * (s.t - d0 / mm), sb = sbOf(c.gb.mMid), sc = sb - thin, scIn = sbOf(c.gb.mInner) - thin;
    const lip = lipOf(s), face = lip ? c.b - s.t : c.b, ok = sc > 0 && scIn > 0 && face > 0;
    const factor = ok ? Math.pow(sb / sc, 2) * c.b / face : Infinity, tightPeak = tight.peak(tight.at(Wd).drive);
    const fmm = v => (+v.toFixed(3)) + " mm";
    const nozzle = c.make && c.make.method === "print" && c.make.tool > 0 ? c.make.tool : SLEEVE_NOZZLE_MM;
    if (!mat.cast && s.t < nozzle - 1e-9) problems.push("Sleeve " + fmm(s.t) + " is thinner than one " + fmm(nozzle) + " nozzle line: print it thicker or cast it.");
    if (d0 / h > mat.strainLim) problems.push("Preload " + fmm(d0 / mm) + " squeezes the " + fmm(s.t) + " sleeve past its " + Math.round(100 * mat.strainLim) + "% limit: a thicker sleeve or less preload.");
    if (tightPeak > c.mate.contactAllow) problems.push("A " + fmm(tol / mm) + " print error can squeeze the sleeve to " + fmm(d0 / mm + tol / mm) + ": input flank pressure " + (tightPeak / 1e6).toFixed(0) + " MPa, over its " + (c.mate.contactAllow / 1e6).toFixed(0) + " MPa. A softer or thicker sleeve.");
    if (!ok) problems.push("No core left under a " + fmm(s.t) + " sleeve at the output's inner end: a thinner sleeve or a bigger module.");
    return {mat, t: s.t, preload: d0 / mm, auto, tol: tol / mm, lip, R, W, Wd, Fp: q.Fp, lift: q.lift, limit: q.limit, strain: at.drive / h, drive: at.drive / mm, back: at.back / mm,
            peak: q.peak(at.drive), tightPeak, hysW, dragW, core: {sb, sc, scIn, face, factor}, problems};
  }

  /* for chaining later (a general solver): what this stage takes and gives */
  function stageOf(r) {
    const rpm = r.p.rpm || 0;
    return {type: "bevel", ratio: r.ratio, angle: r.p.angle, box: !!r.p.box, inputRpm: rpm, outputRpm: rpm / r.ratio, torqueIn: r.torqueIn, torqueOut: r.torqueOut,
            efficiency: r.eff.forward, diameterIn: r.diameterIn, diameterOut: r.diameterOut, size: r.size};
  }

  /* what a module can fix: teeth, the tool, the hubs' bearings and the shafts' fit */
  const SIZED = ["bend", "contact", "made", "bearing", "thrust", "fit", "sleeve"];
  const sizeGate = c => SIZED.includes(c.kind) || !!c.sized;
  const minSf = SZ.minSf;
  /* auto wall: two smallest walls, 1.2 mm at least, 1.5 modules up to 3 mm */
  const wallOf = (m, p) => Math.ceil(100 * Math.max(1.2, 2 * MT.smallestWallOf(p), Math.min(3, 1.5 * m)) - 1e-9) / 100;
  const coneDistance = (p, m) => m * p.zIn / (2 * Math.sin(coneAngles(p.zIn, p.zOut, p.angle)[0]));
  /* Sizing: lock = {m, b, t}. Unlocked module: the smallest (0.001 mm steps) whose sized
   * checks reach the target, at or above p.minModule. Unlocked face: p.faceFrac (else
   * FACE_AUTO) x the cone distance, 0.01 mm steps. Unlocked wall: wallOf. */
  function size(p, lock, target) {
    lock = lock || {}; target = target || p.target || 1.5;
    const f = p.faceFrac > 0 ? p.faceFrac : FACE_AUTO, mFloor = p.minModule > 0 ? p.minModule : 0.1;
    const params = mod => Object.assign({}, p, {m: mod, b: lock.b ? p.b : Math.floor(100 * f * coneDistance(p, mod) + 1e-9) / 100, t: lock.t ? p.t : wallOf(mod, p)});
    const gate = p.gate || sizeGate, ok = mod => minSf(analyse(params(mod)), gate) >= target;
    let mod = p.m;
    if (!lock.m) {
      let lo = mFloor, hi = Math.max(mFloor, 1);
      if (ok(lo)) hi = lo;
      else {
        for (let i = 0; i < 40 && !ok(hi); i++) { lo = hi; hi *= 1.5; }
        for (let i = 0; i < 22 && hi - lo > 5e-4; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
      }
      mod = Math.ceil(hi * 1000 - 1e-9) / 1000;
    }
    const q = params(mod), result = analyse(q);
    return {params: q, result, ok: minSf(result, gate) >= target - 1e-9};
  }

  /* Auto design, as the planetary page's: shifts (when p.autoShift) tried in a spread,
   * each with its own tool floor (bigger shifts sharpen the pinion's tips), sized and
   * compared on driven efficiency; within EFF_BAND of the best, the smallest box
   * (lib/sizing.js). An unlocked face is then searched from FACE_MIN to FACE_MAX of the
   * cone distance, no list (lib/sizing.js searchSize), at two smallest walls or more.
   * p.maxIn, p.maxOut: largest gear outer diameters (mm, 0 = none). Returns size()'s
   * result plus tried. */
  const FLOORS = new Map();
  function toolFloor(p, x1, faceFrac) {
    const mk = p.make || {}, method = mk.method === "print" ? "print" : "cnc";
    if (!(mk.tool > 0) || (mk.method !== "print" && mk.method !== "cnc" && mk.method !== "print+cnc")) return 0;
    const [d1, d2] = coneAngles(p.zIn, p.zOut, p.angle), zv1 = p.zIn / Math.cos(d1), zv2 = p.zOut / Math.cos(d2);
    const key = [zv1, zv2, x1, mk.method, mk.tool].join();
    if (!FLOORS.has(key)) FLOORS.set(key, GP.smallestModule(zv1, zv2, GP.shiftSet(zv1, zv2, x1, -x1), method, mk.tool));
    return FLOORS.get(key) / (1 - faceFrac);   /* the floor holds at the inner end */
  }
  const fitsOf = p => c => (!(p.maxIn > 0) || c.result.diameterIn <= p.maxIn + 1e-6) && (!(p.maxOut > 0) || c.result.diameterOut <= p.maxOut + 1e-6);
  function autoDesign(p, lock, target) {
    lock = lock || {}; target = target || p.target || 1.5;
    const [d1, d2] = coneAngles(p.zIn, p.zOut, p.angle), zv1 = p.zIn / Math.cos(d1), zv2 = p.zOut / Math.cos(d2);
    const sizeAt = (x1, f) => Object.assign(size(Object.assign({}, p, {x1, faceFrac: f, minModule: Math.max(p.minModule || 0, toolFloor(p, x1, lock.b ? FACE_AUTO : f))}), lock, target), {x1, faceFrac: f});
    let shifts = [+p.x1 || 0];
    if (p.autoShift) {
      const all = GP.validShifts(zv1, zv2, p.mu, true);
      const byEff = all.slice().sort((u, w) => w.eta - u.eta), byLeast = all.slice().sort((u, w) => u.sum - w.sum);
      const seen = new Set();
      shifts = [];
      for (const c of byEff.slice(0, 3).concat(byLeast.slice(0, 2), byEff.filter((c, i) => i % 3 === 0))) if (!seen.has(c.x1)) { seen.add(c.x1); shifts.push(c.x1); }
      if (!shifts.length) shifts = [0];
    }
    const fits = fitsOf(p), vol = r => r.volume, cands = shifts.map(x => sizeAt(x, FACE_AUTO));
    let best = SZ.pick(cands, fits, vol, vol);
    if (!lock.b) {
      const thinnest = 2 * MT.smallestWallOf(p), fitsFace = c => fits(c) && c.params.b >= thinnest - 1e-9;
      best = SZ.searchSize(f => sizeAt(best.x1, f), FACE_MIN, FACE_MAX, c => SZ.pick(c, fitsFace, vol, vol), [best]);
    }
    best.tried = cands.length;
    best.effBand = SZ.EFF_BAND;
    return best;
  }

  /* Search: every input and output tooth count in lo..hi (input fixed when q.zIn > 0),
   * ratio z_out / z_in. q: {target, angle, box, lo, hi, zIn, w, mu, count, make, maxIn,
   * maxOut}. With a tool, each pair's smallest outer module is estimated from its smaller
   * virtual gear (the inner end sets it), and pairs whose gears cannot fit the max
   * diameters at that module are left out. Ranked as the planetary search: (1 - w) x %
   * off + w x % lost, eff% at the best opposite shift. */
  const WITHIN = 0.02;
  const PER_TEETH = new Map();
  function floorOfTeeth(method, tool, zv) {
    const z = Math.round(zv * 2) / 2, key = method + "," + z;
    if (!PER_TEETH.has(key)) {
      let best = Infinity;
      for (const c of GP.leastShifts(z, z, true, 2)) best = Math.min(best, GP.smallestModule(z, z, GP.shiftSet(z, z, c.x1, c.x2), method, 1));
      PER_TEETH.set(key, best);
    }
    return PER_TEETH.get(key) * tool;
  }
  function search(q) {
    const lo = Math.max(5, q.lo || 10), hi = Math.max(lo, q.hi || 60), w = q.w > 0 ? Math.min(1, q.w) : 0, target = Math.abs(q.target);
    const mu = q.mu > 0 ? q.mu : 0.04, mk = q.make || {}, tool = mk.tool > 0 ? mk.tool : 0, method = mk.method === "print" ? "print" : "cnc";
    const angle = q.angle || 90, box = !!q.box;
    let out = [], checked = 0, tooBig = 0;
    if (box && !isBoxAngle(angle)) return Object.assign([], {checked, tooBig, boxAngle: true});
    for (let zi = lo; zi <= hi; zi++) {
      if (q.zIn > 0 && zi !== q.zIn) continue;
      for (let zo = lo; zo <= hi; zo++) {
        const r = ratioOf(zi, zo), off = Math.abs(r - target) / target;
        checked++;
        if (w > 0 && off > WITHIN) continue;
        const [d1, d2] = coneAngles(zi, zo, angle);
        if (!(d2 > 0) || d2 / DEG > DELTA_MAX || d1 / DEG > DELTA_MAX) continue;
        const zv1 = zi / Math.cos(d1), zv2 = zo / Math.cos(d2);
        const floor = tool ? floorOfTeeth(method, tool, Math.min(zv1, zv2)) / (1 - FACE_AUTO) : 0;
        if (!isFinite(floor)) continue;
        const dIn = floor * (zi + 2 * Math.cos(d1)), dOut = floor * (zo + 2 * Math.cos(d2));
        if ((q.maxIn > 0 && dIn > q.maxIn) || (q.maxOut > 0 && dOut > q.maxOut)) { tooBig++; continue; }
        out.push({zIn: zi, zOut: zo, ratio: r, off, module: Math.ceil(1000 * floor - 1e-9) / 1000, dIn, dOut, zv1, zv2});
      }
    }
    const order = list => {
      const top = Math.max(...list.map(b => b.eff === undefined ? 0 : b.eff));
      for (const b of list) b.rank = (1 - w) * b.off + w * Math.max(0, top - (b.eff || 0) - SZ.EFF_BAND);
      return list.sort((a, b) => a.rank - b.rank || a.off - b.off || a.dOut - b.dOut || a.zIn - b.zIn);
    };
    const count = q.count > 0 ? q.count : 10;
    for (const b of out) { const s = GP.bestShift(b.zv1, b.zv2, mu, true), eta = s ? s.eta : 0; b.eff = box ? 0.5 * eta + 0.5 * Math.pow(eta, 3) : eta; b.x1 = s ? s.x1 : 0; }
    out = order(out).slice(0, count);
    return Object.assign(out, {checked, tooBig});
  }

  /* the page's sizing (moved here from bevel_page.js so a worker runs it): unlocked module,
   * face, wall and (with Best shift) shift settle to the most efficient design that passes,
   * within 0.5%, then the smallest box. p: the page's inputs; lock {m, h, t}: those held;
   * choice: the box screws {screw, insert, driver}. Up to four passes: the shafts sized with
   * the gears first (a bigger shaft can beat bigger gears), later ones keep them as minimums,
   * and the walls thicken to hold the screws. Returns {params, result, housing, shafts} */
  function designForPage(p0, lock, choice) {
    const p = Object.assign({}, p0), yieldPa = p.gearMat.bendAllow / MA.BEND_OF_YIELD;
    p.shafts = shaftsFor(p, yieldPa);
    let q = null, a = null, H = null, wall = null;
    /* (the bar: the first pass, with its shafts, takes about half the time) */
    const share = i => (i === 0 ? [0, 0.5] : [0.5 + (i - 1) / 6, 0.5 + i / 6]);
    for (let i = 0; i < 4; i++) {
      PR.at(share(i)[0]);
      let moved = false;
      const pi = wall ? Object.assign({}, p, {t: wall}) : p, lk = {m: lock.m, b: lock.h, t: lock.t || !!wall};
      const s = PR.part(share(i)[0], share(i)[1] - 0.05, () => (i === 0 ? designWithShafts(pi, lk, p.target, yieldPa) : autoDesign(pi, lk, p.target)));
      q = s.params; a = s.result;
      if (i === 0) { p.shaftIn = q.shaftIn; p.shaftOut = q.shaftOut; p.shafts = q.shafts; }
      /* shafts again for the torques the sized design really takes */
      const shafts = shaftsFor(Object.assign({}, q, {Tin: a.torqueIn, Tout: a.torqueOut}), yieldPa);
      if (shafts.a.size !== q.shafts.a.size || shafts.b.size !== q.shafts.b.size || shafts.a.kind !== q.shafts.a.kind || shafts.b.kind !== q.shafts.b.kind) {
        q = Object.assign({}, q, {shafts}); p.shafts = shafts; a = analyse(q); moved = true;
      }
      /* at this wall and module, any unlocked shaft whose own checks (hub bearing, the
       * wire's bend) still fail grows to the smallest that passes, and stays at least that */
      const grow = growShafts(q, yieldPa);
      if (grow.a || grow.b) {
        if (grow.a) p.shaftIn = Object.assign({}, p.shaftIn, {min: grow.a});
        if (grow.b) p.shaftOut = Object.assign({}, p.shaftOut, {min: grow.b});
        q = Object.assign({}, q, {shaftIn: p.shaftIn, shaftOut: p.shaftOut});
        q.shafts = shaftsFor(Object.assign({}, q, {Tin: a.torqueIn, Tout: a.torqueOut}), yieldPa); p.shafts = q.shafts; a = analyse(q); moved = true;
      }
      /* the box screws; the walls thicken to hold them and their driver holes, and the
       * gears are sized again at that wall (it moves the bearings a little) */
      H = BH.design(a.layout, a.Fsep, q.target, yieldPa, choice);
      /* new shafts can tip a check under the target: size the gears again round them */
      const settled = !moved || minSf(a, sizeGate) >= q.target - 1e-9;
      if ((lock.t || H.screws.wallNeeded <= q.t + 1e-9) && settled) break;
      if (!lock.t && H.screws.wallNeeded > q.t + 1e-9) wall = Math.ceil(100 * H.screws.wallNeeded - 1e-9) / 100;
    }
    return {params: q, result: a, housing: H, shafts: q.shafts};
  }
  const api = {DEG, ANGLE_MIN, ANGLE_MAX, DELTA_MAX, FACE_MAX, FACE_MIN, FACE_AUTO, BOX_ANGLE, NAMES, WITHIN, SIZED, isBoxAngle, axes, coneAngles, ratioOf, body, geometry, phases,
               netModulus, boxShare, loopErrorOf, MESH_STIFFNESS, LOOP_ERROR_MM, shaftsFor, growShafts, designWithShafts, analyse, sleeveOf, lipOf, SLEEVE_TOL_MM, stageOf, size, autoDesign, toolFloor, wallOf, coneDistance, search, minSf, sizeGate, designForPage};
  root.gbox = root.gbox || {};
  root.gbox.bevel = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
