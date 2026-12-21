/* A shaft in a gear's hub: the profile, how much torque it carries in the gear material,
 * and the auto pick. The hub is the gear's body round the hole: inside the root of a sun
 * (split ring: sun 1; planetary: the sun), or a hub sized round the shaft (bevel gears,
 * inHub). Shared by every gearbox page. No DOM, so node tests can load it.
 *
 * Sizes are solved, not picked from a list: shafts are printed, milled or turned, so the
 * auto size is the smallest that passes, to 0.01 mm (a log scan, then halving). stock:
 * true keeps the pick to STOCK_SIZES, for a bought rod or a motor's own shaft.
 *
 * Profiles (size: the shaft's outer diameter, or across flats for hex and square):
 *   round     plain cylinder; holds by friction only (glue or a set screw)
 *   d         one flat, depth "flat" mm
 *   dd        two flats, each "flat" mm deep
 *   hex, square
 *   trilobe   three lobes, r = size/2 - e + e cos(3 theta), e = "lobe" mm (a P3G-like
 *             polygon; DIN 32711 gives the exact curve)
 *   ptrilobe  printable trilobe: the same, with a flat cut on each side, size / 4 wide,
 *             to lie on the print bed. Less side bears than on the trilobe
 *   spline    trapezoid teeth, module "module" mm, 30 degree flanks (as DIN 5480)
 *   serrated  triangle teeth, 60 degree included, pitch "pitch" mm
 *   knurled   straight knurl, 90 degree included, pitch "pitch" mm, pressed in: the hole
 *             is round at the knurl's root and the teeth cut their own seats
 *
 * Torque: the shaft turns a little in the hub and presses on every hub face it moves
 * into, at the hub's yield pressure p. A face element ds at point q with outward normal
 * n carries p L ds and turns the hub by (z x q) . n of it, so
 *   T = share * p * L * sum over loaded faces of ds * max(0, (z x q) . n).
 * For one flat with half-chord c this gives p L c^2 / 2. Round: none, so it uses
 * friction, mu * p_fit * pi d L * d / 2, with p_fit = 10% of yield (a light press fit
 * or glue; plastic creeps under more). share: 3/4 of the teeth bear on toothed profiles
 * (fit error), all faces on the rest. These are this file's approximations, not a
 * standard's.
 *
 * Hub burst: the faces that carry the torque also push the hub outward. Their
 * outward push (at the pressure that carries the input torque) is taken as n equal
 * point loads P on a ring (n = the loaded patches, 2 at least: a single flat's push is
 * met by the round side opposite), mean radius R from the shaft's outer radius to the
 * hub's, wall t, depth L. Ring under n equal radial loads, at a load (Roark, ring
 * formulas, case of n equal loads): hoop pull N = (P / 2) cot(a), bending
 * M = (P R / 2)(1 / a - cot(a)), a = pi / n; stress N / (L t) + 6 M / (L t^2), against
 * the gear's yield. Round: the fit pressure as a thick cylinder (Lame).
 *
 * Printed shaft ("3DP, flat side down"): only profiles with a flat face to lie on the
 * bed (D, double D, hex, square, printable trilobe), so the filament runs along the
 * shaft. The printed shaft's twist is checked in the gear material too: 16 T / (pi d^3)
 * on the root diameter, against yield / sqrt(3) (von Mises shear).
 *
 * Auto pick: the first allowed profile, in the order below, with the smallest size that
 * reaches the target safety factor (holding, hub burst, and a printed shaft's twist)
 * and leaves `wall` mm of the gear under its root. Input
 * slop reaches the output divided by the ratio, so at low ratios (< SLOP_RATIO) or high
 * speeds (>= FAST_RPM) self-centering, balanced profiles come first; otherwise the
 * simplest to make. Polygon and spline hubs are the ones industrial writers recommend
 * for high speed ("Polygon/Spline Interface (Recommended for High-Speed)",
 * industrialmonitordirect.com, tapered vs flange vs polygon shaft connections), and
 * "Splines provide the strongest possible method of torque transmission" (University of
 * Florida EML2322L, Mechanical Power Transmission).
 */
