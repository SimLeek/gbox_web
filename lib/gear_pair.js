/* One external mesh of two gears on their own shafts: the base every gear pair page uses.
 * Spur gears use it directly; a straight bevel pair uses it on its two virtual spur gears
 * (Tredgold: z / cos(cone angle), at the mid face module), the way ISO 10300 rates bevels.
 * Every formula is the shared one (profile_shift, gear_losses, gear_strength, made_shape,
 * make_tools); this file only puts them together for one mesh. No DOM.
 *
 * Shifts: x1, x2 in modules. A spur pair may shift both freely: the working angle follows
 * from (x1 + x2) / (z1 + z2) and the tips are shortened by the usual k (Niemann) when the
 * center distance grows less than the shifts. A bevel pair has no center distance to
 * hold, so it shifts x2 = -x1 (opposite): the working angle stays 20 deg and no tip is
 * shortened.
 *
 * Checks for one mesh, Ft the tangential tooth force (N) at the pitch radius of module m:
 *   bending, each gear: Lewis, sigma = Ft Kv / (b m Y); a gear whose teeth are bent one way
 *     by one mate and the other way by another (an idler) gets REVERSED_BEND of the allowable
 *   surface: Hertz, ISO 6336 form, on the two gears' pitch radii
 * as the planetary page's sun / planet mesh, so a spur pair here gives its numbers. */
