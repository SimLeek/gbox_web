/* Planetary only: one stage of sun, planets and ring, so three members (sun, ring,
 * carrier) and two meshes. Every formula comes from lib/; this file only wires them to
 * one stage. No DOM, so the page and the node tests use the same code.
 *
 * Kinematics (lib/epicyclic.js): w = wc + k*q with k = -P/S for the sun, P/R for the ring,
 * 0 for the carrier, R = S + 2P. Sun in, ring held, carrier out gives 1 + R/S.
 * Statics, losses and power flow: lib/epicyclic.js, as for the split ring.
 * Mesh force per planet: Ft = |T| / (N * r_pitch) * load sharing factor.
 *
 * Scope for now: any drive is worked out here, but the housing, 3D parts and STL files
 * are for sun in, ring held, carrier out only (planetary_housing.js). Other drives come
 * later; keeping to one keeps this first version small. The carrier is always two end
 * plates joined by a pin through each planet (no mid plate: one stage has no middle). */
(function (root) {
  "use strict";
  const U = root.gbox || {};
  const need = (file, name) => (typeof module !== "undefined" ? require("../lib/" + file) : U[name]);
  const GS = need("gear_strength.js", "gearStrength"), HS = need("housing.js", "housing"), GL = need("gear_losses.js", "gearLosses");
  const PS = need("profile_shift.js", "profileShift"), MS = need("made_shape.js", "madeShape"), CP = need("carrier_pins.js", "carrierPins");
  const EP = need("epicyclic.js", "epicyclic"), MT = need("make_tools.js", "makeTools"), SZ = need("sizing.js", "sizing");
  /* the green bar's progress (lib/progress.js); a page from before it still works without */
  const PR = need("progress.js", "progress") || {at() {}, step() {}, part: (f0, f1, fn) => fn()};
  const {CARRIER, plateThicknessOf, liningOf, linT, PIN_SIZES, NEEDLES, NEEDLE_MU, LIFE_H, rimFactor, bearingInteg, bearingLoads, AXLE_OF_PLANET_ROOT} = CP;
  const {MIN_CONTACT, MAX_SHIFT, MIN_TIP} = PS;
  const mm = 1e-3;

  /* planetary only: its three members and two meshes */
  const MEMBERS = ["s", "r", "c"], MESHED = ["s", "r"];
  const NAMES = {s: "sun", r: "ring", c: "carrier"};
  /* the one drive the housing and parts are built for (see the scope note above) */
  const HOUSED_DRIVE = {inp: "s", fix: "r", out: "c"};
  const isHousedDrive = d => !!d && d.inp === "s" && d.fix === "r" && d.out === "c";

  /* planetary only: one stage's speed equations */
  const ringOf = (S, P) => S + 2 * P;
  function kOf(S, P) { return {s: -P / S, r: P / ringOf(S, P), c: 0}; }
  /* input turns per output turn (negative: turns the other way) */
  const inOverOut = (k, d) => 1 / EP.ratioOf(k, d);
  /* every drive: three members in some order, one each */
  const DRIVES = [];
  for (const inp of MEMBERS) for (const fix of MEMBERS) for (const out of MEMBERS)
    if (inp !== fix && inp !== out && fix !== out) DRIVES.push({inp, fix, out});

  /* planetary only: two free shifts (sun, planet); the ring follows so both meshes keep one
   * center distance: x_r = x_s + 2 x_p (as the split ring's stage 1). Same limits as the
   * split ring (lib/profile_shift.js). */
  function shiftSet(S, P, xin, N) {
    xin = xin || {};
    const xs = +xin.s || 0, xp = +xin.p || 0, R = ringOf(S, P), w = (xs + xp) / (S + P);
    const aw = PS.workingAngle(w), cdRatio = Math.cos(PS.ALPHA) / Math.cos(aw);
    const x = {s: xs, p: xp, r: xs + 2 * xp};
    const kk = Math.max(0, (xs + xp) - (S + P) / 2 * (cdRatio - 1));
    const ha = {s: 1 - kk, p: 1 - kk, r: 1};
    const g = {s: {x1: x.s, x2: x.p, aw, ha1: ha.s, ha2: ha.p}, r: {x1: x.p, x2: x.r, aw, ha1: ha.p, ha2: 1}};
    const eps = {s: GL.contactRatios(S, P, false, g.s).ea, r: GL.contactRatios(P, R, true, g.r).ea};
    const problems = [], gears = [["Sun", S, "s", false], ["Planet", P, "p", false], ["Ring", R, "r", true]];
    for (const [nm, z, key, internal] of gears) {
      if (!internal && x[key] < PS.undercutX(z) - 1e-9)
        problems.push({kind: "undercut", text: nm + " (" + z + " teeth) is undercut at shift " + x[key].toFixed(2) + ": it needs " + PS.undercutX(z).toFixed(2) + " or more"});
      const sa = PS.tipThickness(z, x[key], ha[key], internal);
      if (sa < MIN_TIP) problems.push({kind: "tip", text: nm + " teeth come to a point (tip " + sa.toFixed(2) + " modules thick, need " + MIN_TIP + ")"});
      if (Math.abs(x[key]) > MAX_SHIFT + 1e-9) problems.push({kind: "range", text: nm + " shift " + x[key].toFixed(2) + " is past " + MAX_SHIFT + " modules"});
    }
    for (const [nm, key] of [["Sun / planet", "s"], ["Planet / ring", "r"]])
      if (eps[key] < MIN_CONTACT) problems.push({kind: "contact", text: nm + " contact ratio " + eps[key].toFixed(2) + ", under " + MIN_CONTACT + ": teeth may lose contact"});
    if (N >= 2 && (S + P) * cdRatio * Math.sin(Math.PI / N) <= P + 2 * (ha.p + x.p) + 0.25)
      problems.push({kind: "fit", text: "Planet tips under a quarter module apart"});
    return {x, aw, awDeg: aw * 180 / Math.PI, cdRatio, ha, g, eps, problems};
  }
  /* planetary only: its two meshes' efficiencies (lib/gear_losses.js) */
  function meshEtas(S, P, mu, sh) {
    if (!(mu > 0)) return {s: 1, r: 1};
    const g = (sh || shiftSet(S, P)).g;
    return {s: GL.meshEfficiency(mu, S, P, false, g.s), r: GL.meshEfficiency(mu, P, ringOf(S, P), true, g.r)};
  }
  /* planetary only: its two shifts, 0..1 in steps of 0.1, best driven efficiency (then
   * back-driven), as the split ring's search does with three */
  function bestShifts(S, P, d, mu, N) {
    const k = kOf(S, P), m = mu > 0 ? mu : 0.1, back = {inp: d.out, out: d.inp, fix: d.fix};
    let best = null;
    for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10; b++) {
      const x = {s: a / 10, p: b / 10}, sh = shiftSet(S, P, x, N);
      if (sh.problems.length) continue;
      const eta = meshEtas(S, P, m, sh), fw = EP.flow(k, d, eta, MESHED).eff, bk = EP.flow(k, back, eta, MESHED).eff;
      if (!best || fw > best.fw + 1e-12 || (Math.abs(fw - best.fw) <= 1e-12 && bk > best.bk)) best = {x, fw, bk};
    }
    return best;
  }

  /* planetary only: the assembly rule for evenly spaced planets, (S + R) / N whole */
  const assembles = (S, P, N) => (S + ringOf(S, P)) % N === 0;
  /* unshifted planet tips at least a quarter module apart */
  const tipsClear = (S, P, N) => N < 2 || (S + P) * Math.sin(Math.PI / N) > P + 2 + 0.25;

  /* Search: much simpler than the split ring's. Every sun and planet in lo..hi (sun fixed
   * when q.sun > 0), ring = S + 2P, kept when the planets assemble and their tips clear.
   * Each allowed drive gives a ratio (input turns : output turns).
   * q: {target, N, lo, hi, sun, drives: [{inp, fix, out}], negatives, w, mu, count,
   *     make: {method, tool}, maxDiameter (mm, 0 = none), build (mm: ring root to the
   *     body's edge, each side), sunRootMin (mm: the sun's root round the motor shaft)}
   * With a tool, each set's smallest module is the one the tool makes (estimated from its
   * smaller gear, then checked on the exact teeth for what is listed); with a max
   * diameter, sets whose ring cannot fit at that module are left out, and a sun driven by
   * the motor shaft must reach its root min there. Ranked as the split ring's Rank by
   * slider: (1 - w) x % off + w x % lost, with eff% at the best shift; with w > 0 only
   * ratios within 2% are kept, and efficiencies within EFF_BAND of the best count as
   * the same, so the smaller box wins over a fraction of a percent. Ties: closest ratio,
   * then the smallest box. The list carries checked, tooBig and sunShort counts, and smallest:
   * the smallest estimated body (mm) of the sets left out for size within 2% of the target. */
  const WITHIN = 0.02;
  function search(q) {
    const N = q.N || 3, lo = Math.max(3, q.lo || 8), hi = Math.max(lo, q.hi || 40), w = q.w > 0 ? Math.min(1, q.w) : 0;
    const drives = q.drives && q.drives.length ? q.drives : [HOUSED_DRIVE], mu = q.mu > 0 ? q.mu : 0.04, target = q.target;
    const mk = q.make || {}, tool = mk.tool > 0 ? mk.tool : 0, method = mk.method || "print";
    const dmax = q.maxDiameter > 0 ? q.maxDiameter : 0, build = q.build > 0 ? q.build : 0, rootMin = q.sunRootMin > 0 ? q.sunRootMin : 0;
    let out = [], checked = 0, tooBig = 0, sunShort = 0, smallest = null;
    for (let S = lo; S <= hi; S++) {
      PR.step(S - lo, hi - lo + 1);
      if (q.sun > 0 && S !== q.sun) continue;
      for (let P = lo; P <= hi; P++) {
        if (!assembles(S, P, N) || !tipsClear(S, P, N)) continue;
        const R = ringOf(S, P), floor = tool ? floorOfTeeth(method, tool, Math.min(S, P)) : 0;
        if (!isFinite(floor)) continue;
        const mFit = dmax ? (dmax - 2 * build) / (R + 2.5) : Infinity;
        const k = kOf(S, P);
        let eta = null;
        for (const d of drives) {
          const r = inOverOut(k, d);
          if (!isFinite(r) || r === 0) continue;
          checked++;
          if (!q.negatives && (r < 0) !== (target < 0)) continue;
          const off = Math.abs(r - target) / Math.abs(target);
          if (w > 0 && off > WITHIN) continue;
          /* the sun on the motor shaft: its root (m x (S - 2.5) unshifted) holds the shaft */
          const mLow = Math.ceil(1000 * Math.max(floor, d.inp === "s" && rootMin ? rootMin / Math.max(0.5, S - 2.5) : 0) - 1e-9) / 1000;   /* as size() rounds */
          const diameter = mLow > 0 ? mLow * (R + 2.5) + 2 * build : 0;
          if (mLow > mFit) {
            if (floor > mFit) tooBig++; else sunShort++;
            if (off <= WITHIN && (!smallest || diameter < smallest.diameter)) smallest = {S, P, R, diameter};
            continue;
          }
          eta = eta || meshEtas(S, P, mu);
          out.push({S, P, R, N, d, ratio: r, off, eff: EP.flow(k, d, eta, MESHED).eff, module: mLow, diameter, mFit});
        }
      }
    }
    const order = list => {
      const top = Math.max(...list.map(b => b.eff));
      for (const b of list) b.rank = (1 - w) * b.off + w * Math.max(0, top - b.eff - EFF_BAND);
      return list.sort((a, b) => a.rank - b.rank || a.off - b.off || a.diameter - b.diameter || a.R - b.R || a.S - b.S);
    };
    const count = q.count > 0 ? q.count : 10;
    out = order(out).slice(0, 3 * count);
    /* exact teeth at their least shifts: the estimate is per smaller gear (at most 60) */
    if (tool) {
      const kept = [];
      let n = 0;
      for (const b of out) {
        if (kept.length >= 2 * count || n++ >= 60) break;
        const m = teethFloor(b.S, b.P, N, {method, tool});
        b.module = Math.max(b.module, Math.ceil(1000 * m - 1e-9) / 1000); b.diameter = b.module * (b.R + 2.5) + 2 * build;
        if (b.module > b.mFit + 1e-9) {
          if (m > b.mFit) tooBig++; else sunShort++;
          if (b.off <= WITHIN && (!smallest || b.diameter < smallest.diameter)) smallest = {S: b.S, P: b.P, R: b.R, diameter: b.diameter};
          continue;
        }
        kept.push(b);
      }
      out = kept;
    }
    /* efficiency at the best shift, as the split ring lists it */
    for (const b of out) { const bs = bestShifts(b.S, b.P, b.d, mu, N); if (bs) b.eff = bs.fw; }
    out = order(out).slice(0, count);
    return Object.assign(out, {checked, tooBig, sunShort, smallest});
  }
  /* planetary only: its two shifts */
  /* up to count valid shifts (no undercut, pointed tips or low contact) with the smallest
   * totals, 0..1 in steps of 0.1 */
  function leastShifts(S, P, N, count) {
    const valid = [];
    for (let sum = 0; sum <= 20 && valid.length < count; sum++)
      for (let a = 0; a <= Math.min(10, sum) && valid.length < count; a++) {
        const c = sum - a, x = {s: a / 10, p: c / 10};
        if (c <= 10 && !shiftSet(S, P, x, N).problems.length) valid.push(x);
      }
    return valid;
  }
  /* smallest module (mm) a tool makes on these exact teeth at their least shifts;
   * Infinity when none is valid */
  function teethFloor(S, P, N, make) {
    let best = Infinity;
    for (const x of leastShifts(S, P, N, 3)) best = Math.min(best, toolFloor({S, P, N, make}, x) || Infinity);
    return best;
  }
  /* the search's estimate: the floor of a sun and planet of z teeth each (one planet, so
   * no tip clearance), the smaller gear being what limits the tool */
  const PER_TEETH = new Map();
  function floorOfTeeth(method, tool, z) {
    const key = method + "," + z;
    if (!PER_TEETH.has(key)) PER_TEETH.set(key, teethFloor(z, z, 1, {method, tool: 1}));
    return PER_TEETH.get(key) * tool;   /* tool limits scale with the module */
  }

  /* planetary only: its gears as made (lib/made_shape.js makes each one) */
  function madeMeshes(p, sh, m) {
    const mk = p.make, method = mk && mk.method, tool = mk && mk.tool > 0 ? mk.tool : 0;
    if (!tool || (method !== "print" && method !== "cnc")) return null;
    const {S, P} = p, R = ringOf(S, P), x = sh.x, ha = sh.ha;
    const spec = {s: [S, false], p: [P, false], r: [R, true]}, gears = {};
    for (const key in spec) { const [z, internal] = spec[key]; gears[key] = MS.gear(z, m, internal, x[key], ha[key], method, tool); }
    const haOf = key => { const [z, internal] = spec[key]; return internal ? z / 2 + x[key] - gears[key].tip / m : gears[key].tip / m - z / 2 - x[key]; };
    const formOf = key => gears[key].form / m;
    const pair = (meshKey, a, c) => Object.assign({}, sh.g[meshKey], {ha1: haOf(a), ha2: haOf(c), form1: formOf(a), form2: formOf(c)});
    const g = {s: pair("s", "s", "p"), r: pair("r", "p", "r")};
    return {method, tool, gears, g, cr: {s: GL.contactRatios(S, P, false, g.s), r: GL.contactRatios(P, R, true, g.r)}};
  }
  /* largest nozzle and end mill (mm) the teeth at module m allow, as the split ring's
   * toolLimits but for two meshes */
  function toolLimits(p) {
    const sh = shiftSet(p.S, p.P, p.shift, p.N), m = p.m;
    const made = (method, tool) => madeMeshes({S: p.S, P: p.P, make: {method, tool}}, sh, m);
    const whole = q => !Object.values(q.gears).some(G => G.gone);
    const meshes = q => whole(q) && MESHED.every(k => q.cr[k].ea >= MIN_CONTACT);
    const clear = q => meshes(q) && MESHED.every(k => !(q.cr[k].reach1 > 1) && !(q.cr[k].reach2 > 1));
    const largest = (method, ok) => {
      let lo = 0, hi = 4 * m;
      if (ok(made(method, hi))) return hi;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ok(made(method, mid))) lo = mid; else hi = mid; }
      return lo;
    };
    return {nozzle: largest("print", p.make && p.make.method === "print+cnc" ? whole : meshes), mill: largest("cnc", clear)};
  }
  /* smallest module (mm) a tool makes on these teeth: tool limits scale with the module */
  function smallestModule(p, method, tool) {
    if (!(tool > 0)) return 0;
    const kind = MT.toolKind(method), per = toolLimits(Object.assign({}, p, {m: 1}))[kind];
    return per > 0 ? tool / ((1 - MT.TOOL_MARGIN[kind]) * per) : Infinity;
  }

  /* carrier plate size (mm): pins on the working center distance, plate rim past the hole */
  function carrierPlate(S, P, m, sh, pin) {
    sh = sh || shiftSet(S, P);
    const centerDistance = m * (S + P) / 2 * sh.cdRatio, axle = AXLE_OF_PLANET_ROOT * m * (P / 2 - 1.25 + sh.x.p);
    const hole = pin ? pin / 2 : axle + CARRIER.holeClear, rim = CP.plateRimOf(pin), w = hole + rim;
    const out = {centerDistance, axle, hole, rim, rIn: Math.max(0, centerDistance - w), rOut: centerDistance + w, t: plateThicknessOf(m), z: CARRIER.clear};
    if (pin) { out.pin = pin / 2; out.bore = pin / 2 + CARRIER.boreClear / 2; }
    return out;
  }

  /* Loads and checks. p: {S, P, N, m, b, t, drive, Tin | Tout, rpm, mu, loadShare,
   * nearTip, gearMat, pinMat, plateMat, lining, bearing ("plain" | "needle"), lifeH, pin
   * (mm, 0 = auto), shift {s, p}, make, target, ambient, heatLimit, housingH, oilLevel,
   * oilCst}. With Tin given, the tooth torque is solved so the input pays every loss
   * (as the split ring's analyse). */
  function analyse(p) {
    const r = analyseAt(p);
    const given = p.Tout !== undefined && p.Tout !== null ? null : p.Tin;
    if (!(given > 0) || !(r.torqueIn > given * (1 + 1e-9)) || r.eff.lockFw) return r;
    let x0 = given, f0 = r.torqueIn - given, x1 = given * given / r.torqueIn, best = r;
    for (let i = 0; i < 8; i++) {
      const y = analyseAt(p, x1), f1 = y.torqueIn - given;
      best = y;
      if (Math.abs(f1) <= 1e-9 * given || y.eff.lockFw) break;
      const x2 = f1 === f0 ? x1 : x1 - f1 * (x1 - x0) / (f1 - f0);
      x0 = x1; f0 = f1; x1 = x2 > 0 ? x2 : x1 / 4;
    }
    return best;
  }
  function analyseAt(p, toothTorqueIn) {
    const {S, P, N} = p, R = ringOf(S, P), m = p.m, b = p.b, t = p.t, bm = b * mm;
    const Ks = p.loadShare || 1, nearTip = p.nearTip !== false, gear = p.gearMat, target = p.target || 1.5;
    const k = kOf(S, P), d = p.drive || HOUSED_DRIVE, ratio = EP.ratioOf(k, d);
    const sh = shiftSet(S, P, p.shift, N), aw = sh.aw, cr = sh.cdRatio;
    const made = madeMeshes(p, sh, m);
    const mu = p.mu || 0, eta = meshEtas(S, P, mu, made ? {g: made.g} : sh);
    const fw = EP.flow(k, d, eta, MESHED), bk = EP.flow(k, {inp: d.out, out: d.inp, fix: d.fix}, eta, MESHED);
    const sc = toothTorqueIn !== undefined ? toothTorqueIn : p.Tout !== undefined && p.Tout !== null ? (fw.T[d.out] !== 0 ? p.Tout / fw.T[d.out] : 0) : p.Tin;
    const T = {}, Tp = {}; for (const mb of MEMBERS) { T[mb] = fw.T[mb] * sc; Tp[mb] = fw.T[mb] * Math.abs(sc); }
    const win = (p.rpm || 0) * Math.PI / 30, qw = win / (k[d.inp] - k[d.fix]), wc = -k[d.fix] * qw;
    const rp = {s: m * S / 2 * cr * mm, r: m * R / 2 * cr * mm}, centerDistance = m * (S + P) / 2 * cr * mm;
    const Fp = {s: T.s / (N * rp.s), r: T.r / (N * rp.r)}, Ft = {s: Math.abs(Fp.s) * Ks, r: Math.abs(Fp.r) * Ks};
    const v = {}, Kv = {}; for (const mb of MESHED) { v[mb] = Math.abs(rp[mb] * k[mb] * qw); Kv[mb] = GL.speedFactor(v[mb]); }
    const checks = [], flags = [];
    if (gear && gear.cnc && p.make && p.make.method && p.make.method !== "cnc") flags.push(gear.name + " gears are milled, not printed: set Made by to CNC.");
    if (b > FACE_PITCHES * Math.PI * m * (1 + 1e-9)) flags.push("Face " + +b.toFixed(2) + " mm is over " + FACE_PITCHES + " circular pitches (" + +(FACE_PITCHES * Math.PI * m).toFixed(2) + " mm): the load bunches at one end of the teeth. A bigger module or a narrower face.");
    /* planet teeth meet the sun on one flank and the ring on the other: bent both ways */
    const rev = Fp.s !== 0 && Fp.r !== 0 && Math.sign(Fp.s) === Math.sign(Fp.r);
    function bend(name, mem, z, internal, reversed) {
      const Ftm = Ft[mem] * Kv[mem];
      if (!(Ftm > 0)) return;
      const y = GS.lewisY(z, internal, nearTip);
      if (y.extrapolated) flags.push(name.replace(/ bending$/, "") + " (" + z + "-tooth gear): below the Lewis table, bending is extrapolated");
      const s = GS.bendingStress(Ftm, bm, m * mm, y.Y), allow = gear.bendAllow * (reversed ? GS.REVERSED_BEND : 1);
      checks.push({name, kind: "bend", stress: s, allow, sf: allow / s, exp: 1, Y: y.Y, reversed: !!reversed, Kv: Kv[mem], v: v[mem]});
    }
    function contact(name, mem, z1, z2, internal) {
      const Ftm = Ft[mem] * Kv[mem];
      if (!(Ftm > 0)) return;
      const s = GS.contactStress(Ftm, bm, m * mm, z1, z2, internal, gear, gear), allow = gear.contactAllow;
      checks.push({name, kind: "contact", stress: s, allow, sf: allow / s, exp: 2, Kv: Kv[mem], v: v[mem]});
    }
    bend("Sun / planet mesh: sun bending", "s", S, false);
    bend("Sun / planet mesh: planet bending", "s", P, false, rev);
    contact("Sun / planet mesh: surface", "s", S, P, false);
    bend("Planet / ring mesh: planet bending", "r", P, false, rev);
    bend("Planet / ring mesh: ring bending", "r", R, true);
    contact("Planet / ring mesh: surface", "r", P, R, true);
    if (made) {
      const tg = target, word = made.method === "print" ? "printed" : "milled";
      for (const [nm, key, a, c] of [["Sun / planet", "s", "sun", "planet"], ["Planet / ring", "r", "planet", "ring"]]) {
        const q = made.cr[key];
        checks.push({name: nm + " mesh: contact ratio as " + word, kind: "made", what: "contact", stress: MIN_CONTACT, allow: q.ea, sf: tg * q.ea / MIN_CONTACT});
        if (q.reach2 > 0) checks.push({name: nm + " mesh: " + c + " tips vs " + word + " " + a + " roots", kind: "made", what: "reach", stress: q.reach2, allow: 1, sf: tg / q.reach2});
        if (q.reach1 > 0) checks.push({name: nm + " mesh: " + a + " tips vs " + word + " " + c + " roots", kind: "made", what: "reach", stress: q.reach1, allow: 1, sf: tg / q.reach1});
      }
    }

    /* Carrier: two end plates, a pin through each planet (lib/carrier_pins.js). One stage
     * of face b is passed as two halves with no gap, so the split ring's bearing loads
     * apply as they are. Per planet: [out, around] force from the teeth plus spin. */
    const rho = (gear && gear.rho) || 0, spin = rho * Math.PI / 4 * Math.pow(m * P * mm, 2) * bm * wc * wc * centerDistance;
    const vOf = (F, sp = 1) => { const q = Math.tan(aw) * (Math.abs(F.s) - Math.abs(F.r)) + sp * spin, a = F.s + F.r; return [q / 2, a / 2]; };
    const Tb = {}; for (const mb of MEMBERS) Tb[mb] = bk.T[mb] * Math.abs(T[d.out]);
    const Fpb = {s: Tb.s / (N * rp.s), r: Tb.r / (N * rp.r)};
    const vf = vOf(Fp), vb = vOf(Fpb), vf0 = vOf(Fp, 0), vb0 = vOf(Fpb, 0);
    const plateT = plateThicknessOf(m), half = bm / 2;
    const aPin = (b / 2 + CARRIER.clear + Math.min(plateT, CARRIER.t) / 2) * mm, Lb = bm;
    const bl = bearingLoads(vf, vf, half, 0, Lb, 0, aPin);
    const pinYield = (p.pinMat && p.pinMat.yield) || CARRIER.pinYield, allowB = gear.bendAllow;
    const rootP = m * (P / 2 - 1.25 + sh.x.p), htP = m * (sh.ha.p + 1.25), cp0 = carrierPlate(S, P, m, sh);
    const sfPlanet = checks.filter(c => c.kind === "bend" && c.name.indexOf("planet bending") >= 0).reduce((x, c) => Math.min(x, c.sf), Infinity);
    const ndl = p.bearing === "needle", oiled = p.oiled !== undefined ? !!p.oiled : mu > 0 && mu < 0.1;
    const NB = dd => NEEDLES.find(x => x.Fw === dd) || null, nrel = Math.abs(qw) * 30 / Math.PI, lifeH = p.lifeH > 0 ? p.lifeH : LIFE_H;
    const at = dmm => {
      const nb = ndl ? NB(dmm) : null, rb = nb ? dmm / 2 : (dmm + CARRIER.boreClear) / 2, rbo = nb ? nb.D / 2 : rb + linT(p);
      let press = bl.peak / (2 * rbo * mm), nd = null;
      if (nb) {
        /* one needle cup per planet, under the whole face */
        const Pm = Math.hypot(vf[0], vf[1]) * 2;
        press = Pm / (nb.D * mm * nb.C * mm);
        const L10 = Pm > 0 && nrel > 0 ? 1e6 / (60 * nrel) * Math.pow(nb.Cr / Pm, 10 / 3) : Infinity, nlim = oiled ? nb.nO : nb.nG;
        nd = Object.assign({}, nb, {P: Pm, rpm: nrel, L10, lifeH, nlim, oiled, sfStatic: Pm > 0 ? nb.C0r / Pm : Infinity,
                                   sfLife: isFinite(L10) ? Math.pow(L10 / lifeH, 0.3) : Infinity, sfSpeed: nrel > 0 ? nlim / nrel : Infinity});
      }
      const mB = (rootP - rbo) / htP, kb = rimFactor(mB), pinS = 32 * bl.pinM / (Math.PI * Math.pow(dmm * mm, 3));
      const sf = {rim: sfPlanet / kb, press: allowB / press, pin: pinYield / pinS};
      const pinOk = Math.min(sf.pin, sf.press) >= target && (!nd || (Math.min(nd.sfStatic, nd.sfLife) >= target && nd.sfSpeed >= 1));
      return {d: dmm, rb, rbo, rf: rb * mm, press, mB, kb, pinS, sf, pinOk, rimOk: kb === 1 || sf.rim >= target, needle: nd};
    };
    const sizes = ndl ? NEEDLES.filter(x => x.C <= b + 1e-9).map(x => x.Fw) : PIN_SIZES;
    const holeR = dd => (ndl ? NB(dd).D / 2 : (dd + CARRIER.boreClear) / 2 + linT(p));
    let ch;
    if (p.pin > 0 && (!ndl || NB(+p.pin))) ch = at(+p.pin);
    else {
      const fit = sizes.filter(dd => holeR(dd) < cp0.axle).map(at);
      const pinMin = x => Math.min(x.sf.pin, x.sf.press, x.needle ? Math.min(x.needle.sfStatic, x.needle.sfLife) : Infinity);
      ch = fit.find(x => x.pinOk && x.rimOk) || fit.find(x => x.pinOk) || fit.reduce((u, x) => (!u || pinMin(x) > pinMin(u) ? x : u), null) || at(sizes.length ? sizes[0] : PIN_SIZES[0]);
      ch.auto = true;
      if (ndl && !sizes.length) flags.push("No needle bearing fits a " + b.toFixed(2) + " mm face: widen the gears to 6 mm or more.");
    }
    const car = Object.assign({}, ch, {aPin: aPin / mm, Lb: Lb / mm, plateT, F: bl.F, pinM: bl.pinM, pinR: bl.R, integ: bl.integ, peak: bl.peak,
      linName: ch.needle ? ch.needle.name + " needle bearings" : liningOf(p) ? liningOf(p).mat.name : null, lossFw: 0, lossBk: 0, lossFwT: 0, lossBkT: 0});
    if (ch.kb > 1) for (const c of checks) if (c.kind === "bend" && c.name.indexOf("planet bending") >= 0) { c.stress *= ch.kb; c.sf = c.allow / c.stress; c.kb = ch.kb; c.mB = ch.mB; }
    checks.push({name: "Carrier pin bending (" + ((p.pinMat && p.pinMat.name) || CARRIER.pinName) + ")", kind: "pin", stress: ch.pinS, allow: pinYield, sf: ch.sf.pin, exp: 1});
    const pm = p.plateMat, allowP = pm && pm.yield > 0 ? pm.yield : allowB;
    if (bl.R && ch.d > 0) {
      const pressP = Math.max(bl.R[0], bl.R[1]) / (ch.d * mm * plateT * mm);
      checks.push({name: "Carrier plate on pin: bearing pressure", kind: "bearing", stress: pressP, allow: allowP, sf: pressP > 0 ? allowP / pressP : Infinity, exp: 1, plateT});
    }
    /* planetary only: the carrier is the output (or input), so its torque crosses the
     * plate. Each pin pushes its share of the carrier torque along the plate; the plate
     * between the hole and its edge takes it in shear on both sides of the hole. */
    if (T.c !== 0 && ch.d > 0) {
      const cp = carrierPlate(S, P, m, sh, ch.d), Fpin = Math.abs(T.c) / (N * cp.centerDistance * mm);
      const tau = Fpin / (2 * cp.rim * mm * plateT * mm), allowS = allowP * 0.577;
      checks.push({name: "Carrier plate: torque past each pin (shear)", kind: "plate", stress: tau, allow: allowS, sf: tau > 0 ? allowS / tau : Infinity, exp: 1});
    }
    checks.push({name: ch.needle ? "Planet on needle cup: bearing pressure" : "Planet on pin: bearing pressure", kind: "bearing", stress: ch.press, allow: allowB, sf: ch.sf.press, exp: 1});
    if (ch.needle) {
      const n = ch.needle;
      checks.push({name: "Needle bearing " + n.name + ": static load", kind: "needle", stress: n.P, allow: n.C0r, sf: n.sfStatic, exp: 1, unit: "N"});
      if (n.rpm > 0) {
        checks.push({name: "Needle bearing " + n.name + ": life", kind: "needle", stress: n.L10, allow: n.lifeH, sf: n.sfLife, exp: 1, unit: "h", life: true});
        checks.push({name: "Needle bearing " + n.name + ": speed", kind: "needle", stress: n.rpm, allow: n.nlim, sf: n.sfSpeed, exp: 1, unit: "rpm"});
      }
      flags.push("Needle bearings run on the pin: use a hardened steel pin (670 HV or more), not " + ((p.pinMat && p.pinMat.name) || CARRIER.pinName) + ".");
    }
    if (mu > 0) {
      if (ch.needle) {
        const rw = N * NEEDLE_MU * ch.d / 2 * mm * Math.abs(qw), load = vv => 2 * Math.hypot(vv[0], vv[1]);
        car.lossFw = rw * load(vf); car.lossBk = rw * load(vb); car.lossFwT = rw * load(vf0); car.lossBkT = rw * load(vb0);
      } else {
        const integ = vv => bearingInteg(vv, vv, half, 0, Lb), f = N * mu * ch.rf * Math.abs(qw);
        car.lossFw = f * bl.integ; car.lossBk = f * integ(vb); car.lossFwT = f * integ(vf0); car.lossBkT = f * integ(vb0);
      }
    }

    /* losses, efficiency and heat, as the split ring's (lib/gear_losses.js) */
    const loss = EP.meshLosses(k, d, Tp, eta, win, MESHED);
    const wOf = mb => wc + k[mb] * qw, wP = wc + qw, tipP = m * (P / 2 + 1) * mm, tipS = m * (S / 2 + 1) * mm;
    const rootR = m * (R / 2 + 1.25 + sh.x.r), ringOut = (rootR + t) * mm;
    const wind = {s: GL.windage(wOf("s"), tipS), r: GL.windage(wOf("r"), ringOut, m * (R / 2 - 1) * mm),
                  planets: N * GL.windage(wP, tipP), orbit: GL.windage(wc, centerDistance + tipP)};
    const windW = Object.values(wind).reduce((a, x) => a + x, 0);
    const churnP = {s: 0, r: 0, planets: 0, orbit: 0};
    const lvl = p.oilLevel > 0 ? Math.min(1, p.oilLevel) : 0, nu = (p.oilCst > 0 ? p.oilCst : 32) * 1e-6;
    let oilV0 = 0;
    if (lvl > 0 && win > 0) {
      const Rb = m * (R / 2 + 1.25) * mm, L = bm, ys = -Rb + 2 * Rb * lvl, th = Math.acos(1 - 2 * lvl);
      oilV0 = Rb * Rb * (th - Math.sin(th) * Math.cos(th)) * L;
      const dip = (yc, Ra) => ys - (yc - Ra), K = 24;
      churnP.s = GL.churn(wOf("s"), rp.s, tipS, bm, dip(0, tipS), oilV0, nu);
      churnP.r = GL.churn(wOf("r"), rp.r, Rb, bm, dip(0, Rb), oilV0, nu);
      for (let i = 0; i < K; i++) churnP.planets += N / K * GL.churn(wP, m * P / 2 * mm, tipP, bm, dip(centerDistance * Math.sin(2 * Math.PI * i / K), tipP), oilV0, nu);
      const Ro = centerDistance + tipP, Ri = Math.max(0, centerDistance - tipP), fill = Math.min(1, N * tipP * tipP / (Ro * Ro - Ri * Ri));
      churnP.orbit = fill * GL.churn(wc, centerDistance, Ro, L, dip(0, Ro), oilV0, nu, Ri);
    }
    const churnW = Object.values(churnP).reduce((a, x) => a + x, 0);
    const pInFw = Tp[d.inp] * win, pInBk = Math.abs(T[d.out] * (k[d.out] - k[d.fix]) * qw);
    const lossTot = car.lossFw + windW + churnW, ltFw = Math.min(car.lossFw, car.lossFwT), dragFw = lossTot - ltFw;
    const etaT = fw.eff - (pInFw > 0 ? ltFw / pInFw : 0), pOut = fw.eff * pInFw;
    const effFw = !(etaT > 0) ? etaT : pInFw > 0 ? pOut / (pInFw + lossTot) : fw.eff;
    const effBk = bk.eff - (pInBk > 0 ? Math.min(car.lossBk, car.lossBkT) / pInBk : 0);
    if (mu > 0 && win > 0 && !(etaT > 0)) {
      flags.push("Locks when driven: friction beats the input. Oil it, use needle bearings or lower the ratio.");
      checks.push({name: "Locks: friction beats the input", kind: "lock", stress: ltFw / pInFw, allow: fw.eff, sf: fw.eff / (ltFw / pInFw), exp: 1});
    }
    const ends = 2 * (plateT + CARRIER.clear), lenM = (b + ends + 2 * t) * mm, rOutM = ringOut;
    const areaM2 = 2 * Math.PI * rOutM * lenM + 2 * Math.PI * rOutM * rOutM, heat = [];
    let housingRise = 0;
    if (mu > 0 && win > 0 && etaT > 0) {
      const amb = p.ambient === undefined ? 25 : p.ambient, lim = p.heatLimit === undefined ? Infinity : p.heatLimit, allow = lim - amb;
      const totalLoss = loss.s + loss.r + car.lossFw + windW + churnW, h = p.housingH || 0;
      if (h > 0 && totalLoss > 0) {
        housingRise = totalLoss / (h * areaM2);
        checks.push({name: "Housing heat", kind: "heat", stress: housingRise, allow, sf: allow / housingRise, temp: amb + housingRise, limit: lim, ambient: amb});
      }
      const cool = (z, vm) => (v[vm] > 0 ? 1 / GL.rootTempRise(1, b, z, v[vm], m) : 0);
      const gearsHot = [["Sun", loss.s, cool(S, "s")], ["Planet", (loss.s + loss.r + car.lossFw) / N, cool(P, "s") + cool(P, "r")], ["Ring", loss.r, cool(R, "r")]];
      for (const [nm, Pw, c] of gearsHot) {
        const rise = c > 0 ? Pw / c : 0;
        if (!(rise > 0)) continue;
        const tot = rise + housingRise;
        heat.push({gear: nm, rise: tot, temp: amb + tot});
        checks.push({name: nm + " tooth root heat", kind: "heat", stress: tot, allow, sf: allow / tot, temp: amb + tot, limit: lim, ambient: amb});
      }
    }
    /* ring wall: rim bending from the planet loads plus twist from the ring torque (lib/housing.js) */
    const walls = [];
    if (Ft.r > 0 || T.r !== 0) {
      const q = {n: N, rRoot: rootR * mm, Wr: Ft.r * Math.tan(aw), Wt: Ft.r, b: bm, T: T.r}, res = HS.ringWall(Object.assign({t: t * mm}, q));
      checks.push({name: "Ring wall", kind: "wall", stress: res.vm, allow: gear.bendAllow, sf: gear.bendAllow / res.vm, exp: 0, rim: res.rim.sigma, tau: res.tau});
      walls.push({name: "Ring wall", ring: "r", z: R, mod: m, root: rootR, q, allow: gear.bendAllow, res});
    }
    for (const pr of sh.problems) flags.push(pr.text + ".");
    let worst = null; for (const c of checks) if (!worst || c.sf < worst.sf) worst = c;
    const lockC = checks.find(c => c.kind === "lock"); if (lockC) worst = lockC;
    const res = {S, P, R, N, m, b, t, ratio, T, Ft, Fp, rev, checks, walls, flags, worst, shift: sh, made, eta, v, Kv, loss, heat, carrier: car,
      outerDiameter: 2 * (rootR + t), length: b + ends, housingTorque: T[d.fix],
      eff: {forward: effFw, back: effBk, locks: !(effBk > 0), lockFw: mu > 0 && win > 0 && !(etaT > 0), torquePart: etaT, dragW: dragFw, windW, wind, churnW, churn: churnP,
            oil: {level: lvl, cSt: nu * 1e6, V0: oilV0}, meshForward: fw.eff, meshBack: bk.eff},
      lossW: loss.s + loss.r + car.lossFw + windW + churnW - (etaT > 0 ? 0 : dragFw), powerIn: etaT > 0 ? pInFw + lossTot : pInFw, housingRise, housingArea: areaM2,
      torqueIn: Math.abs(T[d.inp]) * (etaT > 0 && pInFw > 0 ? (pInFw + lossTot) / pInFw : 1), torqueOut: Math.abs(T[d.out])};
    res.stage = stageOf(res, p);
    return res;
  }

  /* For chaining stages later (a general solver, e.g. this into a split ring): what this
   * stage takes and gives at its shafts, and its size. */
  function stageOf(r, p) {
    const d = p.drive || HOUSED_DRIVE, k = kOf(p.S, p.P);
    return {type: "planetary", drive: d, ratio: inOverOut(k, d), inputRpm: p.rpm || 0, outputRpm: (p.rpm || 0) / inOverOut(k, d),
            torqueIn: r.torqueIn, torqueOut: r.torqueOut, efficiency: r.eff.forward, outerDiameter: r.outerDiameter, length: r.length};
  }

  /* the smallest checks pass at the target: everything but those a size cannot fix
   * (lib/sizing.js) */
  const {gates, minSf} = SZ;
  /* Sizing, simpler than the split ring's: lock = {m, t}. Unlocked module: the smallest
   * (0.001 mm steps) whose gear checks all reach the target, at or above the tool's
   * smallest module (p.minModule). Unlocked wall: the smallest (0.01 mm steps) whose ring
   * wall reaches it, at least the smallest wall. Face width stays as given. */
  function size(p, lock, target) {
    lock = lock || {}; target = target || p.target || 1.5;
    const wall0 = MT.smallestWallOf(p), mFloor = p.minModule > 0 ? p.minModule : 0.1;
    const at = (mod, tt) => analyse(Object.assign({}, p, {m: mod, t: tt}));
    const notWall = c => gates(c) && c.kind !== "wall";
    const wallFor = (mod) => {
      if (lock.t) return p.t;
      let lo = wall0, hi = Math.max(wall0, 2 * mod);
      for (let i = 0; i < 40 && minSf(at(mod, hi), c => c.kind === "wall") < target; i++) hi *= 1.6;
      for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (minSf(at(mod, mid), c => c.kind === "wall") >= target) hi = mid; else lo = mid; }
      return Math.ceil(hi * 100 - 1e-9) / 100;
    };
    let mod = p.m;
    if (!lock.m) {
      let lo = mFloor, hi = Math.max(mFloor, 1);
      const ok = x => minSf(at(x, p.t > 0 ? p.t : wall0), notWall) >= target;
      if (ok(lo)) hi = lo;
      else {
        for (let i = 0; i < 40 && !ok(hi); i++) { lo = hi; hi *= 1.5; }
        for (let i = 0; i < 22 && hi - lo > 5e-4; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
      }
      mod = Math.ceil(hi * 1000 - 1e-9) / 1000;
    }
    const tt = wallFor(mod), params = Object.assign({}, p, {m: mod, t: tt}), result = analyse(params);
    return {params, result, ok: minSf(result) >= target - 1e-9};
  }

  /* Auto design, as the split ring page settles its unlocked sizes: for the locked inputs,
   * the most efficient design that passes every check. Shifts (when p.autoShift) are
   * tried in order of mesh efficiency, and each one's tool floor (the smallest module the
   * nozzle or end mill makes with those shifts: big shifts sharpen the tips, so they need
   * a bigger module) bounds the auto module. A spread of shifts is sized, and they are
   * compared on the sized design's driven efficiency (drag and bearing losses grow with
   * the module): within EFF_BAND of the best, the smallest box. An unlocked face width is picked the same way,
   * searched on a continuous range (lib/sizing.js searchSize), no list: from two smallest
   * walls (FACE_MIN_WALLS), the thinnest gear that holds together, to FACE_MAX mm. A
   * sized face counts only up to FACE_PITCHES circular pitches (pi m): past about 5 the
   * load bunches at one end of the teeth (Shigley's rule of thumb, 3 to 5 pitches), which
   * the checks here do not model, while the efficiency keeps rising as the module shrinks.
   * p.faceOk(candidate): what else a face must hold that these checks do not see (the
   * page's input shaft in the sun, whose depth is the face): a face it fails counts as
   * failing. lock: {m, t, b}. Returns size()'s result plus tried (shifts compared). */
  const {EFF_BAND} = SZ;   /* lib/sizing.js */
  const FACE_MIN_WALLS = 2, FACE_MAX = 1000, FACE_PITCHES = 5;
  const faceMin = p => FACE_MIN_WALLS * MT.smallestWallOf(p);
  const FLOORS = new Map();
  function toolFloor(p, x) {
    const mk = p.make || {}, method = mk.method === "print" ? "print" : "cnc";
    if (!(mk.tool > 0) || (mk.method !== "print" && mk.method !== "cnc" && mk.method !== "print+cnc")) return 0;
    const key = [p.S, p.P, p.N, x.s, x.p, mk.method, mk.tool].join();
    if (!FLOORS.has(key)) FLOORS.set(key, smallestModule(Object.assign({}, p, {shift: x}), method, mk.tool));
    return FLOORS.get(key);
  }
  const volumeOf = r => r.outerDiameter * r.outerDiameter * r.length;
  /* of the sized candidates: those that pass and fit p.maxDiameter (mm, 0 = none),
   * within EFF_BAND of the most efficient, the smallest box. None: of those that fit, the
   * one closest to passing; none fit: the smallest (lib/sizing.js) */
  function pick(cands, maxDiameter, faceFree) {
    const fits = c => (!(maxDiameter > 0) || c.result.outerDiameter <= maxDiameter + 1e-6) && (!faceFree || c.params.b <= FACE_PITCHES * Math.PI * c.params.m * (1 + 1e-9));
    return SZ.pick(cands, fits, volumeOf, r => r.outerDiameter);
  }
  /* the face pick: as pick, within FACE_PITCHES; when no passing size that fits stays
   * within it (the max diameter forces a long gear), the passing one that fits with the
   * fewest pitches of face */
  const pitchesOf = c => c.params.b / (Math.PI * c.params.m);
  const chooseFace = maxDiameter => cands => {
    const fitsD = c => !(maxDiameter > 0) || c.result.outerDiameter <= maxDiameter + 1e-6, ok = cands.filter(c => c.ok && fitsD(c));
    if (!ok.length || ok.some(c => pitchesOf(c) <= FACE_PITCHES * (1 + 1e-9))) return pick(cands, maxDiameter, true);
    return ok.reduce((u, w) => (pitchesOf(w) < pitchesOf(u) ? w : u));
  };
  /* p.maxDiameter (mm): the round body across the ring, ears aside. p.sunRootMin (mm):
   * with the sun as input, its root round the motor shaft, a module floor */
  function autoDesign(p, lock, target) {
    lock = lock || {}; target = target || p.target || 1.5;
    const d0 = p.drive || HOUSED_DRIVE, rootMin = d0.inp === "s" && p.sunRootMin > 0 ? p.sunRootMin : 0;
    const rootFloor = x => (rootMin ? 1.01 * rootMin / Math.max(1e-9, p.S - 2.5 + 2 * x.s) : 0);
    const floorBy = x => Math.max(p.minModule > 0 ? p.minModule : 0, toolFloor(p, x), rootFloor(x));
    const sizeAt = (x, b) => Object.assign(size(Object.assign({}, p, {shift: x, b, minModule: floorBy(x)}), lock, target), {shiftTried: x});
    let shifts = [p.shift || {s: 0, p: 0}];
    if (p.autoShift) {
      const k = kOf(p.S, p.P), d = p.drive || HOUSED_DRIVE, mu = p.mu > 0 ? p.mu : 0.1, all = [];
      for (let a = 0; a <= 10; a++) for (let c = 0; c <= 10; c++) {
        const x = {s: a / 10, p: c / 10}, sh = shiftSet(p.S, p.P, x, p.N);
        if (!sh.problems.length) all.push({x, fw: EP.flow(k, d, meshEtas(p.S, p.P, mu, sh), MESHED).eff, sum: a + c});
      }
      /* a spread of shifts: the most efficient meshes, the least shifted (smallest tool
       * floor), and every few between, since bigger shifts buy mesh efficiency with a
       * bigger module */
      const byEff = all.slice().sort((u, w) => w.fw - u.fw), byLeast = all.slice().sort((u, w) => u.sum - w.sum || w.fw - u.fw);
      const step = Math.max(1, Math.floor(byEff.length / 8)), pickd = byEff.slice(0, 4).concat(byLeast.slice(0, 3), byEff.filter((c, i) => i % step === 0));
      const seen = new Set();
      shifts = [];
      for (const c of pickd) { const key = c.x.s + "," + c.x.p; if (!seen.has(key)) { seen.add(key); shifts.push(c.x); } }
      if (!shifts.length) shifts = [{s: 0, p: 0}];
    }
    const cands = shifts.map(x => sizeAt(x, p.b)), dmax = p.maxDiameter > 0 ? p.maxDiameter : 0;
    let best = pick(cands, dmax);
    if (!lock.b) {
      const faceOk = typeof p.faceOk === "function" ? p.faceOk : () => true, held = c => { if (c.ok && !faceOk(c)) c.ok = false; return c; };
      best = SZ.searchSize(b => held(sizeAt(best.shiftTried, b)), faceMin(p), FACE_MAX, chooseFace(dmax), [held(best)]);
    }
    best.tried = cands.length;
    best.effBand = EFF_BAND;
    return best;
  }

  const api = {autoDesign, FACE_MIN_WALLS, FACE_MAX, FACE_PITCHES, faceMin, EFF_BAND, WITHIN, toolFloor, leastShifts, teethFloor, floorOfTeeth, MEMBERS, MESHED, NAMES, HOUSED_DRIVE, isHousedDrive, DRIVES, ringOf, kOf, inOverOut, shiftSet, meshEtas, bestShifts, assembles, tipsClear,
               search, madeMeshes, toolLimits, smallestModule, carrierPlate, analyse, stageOf, size, minSf};
  root.gbox = root.gbox || {};
  root.gbox.planetary = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
