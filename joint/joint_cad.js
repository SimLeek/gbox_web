/* Joint only: the oval joint's parts as exact CAD solids, for the 3D view, the STL files and
 * STEP files, with lib/cad.js (replicad on OpenCascade; docs/cad.md).
 *
 * Built from what joint_calc.js design() returns, the same parts as joint_solids.js (the
 * manifold-3d mesh build the tests check clearances with), but exact: curves are true curves
 * (no facets, no FACET_TOL growth), the bevel a spline through the calc's points, the sleeve
 * smooth skins through the calc's sleeve lines.
 *
 *   head:   one profile (quarter ellipse, the end's side, the bevel, the tube) turned round z
 *           as one exact NURBS surface squeezed in y to the oval, less the bore and the
 *           anchors' holes, all cut in one boolean;
 *   socket: the same for the socket's outline, less the hollow, the bore and the holes;
 *   cap:    the shell between the socket's hollow and the running surface, to the rim;
 *   sleeve: a band between two smooth skins, less a clear hole per clamp screw, with a
 *           strap per tie-in clamp.
 *
 * Fast and slow (docs/cad.md keeps the list of what's slow and why): mode "fast", for the
 * view, leaves the straps as their own solids beside the sleeve (their legs end inside its
 * wall, joint_calc.js strapEnds, so it looks the same); mode "slow", for export, joins them in
 * one boolean, so a slicer gets one solid.
 *
 * build(cad, S, opts) is synchronous, with cad from lib/cad.js load(); buildLoaded(S, opts)
 * loads first (what a worker of lib/jobs.js runs). No DOM. */