(function (root) {
  "use strict";
  const U = root.gbox || {};
  const need = (file, name) => (typeof module !== "undefined" ? require("./" + file) : U[name]);
  const GS = need("gear_strength.js", "gearStrength"), GL = need("gear_losses.js", "gearLosses");
  const PS = need("profile_shift.js", "profileShift"), MS = need("made_shape.js", "madeShape"), MT = need("make_tools.js", "makeTools");
  const {MIN_CONTACT, MAX_SHIFT, MIN_TIP} = PS;

  /* one external mesh's shifts: working angle, center distance ratio, tip shortening,
   * contact ratio and problems (undercut, pointed tips, shift range, contact). names:
   * the two gears' names in the problems, default "Gear 1", "Gear 2" */
  function shiftSet(z1, z2, x1, x2, names) {
    x1 = +x1 || 0; x2 = +x2 || 0; names = names || ["Gear 1", "Gear 2"];
    const w = (x1 + x2) / (z1 + z2), aw = PS.workingAngle(w), cdRatio = Math.cos(PS.ALPHA) / Math.cos(aw);
    const kk = Math.max(0, (x1 + x2) - (z1 + z2) / 2 * (cdRatio - 1));
    const ha = [1 - kk, 1 - kk], x = [x1, x2], z = [z1, z2];
    const g = {x1, x2, aw, ha1: ha[0], ha2: ha[1]}, eps = GL.contactRatios(z1, z2, false, g).ea, problems = [];
    for (let i = 0; i < 2; i++) {
      const nm = names[i] + " (" + +z[i].toFixed(2) + " teeth)";
      if (x[i] < PS.undercutX(z[i]) - 1e-9) problems.push({kind: "undercut", text: nm + " is undercut at shift " + x[i].toFixed(2) + ": it needs " + PS.undercutX(z[i]).toFixed(2) + " or more"});
      const sa = PS.tipThickness(z[i], x[i], ha[i], false);
      if (sa < MIN_TIP) problems.push({kind: "tip", text: nm + ": teeth come to a point (tip " + sa.toFixed(2) + " modules thick, need " + MIN_TIP + ")"});
      if (Math.abs(x[i]) > MAX_SHIFT + 1e-9) problems.push({kind: "range", text: names[i] + " shift " + x[i].toFixed(2) + " is past " + MAX_SHIFT + " modules"});
    }
    if (eps < MIN_CONTACT) problems.push({kind: "contact", text: "Contact ratio " + eps.toFixed(2) + ", under " + MIN_CONTACT + ": teeth may lose contact"});
    return {x, aw, awDeg: aw * 180 / Math.PI, cdRatio, ha, g, eps, problems};
  }
  /* mesh efficiency, Ohlendorf (lib/gear_losses.js); g: shiftSet's g or a made one */
  const meshEta = (mu, z1, z2, g) => (mu > 0 ? GL.meshEfficiency(mu, z1, z2, false, g) : 1);
  /* the shifts tried: x1 0..1 in steps of 0.1, and x2 the same (free) or -x1 (opposite) */
  function shiftGrid(opposite) {
    const out = [];
    for (let a = 0; a <= 10; a++) {
      if (opposite) out.push([a / 10, -a / 10]);
      else for (let b = 0; b <= 10; b++) out.push([a / 10, b / 10]);
    }
    return out;
  }
  /* valid shifts (no problems), each with its mesh efficiency at friction mu (0.1 when
   * none is given, so a frictionless page still ranks them) */
  function validShifts(z1, z2, mu, opposite) {
    const m = mu > 0 ? mu : 0.1, out = [];
    for (const [x1, x2] of shiftGrid(opposite)) {
      const sh = shiftSet(z1, z2, x1, x2);
      if (!sh.problems.length) out.push({x1, x2, eta: meshEta(m, z1, z2, sh.g), sum: Math.abs(x1) + Math.abs(x2)});
    }
    return out;
  }
  /* best mesh efficiency; ties: the least shifted. null when no shift is valid */
  function bestShift(z1, z2, mu, opposite) {
    return validShifts(z1, z2, mu, opposite).reduce((u, c) => (!u || c.eta > u.eta + 1e-12 || (Math.abs(c.eta - u.eta) <= 1e-12 && c.sum < u.sum) ? c : u), null);
  }
  /* up to count valid shifts with the smallest totals */
  function leastShifts(z1, z2, opposite, count) {
    return validShifts(z1, z2, 0.1, opposite).sort((u, w) => u.sum - w.sum).slice(0, count || 3);
  }

  /* both gears as made (lib/made_shape.js), and the mesh's contact ratio as made; null
   * when no tool is given */
  function madeMesh(z1, z2, m, sh, make) {
    const method = make && make.method, tool = make && make.tool > 0 ? make.tool : 0;
    if (!tool || (method !== "print" && method !== "cnc")) return null;
    const gears = [0, 1].map(i => MS.gear([z1, z2][i], m, false, sh.x[i], sh.ha[i], method, tool));
    const z = [z1, z2], haOf = i => gears[i].tip / m - z[i] / 2 - sh.x[i], formOf = i => gears[i].form / m;
    const g = Object.assign({}, sh.g, {ha1: haOf(0), ha2: haOf(1), form1: formOf(0), form2: formOf(1)});
    return {method, tool, gears, g, cr: GL.contactRatios(z1, z2, false, g)};
  }
  /* largest nozzle and end mill (mm) the teeth at module m allow: the teeth stay whole
   * and keep the contact ratio (print), and neither tip runs into a filled root (CNC) */
  function toolLimits(z1, z2, m, sh, method0) {
    const made = (method, tool) => madeMesh(z1, z2, m, sh, {method, tool});
    const whole = q => !q.gears.some(G => G.gone);
    const meshes = q => whole(q) && q.cr.ea >= MIN_CONTACT;
    const clear = q => meshes(q) && !(q.cr.reach1 > 1) && !(q.cr.reach2 > 1);
    const largest = (method, ok) => {
      let lo = 0, hi = 4 * m;
      if (ok(made(method, hi))) return hi;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ok(made(method, mid))) lo = mid; else hi = mid; }
      return lo;
    };
    return {nozzle: largest("print", method0 === "print+cnc" ? whole : meshes), mill: largest("cnc", clear)};
  }
  /* smallest module (mm) a tool makes on these teeth: tool limits scale with the module */
  function smallestModule(z1, z2, sh, method, tool) {
    if (!(tool > 0)) return 0;
    const kind = MT.toolKind(method), per = toolLimits(z1, z2, 1, sh, method)[kind];
    return per > 0 ? tool / ((1 - MT.TOOL_MARGIN[kind]) * per) : Infinity;
  }

  /* Tooth checks for one mesh. q: {Ft (N), Kv, b (m), m (m), z1, z2, mat1, mat2, nearTip,
   * names: [gear 1, gear 2], mesh (the mesh's name), reversed: [bool, bool]}. Returns
   * {checks, flags}; each check {name, kind, stress, allow, sf, exp, Y, reversed, Kv}. */
  function toothChecks(q) {
    const checks = [], flags = [], F = q.Ft * (q.Kv || 1), names = q.names || ["Gear 1", "Gear 2"], mesh = q.mesh || names[0] + " / " + names[1];
    if (!(F > 0)) return {checks, flags};
    const z = [q.z1, q.z2], mats = [q.mat1, q.mat2 || q.mat1], rev = q.reversed || [false, false];
    for (let i = 0; i < 2; i++) {
      const y = GS.lewisY(z[i], false, q.nearTip !== false);
      if (y.extrapolated) flags.push(names[i] + " (" + +z[i].toFixed(2) + " teeth): below the Lewis table, bending is extrapolated");
      const s = GS.bendingStress(F, q.b, q.m, y.Y), allow = mats[i].bendAllow * (rev[i] ? GS.REVERSED_BEND : 1);
      checks.push({name: mesh + " mesh: " + names[i].toLowerCase() + " bending", kind: "bend", gear: i, stress: s, allow, sf: allow / s, exp: 1, Y: y.Y, reversed: !!rev[i], Kv: q.Kv || 1});
    }
    const s = GS.contactStress(F, q.b, q.m, q.z1, q.z2, false, mats[0], mats[1]), allow = Math.min(mats[0].contactAllow, mats[1].contactAllow);
    checks.push({name: mesh + " mesh: surface", kind: "contact", stress: s, allow, sf: allow / s, exp: 2, Kv: q.Kv || 1});
    return {checks, flags};
  }
  /* contact ratio and tip reach as made, as checks against the target (made: madeMesh) */
  function madeChecks(made, names, mesh, target) {
    if (!made) return [];
    const word = made.method === "print" ? "printed" : "milled", q = made.cr, out = [];
    out.push({name: mesh + " mesh: contact ratio as " + word, kind: "made", what: "contact", stress: MIN_CONTACT, allow: q.ea, sf: target * q.ea / MIN_CONTACT});
    if (q.reach2 > 0) out.push({name: mesh + " mesh: " + names[1].toLowerCase() + " tips vs " + word + " " + names[0].toLowerCase() + " roots", kind: "made", what: "reach", stress: q.reach2, allow: 1, sf: target / q.reach2});
    if (q.reach1 > 0) out.push({name: mesh + " mesh: " + names[0].toLowerCase() + " tips vs " + word + " " + names[1].toLowerCase() + " roots", kind: "made", what: "reach", stress: q.reach1, allow: 1, sf: target / q.reach1});
    return out;
  }
  /* spur forces (N) for torque T1 (N*m) on gear 1 of z1 teeth, module m (mm): tangential
   * at the working pitch radius, and the separating force */
  function spurForces(T1, z1, m, sh) {
    const r = m * z1 / 2 * sh.cdRatio * 1e-3, Ft = Math.abs(T1) / r;
    return {Ft, Fr: Ft * Math.tan(sh.aw), r};
  }

  const api = {shiftSet, meshEta, shiftGrid, validShifts, bestShift, leastShifts, madeMesh, toolLimits, smallestModule, toothChecks, madeChecks, spurForces};
  root.gbox = root.gbox || {};
  root.gbox.gearPair = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