"use strict";
(function (root) {
  const TAU = 2 * Math.PI;
  const SLOP_RATIO = 20, FAST_RPM = 3000, FIT_FRICTION = 0.1, MU = 0.3, SHARE_TEETH = 0.75;
  /* bought rod and motor shaft diameters, mm: used only with stock: true */
  const STOCK_SIZES = [2, 2.5, 3, 3.175, 4, 5, 6, 6.35, 8, 10, 12, 14, 15, 16, 20, 25, 30];
  /* the solved size: no shaft under SIZE_FLOOR mm (the smallest motor shafts are about
   * 1.5 mm); SIZE_GRID log steps from there to the room, then halvings to SIZE_STEP mm */
  const SIZE_FLOOR = 1, SIZE_GRID = 24, SIZE_STEP = 0.01;
  const PROFILES = {
    round: {name: "Round", detail: null},
    d: {name: "D", detail: "flat", auto: s => +(0.1 * s).toFixed(2), centers: false},
    dd: {name: "Double D", detail: "flat", auto: s => +(0.1 * s).toFixed(2), centers: true},
    hex: {name: "Hex", detail: null, centers: true},
    square: {name: "Square", detail: null, centers: true},
    trilobe: {name: "Trilobe", detail: "lobe", auto: s => +(s / 30).toFixed(2), centers: true},
    ptrilobe: {name: "Printable trilobe", detail: "lobe", auto: s => +(s / 30).toFixed(2), centers: true},
    spline: {name: "Splined", detail: "module", auto: s => (s >= 12 ? 0.8 : 0.5), centers: true, teeth: true},
    serrated: {name: "Serrated", detail: "pitch", auto: s => (s >= 10 ? 1 : 0.6), centers: true, teeth: true},
    knurled: {name: "Knurled", detail: "pitch", auto: () => 0.8, centers: true, teeth: true, pressed: true}
  };
  const SIMPLE_FIRST = ["d", "dd", "hex", "square", "trilobe", "ptrilobe", "serrated", "spline", "knurled", "round"];
  const CENTERED_FIRST = ["trilobe", "ptrilobe", "spline", "serrated", "knurled", "hex", "square", "dd", "d", "round"];
  const DETAIL_NAMES = {flat: "Flat", lobe: "Lobe", module: "Module", pitch: "Pitch"};
  /* profiles with a flat face for the print bed */
  const PRINTABLE = ["d", "dd", "hex", "square", "ptrilobe"];
  const printable = kind => PRINTABLE.includes(kind);
  const FLAT_OF_SIZE = 0.25;   /* printable trilobe: each flat is size / 4 wide */
  /* smallest detail the nozzle or end mill can form (tool mm): a flat as deep as the
   * tool, lobes a tool high peak to valley, spline teeth a tool deep, serrations a tool
   * wide; a knurl's hole is round, so any tool will do */
  const MIN_DETAIL = {d: t => t, dd: t => t, trilobe: t => t / 2, ptrilobe: t => t / 2, spline: t => t, serrated: t => 2 * t};
  const minDetail = (kind, tool) => (MIN_DETAIL[kind] ? MIN_DETAIL[kind](tool || 0) : 0);
  const autoDetail = (kind, size, tool) => { const P = PROFILES[kind]; return P.auto ? Math.max(P.auto(size), +minDetail(kind, tool).toFixed(2)) : 0; };
  /* the detail suits the size: flats and lobes under a quarter of it, 6 spline teeth or
   * more, 8 serrations or knurl teeth or more */
  function suits(kind, size, detail) {
    if (kind === "d" || kind === "dd") return detail > 0 && detail <= size / 4;
    if (kind === "trilobe" || kind === "ptrilobe") return detail > 0 && 2 * detail <= size / 4;
    if (kind === "spline") return detail > 0 && size / detail - 1 >= 6;
    if (kind === "serrated" || kind === "knurled") return detail > 0 && Math.PI * size / detail >= 8;
    return true;
  }

  /* closed CCW outline, points [x, y] in mm */
  function circle(r, n) { const k = n || 720; return Array.from({length: k}, (_, i) => [r * Math.cos(TAU * i / k), r * Math.sin(TAU * i / k)]); }
  function polygon(n, rc, rot) { return Array.from({length: n}, (_, i) => [rc * Math.cos(rot + TAU * i / n), rc * Math.sin(rot + TAU * i / n)]); }
  /* circle of radius r cut by flats at x = +a (and -a when two) */
  function flatted(r, a, two) {
    const out = [], n = 720, h = Math.sqrt(Math.max(0, r * r - a * a));
    const inFlat = t => { const c = Math.cos(t); return c * r > a + 1e-9 || (two && -c * r > a + 1e-9); };
    for (let i = 0; i < n; i++) {
      const t = TAU * i / n;
      if (!inFlat(t)) out.push([r * Math.cos(t), r * Math.sin(t)]);
      else if (Math.cos(t) > 0 && i > 0 && !inFlat(TAU * (i - 1) / n)) { out.push([a, -h]); out.push([a, h]); }
      else if (two && Math.cos(t) < 0 && !inFlat(TAU * (i - 1) / n)) { out.push([-a, h]); out.push([-a, -h]); }
    }
    return out;
  }
  /* round arc of radius r from angle a0 to a1 at the 720-gon's step or finer, both ends
   * (inner points only when inner), so its chords read as round in loaded() */
  function arc(out, r, a0, a1, inner) {
    const n = Math.max(1, Math.ceil((a1 - a0) / (TAU / 720)));
    for (let i = inner ? 1 : 0; i <= (inner ? n - 1 : n); i++) { const t = a0 + (a1 - a0) * i / n; out.push([r * Math.cos(t), r * Math.sin(t)]); }
  }
  /* z trapezoid teeth between rRoot and rTip, flank half angle phi, tooth as wide as the
   * gap at the middle radius */
  function teeth(z, rTip, rRoot, phi) {
    const out = [], rMid = (rTip + rRoot) / 2, half = Math.PI / (2 * z);
    const w = r => Math.max(0.02 * half, half - (r - rMid) * Math.tan(phi) / r);   /* tooth half angle at r */
    for (let k = 0; k < z; k++) {
      const a = TAU * k / z, g = a + Math.PI / z;   /* tooth center, gap center */
      const wr = w(rRoot), wt = w(rTip);
      out.push([rRoot * Math.cos(a - wr), rRoot * Math.sin(a - wr)]);
      arc(out, rTip, a - wt, a + wt);          /* tip land, round */
      out.push([rRoot * Math.cos(a + wr), rRoot * Math.sin(a + wr)]);
      if (Math.PI / z - wr > 1e-6) arc(out, rRoot, a + wr, g + Math.PI / z - wr, true);   /* root land to the next tooth */
    }
    return out;
  }
  /* the trilobe curve, then a flat of width w cut square to each side's middle: the
   * line sits where the curve is w wide across it (bisection), clipped as a half plane */
  function flatSides(pts, w) {
    let out = pts;
    for (const dir of [Math.PI / 3, Math.PI, 5 * Math.PI / 3]) {
      const c = Math.cos(dir), sn = Math.sin(dir);
      const across = d => {   /* width of the curve beyond the line at distance d */
        let lo = Infinity, hi = -Infinity;
        for (const [x, y] of out) if (x * c + y * sn >= d) { const u = -x * sn + y * c; lo = Math.min(lo, u); hi = Math.max(hi, u); }
        return hi > lo ? hi - lo : 0;
      };
      const far = Math.max(...out.map(([x, y]) => x * c + y * sn));
      let a = 0, b = far;
      for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (across(m) > w) a = m; else b = m; }
      const d = (a + b) / 2, clipped = [];
      for (let i = 0; i < out.length; i++) {
        const P = out[i], Q = out[(i + 1) % out.length], dp = P[0] * c + P[1] * sn - d, dq = Q[0] * c + Q[1] * sn - d;
        if (dp <= 0) clipped.push(P);
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { const t = dp / (dp - dq); clipped.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
      }
      out = clipped;
    }
    return out;
  }
  /* the shaft's outline for a profile, size (mm) and detail (mm) */
  function outline(kind, size, detail) {
    const r = size / 2;
    switch (kind) {
      case "d": return flatted(r, r - detail, false);
      case "dd": return flatted(r, r - detail, true);
      case "hex": return polygon(6, size / Math.sqrt(3), 0);
      case "square": return polygon(4, size / Math.SQRT2, Math.PI / 4);
      case "trilobe": case "ptrilobe": {
        const pts = Array.from({length: 720}, (_, i) => { const t = TAU * i / 720, q = r - detail + detail * Math.cos(3 * t); return [q * Math.cos(t), q * Math.sin(t)]; });
        return kind === "ptrilobe" ? flatSides(pts, FLAT_OF_SIZE * size) : pts;
      }
      case "spline": { const z = Math.max(6, Math.round(size / detail) - 1); return teeth(z, r, r - detail, Math.PI / 6); }
      case "serrated": { const z = Math.max(8, Math.round(Math.PI * size / detail)); const h = 0.5 * (TAU * r / z) / Math.tan(Math.PI / 6) * 0.6; return teeth(z, r, r - h, Math.PI / 6); }
      case "knurled": { const z = Math.max(8, Math.round(Math.PI * size / detail)); const h = 0.5 * (TAU * r / z) * 0.6; return teeth(z, r, r - h, Math.PI / 4); }
      default: return circle(r);
    }
  }
  const radiusOf = pts => Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));
  /* nearest point of the outline to the axis (the inradius of a flat or polygon) */
  const rootOf = pts => Math.min(...pts.map(([x0, y0], i) => {
    const [x1, y1] = pts[(i + 1) % pts.length], dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / l2)) : 0;
    return Math.hypot(x0 + dx * t, y0 + dy * t);
  }));
  /* the outline cut in pieces of 0.02 mm or less, each {ds mm, v = (z x q).n mm, push =
   * n . q / |q|}. (z x q).n runs linearly along a straight face, hence the split. Round
   * arcs come as chords of a 720-gon or finer, and a chord's v runs from -len/2 to +len/2
   * though the arc it stands for has v = 0: so a piece whose |v| is under the largest a
   * 720-gon chord can give at its radius, |q| tan(pi/720), carries no torque. A true face
   * loses only the bit by its neutral point, (|q| pi/720)^2 / 2 mm^2. */
  const ROUND_V = Math.tan(Math.PI / 720) * 1.01;
  function pieces(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const [a, b] = pts[i], [c, d] = pts[(i + 1) % pts.length]; area += a * d - c * b; }
    const s = area > 0 ? 1 : -1, out = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length], dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
      if (!(len > 0)) continue;
      const nx = s * dy / len, ny = -s * dx / len, k = Math.max(1, Math.ceil(len / 0.02));
      for (let j = 0; j < k; j++) {
        const t = (j + 0.5) / k, mx = x0 + dx * t, my = y0 + dy * t, q = Math.hypot(mx, my) || 1, v = -my * nx + mx * ny;
        out.push({ds: len / k, v: Math.abs(v) > ROUND_V * q ? v : 0, push: (nx * mx + ny * my) / q});
      }
    }
    return out;
  }
  /* sum of ds (z x q).n over the faces loaded turning one way and the other (mm^2) */
  function lever(pts) {
    let ccw = 0, cw = 0;
    for (const {ds, v} of pieces(pts)) { if (v > 0) ccw += ds * v; else cw -= ds * v; }
    return Math.min(ccw, cw);
  }
  /* torque the hub carries, N*m: p in Pa, L and size in mm */
  function capacity(kind, size, detail, L, p) {
    const pts = outline(kind, size, detail), P = PROFILES[kind] || PROFILES.round;
    if (kind === "round") { const r = size / 2; return MU * FIT_FRICTION * p * TAU * r * L * r * 1e-9; }
    return (P.teeth ? SHARE_TEETH : 1) * p * L * lever(pts) * 1e-9;
  }

  /* the faces loaded turning one way: count of separate patches and their total outward
   * push per unit pressure and depth (sum of ds (n . q / |q|), mm) */
  function loadedFaces(pts, way) {
    const flags = [];
    let out = 0;
    for (const {ds, v, push} of pieces(pts)) {
      const on = way * v > 0;
      if (on) out += ds * push;
      flags.push(on ? ds * way * v : 0);   /* per piece, so a face loaded on half counts */
    }
    /* patches: runs of loaded pieces; slivers under 10% of the biggest patch's lever
     * don't count */
    const runs = [];
    const start = flags.findIndex(f => !f);
    for (let k = 0, run = 0; k < flags.length; k++) {
      const f = flags[(Math.max(0, start) + k) % flags.length];
      if (f) run += f; else if (run) { runs.push(run); run = 0; }
      if (k === flags.length - 1 && run) runs.push(run);
    }
    const big = Math.max(0, ...runs), patches = runs.filter(r => r >= 0.1 * big).length;
    return {patches, out};
  }
  /* hub burst stress, Pa: torque T N*m, outer radius rOut mm, hub radius hubRoot mm,
   * depth L mm, yield p Pa (the round shaft's fit pressure is 10% of it) */
  function burst(kind, size, detail, L, T, hubRoot, p) {
    const pts = outline(kind, size, detail), rOut = radiusOf(pts), t = hubRoot - rOut;
    if (!(t > 0) || !(L > 0)) return {stress: Infinity, loads: 0};
    if (kind === "round") {
      const q = FIT_FRICTION * p, ro = hubRoot, ri = rOut;
      return {stress: q * (ro * ro + ri * ri) / (ro * ro - ri * ri), loads: 0};
    }
    const P0 = PROFILES[kind] || PROFILES.round, share = P0.teeth ? SHARE_TEETH : 1;
    let worst = {stress: 0, loads: 0};
    for (const way of [1, -1]) {
      const f = loadedFaces(pts, way), lev = way > 0 ? leverWay(pts, 1) : leverWay(pts, -1);
      if (!(lev > 0) || !(f.out > 0)) continue;
      const pressure = T * 1e9 / (share * L * lev);            /* Pa on the loaded faces */
      const push = pressure * L * f.out * 1e-6;                 /* N outward, all faces */
      const n = Math.max(2, f.patches), a = Math.PI / n, P = push / n, R = (hubRoot + rOut) / 2;
      const N = P / 2 / Math.tan(a), M = P * R / 2 * (1 / a - 1 / Math.tan(a));   /* N, N*mm */
      const stress = (N / (L * t) + 6 * M / (L * t * t)) * 1e6;
      if (stress > worst.stress) worst = {stress, loads: n};
    }
    return worst;
  }
  /* sum of ds (z x q).n over the faces loaded turning one way (mm^2) */
  function leverWay(pts, way) {
    let sum = 0;
    for (const {ds, v} of pieces(pts)) if (way * v > 0) sum += ds * way * v;
    return sum;
  }
  /* printed shaft twist stress, Pa: 16 T / (pi d^3) on the root diameter */
  const twist = (T, rRoot) => 16 * T / (Math.PI * Math.pow(2 * rRoot * 1e-3, 3));

  /* a finite number from a number or a numeric string, else undefined */
  function numberOf(x) {
    const v = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
    return typeof v === "number" && Number.isFinite(v) ? v : undefined;
  }
  /* the step-rounded size between a (passes) and b (fails) nearest b that passes:
   * halvings to SIZE_STEP, then the whole step nearest b that passes */
  function edge(ok, a, b) {
    while (Math.abs(b - a) > SIZE_STEP / 2) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
    const toB = +((b > a ? Math.ceil(a / SIZE_STEP - 1e-9) : Math.floor(a / SIZE_STEP + 1e-9)) * SIZE_STEP).toFixed(2);
    const toA = +((b > a ? Math.floor(a / SIZE_STEP + 1e-9) : Math.ceil(a / SIZE_STEP - 1e-9)) * SIZE_STEP).toFixed(2);
    return toB > 0 && ok(toB) ? toB : toA > 0 && ok(toA) ? toA : a;
  }
  /* the smallest size in [lo, hi] mm where ok holds (its first passing point on a log
   * grid, then the edge below it), or null; down: the largest instead */
  function solveSize(ok, lo, hi, down) {
    if (!(lo > 0) || !(hi >= lo)) return null;
    const n = hi > lo ? SIZE_GRID : 1, q = n > 1 ? Math.pow(hi / lo, 1 / (n - 1)) : 1;
    const at = i => (down ? hi / Math.pow(q, i) : lo * Math.pow(q, i));
    for (let i = 0; i < n; i++) {
      const s = i === n - 1 ? (down ? lo : hi) : at(i);
      if (!ok(s)) continue;
      return i === 0 ? s : edge(ok, s, at(i - 1));
    }
    return null;
  }
  /* the smallest size the tool can form a kind in, with its auto detail (mm) */
  function smallestSize(kind, tool) {
    const P = PROFILES[kind] || PROFILES.round;
    const ok = s => { const d = autoDetail(kind, s, tool); return suits(kind, s, d) && d >= minDetail(kind, tool) - 1e-9 && (kind !== "ptrilobe" || FLAT_OF_SIZE * s >= 2 * (tool || 0) - 1e-9); };
    return P.detail || kind === "ptrilobe" ? solveSize(ok, SIZE_FLOOR, 1000) || SIZE_FLOOR : SIZE_FLOOR;
  }
  /* g: {Tin N*m, target, yield Pa, ratio, rpm, hubRoot mm (the hub's outer radius: a sun's
   * root), hubName (the gear in messages), wall mm, depth mm, fit mm (hole
   * minus shaft), tool mm
   * (nozzle or end mill), allowed: [kinds], kind, size, detail (null = auto), printFlat (the shaft is
   * printed flat side down, in the gear material), stock (pick from STOCK_SIZES)}. Returns the pick,
   * its checks and problems. allowed left out = every profile; an empty list = none.
   * A locked size is the only size the auto pick tries, else the smallest that passes,
   * solved to 0.01 mm; a locked detail counts only with
   * a locked kind, since it means a flat on one profile and a lobe on another. Numbers
   * may come as strings; anything not a finite number counts as not given. */
  function design(input) {
    const g = Object.assign({}, input);
    for (const k of ["Tin", "target", "yield", "ratio", "rpm", "hubRoot", "wall", "depth", "tool", "size", "detail", "fit"]) g[k] = numberOf(g[k]);
    const print = !!g.printFlat;
    const problems = [], allowed = (Array.isArray(g.allowed) ? g.allowed : Object.keys(PROFILES)).filter(k => PROFILES[k] && (!print || printable(k)));
    if (!allowed.length && !(g.kind && PROFILES[g.kind])) problems.push("No shaft profile allowed: tick one under Allowed shaft auto-profiles" + (print ? " that prints flat side down" : "") + ".");
    if (!(g.yield > 0)) problems.push("Shaft check needs the gear material's yield strength.");
    const hub = g.hubName || "the gear";   /* the gear round the shaft, in messages */
    if (!(g.hubRoot > 0)) problems.push("Shaft check needs " + hub + "'s root radius.");
    const slopFirst = Math.abs(g.ratio || 0) < SLOP_RATIO || (g.rpm || 0) >= FAST_RPM;
    const order = (slopFirst ? CENTERED_FIRST : SIMPLE_FIRST).filter(k => allowed.includes(k));
    const rMax = g.hubRoot - (g.wall || 0) - (g.fit > 0 ? g.fit / 2 : 0), T = Math.abs(g.Tin || 0), target = g.target > 0 ? g.target : 1.5, L = g.depth;
    const detailLocked = k => g.detail > 0 && k === g.kind;
    const det = (k, s) => (detailLocked(k) ? g.detail : autoDetail(k, s, g.tool));
    /* a printable trilobe's flats: 2 tool lines wide at least */
    const flatOk = (k, s) => k !== "ptrilobe" || FLAT_OF_SIZE * s >= 2 * (g.tool || 0) - 1e-9;
    const fits = (k, s) => suits(k, s, det(k, s)) && flatOk(k, s) && det(k, s) >= minDetail(k, g.tool) - 1e-9 && radiusOf(outline(k, s, det(k, s))) <= rMax + 1e-9;
    const checks = (k, s, d) => {
      const c = capacity(k, s, d, L, g.yield), b = burst(k, s, d, L, T, g.hubRoot, g.yield);
      const out = {capacity: c, hold: T > 0 ? c / T : Infinity, burst: b.stress > 0 ? g.yield / b.stress : Infinity, loads: b.loads, burstStress: b.stress, twist: Infinity, twistStress: 0};
      if (print) { out.twistStress = twist(T, rootOf(outline(k, s, d))); out.twist = out.twistStress > 0 ? g.yield / Math.sqrt(3) / out.twistStress : Infinity; }
      out.sf = Math.min(out.hold, out.burst, out.twist);
      return out;
    };
    const sf = (k, s) => checks(k, s, det(k, s)).sf;
    /* the smallest passing size of each kind: the locked one, a stock one, or solved */
    const room = Math.max(2 * rMax, 0), found = {};
    const smallest = k => {
      if (k in found) return found[k];
      const pass = s => fits(k, s) && sf(k, s) >= target;
      if (g.size > 0) return (found[k] = pass(g.size) ? g.size : null);
      if (g.stock) return (found[k] = STOCK_SIZES.find(pass) || null);
      const lo = smallestSize(k, g.tool);
      return (found[k] = room >= lo ? solveSize(pass, lo, room) : null);
    };
    /* none passes: the biggest that fits the room */
    const biggest = k => (g.stock ? [...STOCK_SIZES].reverse().find(s => fits(k, s)) : room >= smallestSize(k, g.tool) ? solveSize(s => fits(k, s), smallestSize(k, g.tool), room, true) : null) || null;
    let kind = g.kind && PROFILES[g.kind] ? g.kind : null, why = "";
    if (!kind) {
      for (const k of order) if (smallest(k)) { kind = k; break; }
      if (!kind) { kind = order[0] || "d"; why = "none carries it"; }
    }
    const P = PROFILES[kind];
    let size = g.size > 0 ? g.size : (smallest(kind) || biggest(kind) || (g.stock ? STOCK_SIZES[0] : smallestSize(kind, g.tool)));
    const detail = det(kind, size);
    if (g.detail > 0 && !g.kind) problems.push("Shaft detail " + (+g.detail.toFixed(2)) + " mm is locked but the profile is auto, so it's not used: lock the profile too, or unlock the detail.");
    const pts = outline(kind, size, detail), rOut = radiusOf(pts), rRoot = rootOf(pts);
    const C = checks(kind, size, detail), cap = C.capacity, SF = C.sf;
    if (!(L > 0)) problems.push("Shaft depth " + (+(+L).toFixed(2)) + " mm: " + hub + " has no depth for it.");
    if (rOut > rMax + 1e-9) problems.push("Shaft " + P.name + " " + (+size.toFixed(2)) + " mm reaches " + (+(2 * rOut).toFixed(2)) + " mm across; " + hub + " takes " + (+(2 * rMax).toFixed(2)) + " mm max with a " + (+(+g.wall).toFixed(2)) + " mm wall" + (g.fit > 0 ? " and a " + (+g.fit.toFixed(3)) + " mm fit" : "") + ".");
    if (print && !printable(kind)) problems.push(P.name + " shaft has no flat side to print it on: " + (kind === "trilobe" ? "pick Printable trilobe" : "make it on a lathe") + ", or untick 3DP, flat side down.");
    if (!flatOk(kind, size)) problems.push("Printable trilobe " + (+size.toFixed(2)) + " mm: its flats are " + (+(FLAT_OF_SIZE * size).toFixed(2)) + " mm wide, under 2 tool lines (" + (+(2 * g.tool).toFixed(2)) + " mm).");
    if (P.detail && !suits(kind, size, detail)) problems.push("Shaft " + DETAIL_NAMES[P.detail].toLowerCase() + " " + (+detail.toFixed(2)) + " mm doesn't suit a " + (+size.toFixed(2)) + " mm " + P.name.toLowerCase() + " shaft.");
    else if (P.detail && detail < minDetail(kind, g.tool) - 1e-9) problems.push("Shaft " + DETAIL_NAMES[P.detail].toLowerCase() + " " + (+detail.toFixed(2)) + " mm is finer than the " + g.tool + " mm tool makes; " + (+minDetail(kind, g.tool).toFixed(2)) + " mm min.");
    const tail = why ? "; no allowed profile reaches it" : "";
    if (C.hold < target - 1e-9) problems.push("Shaft " + P.name + " " + (+size.toFixed(2)) + " mm holds " + (+cap.toFixed(3)) + " N\u00b7m in " + hub + ": SF " + (+C.hold.toFixed(2)) + " < " + target + tail + ".");
    if (C.burst < target - 1e-9) problems.push(hub.charAt(0).toUpperCase() + hub.slice(1) + "'s hub round the " + P.name.toLowerCase() + " shaft bursts: " + (+(C.burstStress / 1e6).toFixed(2)) + " MPa, SF " + (+C.burst.toFixed(2)) + " < " + target + tail + ".");
    if (C.twist < target - 1e-9) problems.push("Printed " + P.name.toLowerCase() + " shaft twists off: " + (+(C.twistStress / 1e6).toFixed(2)) + " MPa shear, SF " + (+C.twist.toFixed(2)) + " < " + target + tail + ".");
    return {kind, name: P.name, size, detail, detailName: P.detail ? DETAIL_NAMES[P.detail] : "", depth: L, outline: pts, rOut, rRoot, capacity: cap, sf: SF,
            holdSf: C.hold, burstSf: C.burst, burstStress: C.burstStress, burstLoads: C.loads, twistSf: C.twist, twistStress: C.twistStress,
            flatWidth: kind === "ptrilobe" ? FLAT_OF_SIZE * size : 0, printed: print, pressed: !!P.pressed, order, slopFirst, rMax, problems};
  }
  /* the hole in the hub for shaft s and fit (hole minus shaft, mm): the outline offset
   * outward by fit / 2 along each normal, with round corners (Clipper), so a flat stays
   * flat and every face gets the same clearance; for a pressed knurl a round hole at its
   * root. Clipper works in integers: HOLE_SCALE units per mm, corners within 0.25 um */
  const HOLE_SCALE = 1e6;
  function clipper() {
    const lib = root.ClipperLib || (typeof require === "function" ? require("clipper-lib") : null);
    if (!lib) throw new Error("shaft hole: the Clipper library (clipper-lib) is not loaded");
    return lib;
  }
  function hole(s, fit) {
    if (s.pressed) return circle(s.rRoot + fit / 2);
    if (!(fit > 0)) return s.outline.slice();
    const lib = clipper(), path = s.outline.map(([x, y]) => ({X: Math.round(x * HOLE_SCALE), Y: Math.round(y * HOLE_SCALE)}));
    const offset = new lib.ClipperOffset(2, 0.25e-3 * HOLE_SCALE), solution = [];
    offset.AddPath(path, lib.JoinType.jtRound, lib.EndType.etClosedPolygon);
    offset.Execute(solution, fit / 2 * HOLE_SCALE);
    if (!solution.length) throw new Error("shaft hole: the offset came out empty");
    let best = solution[0];
    for (const p of solution) if (Math.abs(lib.Clipper.Area(p)) > Math.abs(lib.Clipper.Area(best))) best = p;
    const pts = best.map(q => [q.X / HOLE_SCALE, q.Y / HOLE_SCALE]);
    return lib.Clipper.Area(best) < 0 ? pts.reverse() : pts;   /* counter-clockwise, as the outline */
  }

  /* across a shaft at its widest, mm, with its auto detail for the tool */
  const acrossOf = (kind, size, tool) => 2 * radiusOf(outline(kind, size, autoDetail(kind, size, tool)));
  /* a hub sized round its shaft, for a gear with no root to fit in (a bevel gear): radius
   * 1.6 x the shaft's (a hub 0.6 shaft radii thick), or 2 walls round it, whichever is
   * bigger; 2 hub radii deep */
  const HUB_OF_SHAFT = 1.6;
  const hubOf = (rOut, wall) => Math.max(HUB_OF_SHAFT * rOut, rOut + 2 * wall);
  /* the shaft and its hub, sized together: the smallest shaft whose hub holds it.
   * o: {T N*m, target, yield Pa, ratio, rpm, tool mm, wall mm (smallest wall), kind,
   * size (null = auto), min (mm: no smaller), allowed, printFlat, stock, hubName}.
   * Returns design()'s result
   * with rh, the hub radius in mm */
  function inHub(o) {
    const base = {Tin: o.T, target: o.target, yield: o.yield, ratio: o.ratio, rpm: o.rpm, tool: o.tool, wall: o.wall, kind: o.kind || null,
                  allowed: o.allowed, printFlat: o.printFlat, stock: o.stock, fit: 0, hubName: o.hubName};
    /* the kind from a roomy hub, then the size with the hub round it */
    const first = design(Object.assign({}, base, {hubRoot: 1000, depth: 10, size: o.size || null}));
    const kind = o.kind || first.kind, target = o.target > 0 ? o.target : 1.5;
    const at = s => { const rh = hubOf(acrossOf(kind, s, o.tool) / 2, o.wall || 0); return Object.assign(design(Object.assign({}, base, {kind, size: s, hubRoot: rh, depth: 2 * rh})), {rh}); };
    if (o.size > 0) return at(o.size);
    const pass = s => at(s).sf >= target;
    const hi = Math.max(30, 4 * first.size);   /* none passes: the biggest tried */
    const lo = Math.max(smallestSize(kind, o.tool), o.min > 0 ? o.min : 0);
    const size = o.stock ? (STOCK_SIZES.find(s => s >= Math.max(first.size, lo) - 1e-9 && pass(s)) || STOCK_SIZES[STOCK_SIZES.length - 1])
                         : (solveSize(pass, lo, Math.max(hi, lo)) || Math.max(hi, lo));
    return at(size);
  }
  const api = {PROFILES, STOCK_SIZES, SIZE_FLOOR, SIZE_STEP, smallestSize, solveSize, hubOf, inHub, acrossOf, PRINTABLE, FLAT_OF_SIZE, printable, burst, twist, minDetail, suits, SIMPLE_FIRST, CENTERED_FIRST, SLOP_RATIO, FAST_RPM, outline, capacity, lever, design, hole, radiusOf, rootOf};
  root.gbox = root.gbox || {};
  root.gbox.inputShaft = api;
  root.gbox.splitShaft = api;   /* the name the split ring page used before the move */
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