"use strict";
(function (root) {
const JC = typeof module !== "undefined" ? require("./joint_calc.js") : root.gbox.joint;
const PR = typeof module !== "undefined" ? require("../lib/progress.js") : root.gbox.progress;
const CAD = typeof module !== "undefined" ? require("../lib/cad.js") : root.gbox.cad;
const {VIEW_TOLERANCE, VIEW_ANGLE, FILE_TOLERANCE, FILE_ANGLE} = CAD;
/* the sleeve's skins: through the calc's sleeve lines (as the view's), each resampled evenly
 * to SLEEVE_ROWS (the calc's rows bunch at the clamps, and a smooth skin through them swings) */
const SLEEVE_COLUMNS = 48, SLEEVE_ROWS = 40;
const DEG = 180 / Math.PI;

/* ---------- the joint's parts ---------- */
/* a hole of joint_solids.js hole(e, h), as solids to cut (or, a strap, to join), turned to e.th */
function holeSolids(k, e, h) {
  const R = h.d / 2, out = [];
  let pieces;
  if (h.axis === "arc") {
    const wide = h.wide > 0, u0 = h.tilt ? h.u - h.pivot : h.u;
    /* a half ring turned into place (x -> along the limb, y -> inward), with a leg out past
     * the side at each end */
    pieces = [[k.ring(h.R, wide ? {rect: [h.d, h.wide]} : {circle: R}, 180), k.rows([0, -1, 0, u0, 0, 0, -1, h.v, 1, 0, 0, h.z])]];
    [-h.R, h.R].forEach((dz, i) => {
      const L = h.stubs ? h.stubs[i] : 1.5;
      /* (a sleeve strap's leg ends along the sleeve's wall: joint_calc.js strapEnds) */
      if (h.ends) pieces.push([k.leg(h.ends[i].map(([v, l]) => [l, v]), h.wide, h.d), k.translation(u0 - 0.5, h.v, h.z + dz - h.d / 2)]);
      else if (wide) pieces.push([k.box(L, h.wide, h.d), k.translation(u0 - 0.5 + L / 2, h.v, h.z + dz)]);
      else pieces.push([k.cylinder(R, L), k.chain(k.rotation("y", 90), k.translation(u0 - 0.5, h.v, h.z + dz))]);
    });
    const turned = k.rotation("z", e.th * DEG), tilt = h.tilt ? k.chain(k.rotation("z", h.tilt * DEG), k.translation(h.pivot, 0, 0)) : null;
    for (const [s, M] of pieces) out.push(k.moved(s, tilt ? k.chain(M, tilt, turned) : k.chain(M, turned)));
    return out;
  }
  let M, length;
  if (h.axis === "z") { const z0 = Math.min(h.z0, h.z1), z1 = Math.max(h.z0, h.z1); length = z1 - z0; M = k.translation(h.u, h.v, z0); }
  else if (h.axis === "u") { length = h.u1 - h.u0; M = k.chain(k.rotation("y", 90), k.translation(h.u0, h.v, h.z)); }
  else { length = h.v1 - h.v0; M = k.chain(k.rotation("x", -90), k.translation(h.u, h.v0, h.z)); }
  pieces = [[k.cylinder(R, length), M]];
  if (h.round) {
    const ends = h.axis === "u" ? [[h.u0, h.v, h.z], [h.u1, h.v, h.z]] : h.axis === "z" ? [[h.u, h.v, h.z0], [h.u, h.v, h.z1]] : [[h.u, h.v0, h.z], [h.u, h.v1, h.z]];
    for (const p of ends) pieces.push([k.sphere(R), k.translation(p[0], p[1], p[2])]);
  }
  for (const [s, M2] of pieces) out.push(k.moved(s, k.chain(M2, k.rotation("z", e.th * DEG))));
  return out;
}
/* joint_solids.js notches(): a round slot where a line crosses an edge, at height z */
function notchSolids(k, S, z) {
  if (S.sleeve) return [];
  const g = S.geo, d = S.holes.line, R = d / 2;
  return S.lines.map(l => {
    const r = JC.ovalRadius(g.a, g.b, l.th), dth = 1e-4, r1 = JC.ovalRadius(g.a, g.b, l.th + dth);
    const tangent = Math.atan2(r1 * Math.sin(l.th + dth) - r * Math.sin(l.th), r1 * Math.cos(l.th + dth) - r * Math.cos(l.th));
    return k.moved(k.cylinder(R, d), k.chain(k.translation(0, 0, -d / 2), k.rotation("y", 90), k.rotation("z", tangent * DEG), k.translation(r * Math.cos(l.th), r * Math.sin(l.th), z)));
  });
}
/* outline builder in (r, z): segments line, arc, quarterEllipse, spline */
function outline(start) {
  const segs = [];
  let at = start;
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9;
  return {
    segs,
    lineTo: p => { if (!near(p, at)) segs.push({type: "line", p0: at, p1: p}); at = p; },
    add: (seg, end) => { segs.push(seg); at = end; },
    at: () => at
  };
}
/* the head's outline: a quarter ellipse up from the tip, the end's side past its anchors, the
 * bevel to the tube, the tube to zTop, the top, and down the axis */
function headProfile(g) {
  const taX = g.ta !== undefined ? g.ta : g.a, o = outline([0, 0]);
  o.add({type: "quarterEllipse", A: g.a, C: g.c, zc: g.c}, [g.a, g.c]);
  if (g.bevelW > 0) {
    const pts = (g.bevel || []).map(([r, w]) => [r, g.zEndTop + w]);
    o.lineTo(pts[0]);
    o.add({type: "spline", pts}, pts[pts.length - 1]);
  }
  o.lineTo([taX, g.zTop]); o.lineTo([0, g.zTop]); o.lineTo([0, 0]);
  return o.segs;
}
/* the socket's outline: the tube from zBot, the bevel to the end, the end's side to the rim,
 * its outer edge square or rounded (rr), the rim, and down the axis */
function socketProfile(g, rr) {
  const taX = g.ta !== undefined ? g.ta : g.a, o = outline([0, g.zBot]);
  o.lineTo([taX, g.zBot]);
  if (g.bevelW > 0) {
    const pts = (g.bevel || []).map(([r, w]) => [r, g.zEndBot - w]).reverse();
    o.lineTo(pts[0]);
    o.add({type: "spline", pts}, pts[pts.length - 1]);
  }
  if (rr > 0) {
    o.lineTo([g.a, g.hs - rr]);
    o.add({type: "arc", center: [g.a - rr, g.hs - rr], r: rr, from: 0, to: Math.PI / 2}, [g.a - rr, g.hs]);
  } else o.lineTo([g.a, g.hs]);
  o.lineTo([0, g.hs]); o.lineTo([0, g.zBot]);
  return o.segs;
}
const ellipsoidAt = (k, A, B, C, zc) => k.moved(k.ellipsoid(A, B, C), k.translation(0, 0, zc));
const prismAt = (k, A, B, z0, z1) => k.moved(k.ovalPrism(A, B, z1 - z0), k.translation(0, 0, z0));

function headSolid(k, S) {
  const g = S.geo, tools = [];
  if (!g.headSolid) tools.push(prismAt(k, g.boreA, g.boreB, g.c, g.zTop + 1));
  for (const an of S.lines.map(l => l.ear).concat(S.ties.map(t => t.head))) for (const h of an.holes) tools.push(...holeSolids(k, an, h));
  tools.push(...notchSolids(k, S, g.c));
  return k.cutAll(k.ovalRevolve(headProfile(g), g.b / g.a), tools);
}
function socketSolid(k, S) {
  const g = S.geo;
  const outer = S.sleeve || g.bevelW > 0 ? k.ovalRevolve(socketProfile(g, S.sleeve ? JC.rimRound(S.sleeve) : 0), g.b / g.a) : prismAt(k, g.Ao, g.Bo, g.zBot, g.hs);
  const tools = [ellipsoidAt(k, g.a + g.gap, g.b + g.gap, g.c + g.gap, g.c)];
  if (!g.headSolid && g.boreA > 0) tools.push(prismAt(k, g.boreA, g.boreB, g.zBot - 1, -g.gap - g.floor));
  for (const t of S.ties) for (const h of t.base.holes) tools.push(...holeSolids(k, t.base, h));
  tools.push(...notchSolids(k, S, g.hs));
  return k.cutAll(outer, tools);
}
function capSolid(k, S) {
  const g = S.geo;
  if (!(S.cap && g.tc > 0)) return null;
  const shell = ellipsoidAt(k, g.a + g.gap, g.b + g.gap, g.c + g.gap, g.c), h = g.hs + g.gap + 1;
  const below = k.moved(k.box(4 * g.Ao, 4 * g.Bo, h), k.translation(0, 0, -g.gap - 1 + h / 2));
  return k.boolean("cut", k.boolean("common", shell, [below]), [ellipsoidAt(k, g.a + g.gc, g.b + g.gc, g.c + g.gc, g.c)]);
}
/* the sleeve at rest: {body (the band less its screw holes), straps (solids)} */
function sleeveSolids(k, S, rows) {
  const grid = JC.sleeveSurface(S, {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]}, SLEEVE_COLUMNS);
  const columns = side => side.map(col => (rows === 0 ? col : CAD.resample(col, rows || SLEEVE_ROWS)));
  let body = k.band(columns(grid.outer), columns(grid.inner));
  /* a screw's clear hole through the sleeve at each screw clamp, square to the side */
  const holes = [];
  for (const cl of S.ties) for (const an of [cl.head, cl.base]) {
    if (!an.screw) continue;
    const clear = an.screw.d + 0.3, L = S.sleeve.t + 3 + Math.max(0, (an.rTop || an.r) - an.r);
    holes.push(k.moved(k.cylinder(clear / 2, L), k.chain(k.rotation("y", 90), k.translation(an.r - 1, 0, an.zScrew), k.rotation("z", an.th * DEG))));
  }
  body = k.cutAll(body, holes);
  /* each strap its half ring and two legs joined (small, quick), so a slow build joins 8 to the sleeve, not 24 */
  const straps = S.ties.flatMap(cl => [cl.head, cl.base]).filter(an => an.strap).map(an => { const p = holeSolids(k, an, an.strap); return k.boolean("fuse", p[0], p.slice(1)); });
  return {body, straps};
}

/* the parts. opts: mode "fast" (the view: straps beside the sleeve) or "slow" (export: joined
 * in one boolean); step true: each part's STEP text too; tolerance, angle: the mesh's (mm,
 * rad; default the view's, or the files' with step). Returns {head, socket, cap, sleeve:
 * meshes (sleeveShells: the fast sleeve's solids, body first), step: {part: text}, volumes
 * (mm^3), times (ms per operation), mode} */
function build(cad, S, opts) {
  opts = opts || {};
  const slow = opts.mode === "slow", k = CAD.kernel(cad);
  const tolerance = opts.tolerance || (opts.step ? FILE_TOLERANCE : VIEW_TOLERANCE), angle = opts.angle || (opts.step ? FILE_ANGLE : VIEW_ANGLE);
  const t0 = Date.now(), out = {mode: slow ? "slow" : "fast", step: opts.step ? {} : null, volumes: {}, times: k.times};
  try {
    /* the bar's shares, from perf/time_cad.js: head and socket alike, the sleeve's join most */
    const parts = {};
    const step = (f0, f1, name, fn) => PR.part(f0, f1, () => k.part(name, fn), name);
    parts.head = step(0, S.sleeve ? 0.2 : 0.45, "head", () => headSolid(k, S));
    parts.socket = step(S.sleeve ? 0.2 : 0.45, S.sleeve ? 0.35 : 0.85, "socket", () => socketSolid(k, S));
    parts.cap = step(S.sleeve ? 0.35 : 0.85, S.sleeve ? 0.4 : 0.9, "cap", () => capSolid(k, S));
    if (S.sleeve) {
      const sl = step(0.4, slow ? 0.55 : 0.8, "sleeve", () => sleeveSolids(k, S, opts.sleeveRows));
      if (slow) parts.sleeve = step(0.55, 0.9, "sleeve", () => (sl.straps.length ? k.boolean("fuse", sl.body, sl.straps) : sl.body));
      else { parts.sleeve = sl.straps.length ? k.compound([sl.body].concat(sl.straps)) : sl.body; out.sleeveShells = 1 + sl.straps.length; }
    }
    PR.part(0.9, 1, () => {
      for (const [name, shape] of Object.entries(parts)) k.part(name, () => {
        if (!shape) { out[name] = null; return; }
        out[name] = CAD.meshOf(k, shape, tolerance, angle);
        out.volumes[name] = k.volume(shape);
        if (out.step) out.step[name] = k.timed("STEP", () => k.step(shape));
      });
    }, "meshing");
    out.dropped = k.dropped;
    out.totalMs = Date.now() - t0;
    for (const n of Object.keys(out.times)) out.times[n] = Math.round(out.times[n]);
    return out;
  } finally {
    k.free();
  }
}
/* the same with the libraries loaded first: what a worker of lib/jobs.js runs. The bar's
 * listener is kept across the load (lib/progress.js resume) */
function buildLoaded(S, opts) {
  const resume = PR.resume();
  return CAD.load().then(cad => resume(() => build(cad, S, opts)));
}
const api = {build, buildLoaded, SLEEVE_COLUMNS,
             headProfile, socketProfile, holeSolids, notchSolids};
root.gbox = root.gbox || {};
root.gbox.jointCad = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
