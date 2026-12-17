/* Input shaft profile in sun 1's bottom face: the shape, how much torque it carries in
 * the gear material, and the auto pick. No DOM, so node tests can load it.
 *
 * Profiles (size: the shaft's outer diameter, or across flats for hex and square):
 *   round     plain cylinder; holds by friction only (glue or a set screw)
 *   d         one flat, depth "flat" mm
 *   dd        two flats, each "flat" mm deep
 *   hex, square
 *   trilobe   three lobes, r = size/2 - e + e cos(3 theta), e = "lobe" mm (a P3G-like
 *             polygon; DIN 32711 gives the exact curve)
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
 * Auto pick: the first allowed profile, in the order below, with a standard size that
 * reaches the target safety factor and leaves `wall` mm of sun 1 under its root. Input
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
  const SIZES = [2, 2.5, 3, 3.175, 4, 5, 6, 6.35, 8, 10, 12, 14, 15, 16, 20, 25, 30];
  const PROFILES = {
    round: {name: "Round", detail: null},
    d: {name: "D", detail: "flat", auto: s => +(0.1 * s).toFixed(2), centers: false},
    dd: {name: "Double D", detail: "flat", auto: s => +(0.1 * s).toFixed(2), centers: true},
    hex: {name: "Hex", detail: null, centers: true},
    square: {name: "Square", detail: null, centers: true},
    trilobe: {name: "Trilobe", detail: "lobe", auto: s => +(s / 30).toFixed(2), centers: true},
    spline: {name: "Splined", detail: "module", auto: s => (s >= 12 ? 0.8 : 0.5), centers: true, teeth: true},
    serrated: {name: "Serrated", detail: "pitch", auto: s => (s >= 10 ? 1 : 0.6), centers: true, teeth: true},
    knurled: {name: "Knurled", detail: "pitch", auto: () => 0.8, centers: true, teeth: true, pressed: true}
  };
  const SIMPLE_FIRST = ["d", "dd", "hex", "square", "trilobe", "serrated", "spline", "knurled", "round"];
  const CENTERED_FIRST = ["trilobe", "spline", "serrated", "knurled", "hex", "square", "dd", "d", "round"];
  const DETAIL_NAMES = {flat: "Flat", lobe: "Lobe", module: "Module", pitch: "Pitch"};
  /* smallest detail the nozzle or end mill can form (tool mm): a flat as deep as the
   * tool, lobes a tool high peak to valley, spline teeth a tool deep, serrations a tool
   * wide; a knurl's hole is round, so any tool will do */
  const MIN_DETAIL = {d: t => t, dd: t => t, trilobe: t => t / 2, spline: t => t, serrated: t => 2 * t};
  const minDetail = (kind, tool) => (MIN_DETAIL[kind] ? MIN_DETAIL[kind](tool || 0) : 0);
  const autoDetail = (kind, size, tool) => { const P = PROFILES[kind]; return P.auto ? Math.max(P.auto(size), +minDetail(kind, tool).toFixed(2)) : 0; };
  /* the detail suits the size: flats and lobes under a quarter of it, 6 spline teeth or
   * more, 8 serrations or knurl teeth or more */
  function suits(kind, size, detail) {
    if (kind === "d" || kind === "dd") return detail > 0 && detail <= size / 4;
    if (kind === "trilobe") return detail > 0 && 2 * detail <= size / 4;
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
  /* z trapezoid teeth between rRoot and rTip, flank half angle phi, tooth as wide as the
   * gap at the middle radius */
  function teeth(z, rTip, rRoot, phi) {
    const out = [], rMid = (rTip + rRoot) / 2, half = Math.PI / (2 * z);
    const w = r => Math.max(0.02 * half, half - (r - rMid) * Math.tan(phi) / r);   /* tooth half angle at r */
    for (let k = 0; k < z; k++) {
      const a = TAU * k / z, g = a + Math.PI / z;   /* tooth center, gap center */
      const wr = w(rRoot), wt = w(rTip);
      out.push([rRoot * Math.cos(a - wr), rRoot * Math.sin(a - wr)], [rTip * Math.cos(a - wt), rTip * Math.sin(a - wt)],
               [rTip * Math.cos(a + wt), rTip * Math.sin(a + wt)], [rRoot * Math.cos(a + wr), rRoot * Math.sin(a + wr)]);
      const gw = Math.PI / z - wr;   /* root land to the next tooth */
      if (gw > 1e-6) out.push([rRoot * Math.cos(g), rRoot * Math.sin(g)]);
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
      case "trilobe": return Array.from({length: 720}, (_, i) => { const t = TAU * i / 720, q = r - detail + detail * Math.cos(3 * t); return [q * Math.cos(t), q * Math.sin(t)]; });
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
  /* sum of ds (z x q).n over the faces loaded turning one way and the other (mm^2) */
  function lever(pts) {
    let ccw = 0, cw = 0, area = 0;
    for (let i = 0; i < pts.length; i++) { const [a, b] = pts[i], [c, d] = pts[(i + 1) % pts.length]; area += a * d - c * b; }
    const s = area > 0 ? 1 : -1;
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length], dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
      if (!(len > 0)) continue;
      /* (z x q).n runs linearly along a straight face, so split long faces */
      const nx = s * dy / len, ny = -s * dx / len, pieces = Math.max(1, Math.ceil(len / 0.02));
      for (let j = 0; j < pieces; j++) {
        const t = (j + 0.5) / pieces, mx = x0 + dx * t, my = y0 + dy * t, v = -my * nx + mx * ny;
        if (v > 0) ccw += len / pieces * v; else cw -= len / pieces * v;
      }
    }
    return Math.min(ccw, cw);
  }
  /* torque the hub carries, N*m: p in Pa, L and size in mm */
  function capacity(kind, size, detail, L, p) {
    const pts = outline(kind, size, detail), P = PROFILES[kind] || PROFILES.round;
    if (kind === "round") { const r = size / 2; return MU * FIT_FRICTION * p * TAU * r * L * r * 1e-9; }
    return (P.teeth ? SHARE_TEETH : 1) * p * L * lever(pts) * 1e-9;
  }

  /* g: {Tin N*m, target, yield Pa, ratio, rpm, sunRoot mm, wall mm, depth mm, tool mm
   * (nozzle or end mill), allowed: [kinds], kind, size, detail (null = auto)}. Returns the pick, its checks and
   * problems. */
  function design(g) {
    const problems = [], allowed = (g.allowed && g.allowed.length ? g.allowed : Object.keys(PROFILES)).filter(k => PROFILES[k]);
    const slopFirst = Math.abs(g.ratio || 0) < SLOP_RATIO || (g.rpm || 0) >= FAST_RPM;
    const order = (slopFirst ? CENTERED_FIRST : SIMPLE_FIRST).filter(k => allowed.includes(k));
    const rMax = g.sunRoot - g.wall, T = Math.abs(g.Tin || 0), target = g.target || 1.5, L = g.depth;
    const det = (k, s) => (g.detail > 0 && k === g.kind ? g.detail : autoDetail(k, s, g.tool));
    const fits = (k, s) => suits(k, s, det(k, s)) && radiusOf(outline(k, s, det(k, s))) <= rMax + 1e-9;
    const sf = (k, s) => { const c = capacity(k, s, det(k, s), L, g.yield); return T > 0 ? c / T : Infinity; };
    const smallest = k => SIZES.find(s => fits(k, s) && sf(k, s) >= target) || null;
    let kind = g.kind && PROFILES[g.kind] ? g.kind : null, why = "";
    if (!kind) {
      for (const k of order) if (smallest(k)) { kind = k; break; }
      if (!kind) { kind = order[0] || "d"; why = "none carries it"; }
    }
    const P = PROFILES[kind];
    let size = g.size > 0 ? g.size : (smallest(kind) || [...SIZES].reverse().find(s => fits(kind, s)) || SIZES[0]);
    const detail = g.detail > 0 ? g.detail : autoDetail(kind, size, g.tool);
    const pts = outline(kind, size, detail), rOut = radiusOf(pts), rRoot = rootOf(pts);
    const cap = capacity(kind, size, detail, L, g.yield), SF = T > 0 ? cap / T : Infinity;
    if (!(L > 0)) problems.push("Shaft depth " + (+(+L).toFixed(2)) + " mm: sun 1 has no room under its pin hole.");
    if (rOut > rMax + 1e-9) problems.push("Shaft " + P.name + " " + (+size.toFixed(2)) + " mm reaches " + (+(2 * rOut).toFixed(2)) + " mm across; sun 1 takes " + (+(2 * rMax).toFixed(2)) + " mm max with a " + g.wall + " mm wall.");
    if (P.detail && !suits(kind, size, detail)) problems.push("Shaft " + DETAIL_NAMES[P.detail].toLowerCase() + " " + (+detail.toFixed(2)) + " mm doesn't suit a " + (+size.toFixed(2)) + " mm " + P.name.toLowerCase() + " shaft.");
    else if (detail < minDetail(kind, g.tool) - 1e-9) problems.push("Shaft " + DETAIL_NAMES[P.detail].toLowerCase() + " " + (+detail.toFixed(2)) + " mm is finer than the " + g.tool + " mm tool makes; " + (+minDetail(kind, g.tool).toFixed(2)) + " mm min.");
    if (SF < target - 1e-9) problems.push("Shaft " + P.name + " " + (+size.toFixed(2)) + " mm holds " + (+cap.toFixed(3)) + " N\u00b7m in sun 1: SF " + (+SF.toFixed(2)) + " < " + target + (why ? "; no allowed profile reaches it" : "") + ".");
    return {kind, name: P.name, size, detail, detailName: P.detail ? DETAIL_NAMES[P.detail] : "", depth: L, outline: pts, rOut, rRoot, capacity: cap, sf: SF,
            pressed: !!P.pressed, order, slopFirst, rMax, problems};
  }
  /* the hole in sun 1 for shaft s and fit (hole minus shaft, mm): the outline grown by
   * fit / 2, or for a pressed knurl a round hole at its root */
  function hole(s, fit) {
    if (s.pressed) return circle(s.rRoot + fit / 2);
    return s.outline.map(([x, y]) => { const r = Math.hypot(x, y) || 1; return [x * (r + fit / 2) / r, y * (r + fit / 2) / r]; });
  }

  const api = {PROFILES, SIZES, minDetail, suits, SIMPLE_FIRST, CENTERED_FIRST, SLOP_RATIO, FAST_RPM, outline, capacity, lever, design, hole, radiusOf, rootOf};
  root.gbox = root.gbox || {};
  root.gbox.splitShaft = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
