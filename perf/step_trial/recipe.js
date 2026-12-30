/* Dev only (STEP library trial): the oval joint's socket and sleeve as a library-neutral CSG
 * tree, built from the same design data joint/joint_solids.js uses (joint_calc.js design()).
 * Each library's adapter turns the leaves into its own shapes and runs the booleans.
 *
 * Differences from joint_solids.js, on purpose: curves are exact (no FACET_TOL growth, no
 * facets), the bevel is a spline through the calc's bevel points, and the sleeve is a loft
 * through its rows (closed splines through the columns) rather than a quad mesh.
 *
 * Matrices are 4x4 row-major affine, as arrays of 16 numbers. Angles in degrees where named
 * "deg", radians otherwise. Lengths in mm. */
"use strict";
const DEG = 180 / Math.PI;

/* ---------- matrices ---------- */
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(A, B) {
  const out = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) out[4 * i + j] += A[4 * i + k] * B[4 * k + j];
  return out;
}
/* chain(M1, M2, ...) applies M1 first, then M2, ... */
const chain = (...ms) => ms.reduce((acc, m) => multiply(m, acc), IDENTITY);
const translation = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
function rotationX(deg) { const c = Math.cos(deg / DEG), s = Math.sin(deg / DEG); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; }
function rotationY(deg) { const c = Math.cos(deg / DEG), s = Math.sin(deg / DEG); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]; }
function rotationZ(deg) { const c = Math.cos(deg / DEG), s = Math.sin(deg / DEG); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
/* manifold's rotate([x, y, z]): about x, then y, then z (fixed axes) */
const eulerXYZ = (x, y, z) => chain(rotationX(x), rotationY(y), rotationZ(z));
/* manifold's 16-number column-major transform to ours */
const fromColumnMajor = c => [c[0], c[4], c[8], c[12], c[1], c[5], c[9], c[13], c[2], c[6], c[10], c[14], 0, 0, 0, 1];
/* a pose {R (3x3 rows), t} from joint_calc.js as a matrix */
const fromPose = T => [T.R[0][0], T.R[0][1], T.R[0][2], T.t[0], T.R[1][0], T.R[1][1], T.R[1][2], T.t[1], T.R[2][0], T.R[2][1], T.R[2][2], T.t[2], 0, 0, 0, 1];

/* ---------- tree ---------- */
const leaf = (prim, params, M) => ({prim, params, M: M || IDENTITY});
const union = kids => ({op: "union", kids});
const cut = (base, tools) => ({op: "cut", kids: [base].concat(tools)});
const common = (a, b) => ({op: "common", kids: [a, b]});
/* a whole subtree moved by M (applied after the leaves' own) */
function moved(node, M) {
  if (node.prim) return Object.assign({}, node, {M: multiply(M, node.M)});
  return Object.assign({}, node, {kids: node.kids.map(k => moved(k, M))});
}
function countLeaves(node) { return node.prim ? 1 : node.kids.reduce((s, k) => s + countLeaves(k), 0); }

/* ---------- the joint's parts ---------- */
const rimRound = sv => Math.max(1, sv.rLow);   /* joint_calc.js rimRound */

/* a hole of joint_solids.js hole(e, h), anchor turned to e.th */
function hole(e, h) {
  const R = h.d / 2;
  let parts;
  if (h.axis === "arc") {
    const wide = h.wide > 0;
    const u0 = h.tilt ? h.u - h.pivot : h.u;
    const place = fromColumnMajor([0, 0, 1, 0, -1, 0, 0, 0, 0, -1, 0, 0, u0, h.v, h.z, 1]);
    parts = [leaf("ring", {R: h.R, section: wide ? {rect: [h.d, h.wide]} : {circle: R}, deg: 180}, place)];
    [-h.R, h.R].forEach((dz, i) => {
      const L = h.stubs ? h.stubs[i] : 1.5;
      if (wide) parts.push(leaf("box", {size: [L, h.wide, h.d]}, translation(u0 - 0.5 + L / 2, h.v, h.z + dz)));
      else parts.push(leaf("cylinder", {h: L, r: R}, chain(rotationY(90), translation(u0 - 0.5, h.v, h.z + dz))));
    });
    let node = union(parts);
    if (h.tilt) node = moved(node, chain(rotationZ(h.tilt * DEG), translation(h.pivot, 0, 0)));
    return moved(node, rotationZ(e.th * DEG));
  }
  let M, length;
  if (h.axis === "z") { const z0 = Math.min(h.z0, h.z1), z1 = Math.max(h.z0, h.z1); length = z1 - z0; M = translation(h.u, h.v, z0); }
  else if (h.axis === "u") { length = h.u1 - h.u0; M = chain(rotationY(90), translation(h.u0, h.v, h.z)); }
  else { length = h.v1 - h.v0; M = chain(rotationX(-90), translation(h.u, h.v0, h.z)); }
  parts = [leaf("cylinder", {h: length, r: R}, M)];
  if (h.round) {
    const ends = h.axis === "u" ? [[h.u0, h.v, h.z], [h.u1, h.v, h.z]] : h.axis === "z" ? [[h.u, h.v, h.z0], [h.u, h.v, h.z1]] : [[h.u, h.v0, h.z], [h.u, h.v1, h.z]];
    for (const p of ends) parts.push(leaf("sphere", {r: R}, translation(p[0], p[1], p[2])));
  }
  return moved(union(parts), rotationZ(e.th * DEG));
}

/* the socket's outer outline in (r, z), closed through the axis: segments line, arc, spline */
function socketProfile(g, rr) {
  const taX = g.ta !== undefined ? g.ta : g.a, tapered = g.bevelW > 0, segs = [];
  let at = [0, g.zBot];
  const lineTo = p => { if (Math.hypot(p[0] - at[0], p[1] - at[1]) > 1e-9) segs.push({type: "line", p0: at, p1: p}); at = p; };
  lineTo([taX, g.zBot]);
  if (tapered) {
    const pts = (g.bevel || []).map(([r, w]) => [r, g.zEndBot - w]).reverse();
    lineTo(pts[0]);
    segs.push({type: "spline", pts});
    at = pts[pts.length - 1];
  }
  if (rr > 0) {
    lineTo([g.a, g.hs - rr]);
    segs.push({type: "arc", center: [g.a - rr, g.hs - rr], r: rr, from: 0, to: Math.PI / 2});
    at = [g.a - rr, g.hs];
  } else lineTo([g.a, g.hs]);
  lineTo([0, g.hs]);
  lineTo([0, g.zBot]);
  return segs;
}

function socket(S) {
  const g = S.geo;
  let outer;
  if (S.sleeve || g.bevelW > 0) outer = leaf("ovalRevolve", {segs: socketProfile(g, S.sleeve ? rimRound(S.sleeve) : 0), squeezeY: g.b / g.a});
  else outer = leaf("ovalPrism", {A: g.Ao, B: g.Bo, h: g.hs - g.zBot}, translation(0, 0, g.zBot));
  const tools = [leaf("ellipsoid", {A: g.a + g.gap, B: g.b + g.gap, C: g.c + g.gap}, translation(0, 0, g.c))];
  if (!g.headSolid && g.boreA > 0) { const z0 = g.zBot - 1, z1 = -g.gap - g.floor; tools.push(leaf("ovalPrism", {A: g.boreA, B: g.boreB, h: z1 - z0}, translation(0, 0, z0))); }
  for (const t of S.ties) for (const h of t.base.holes) tools.push(hole(t.base, h));
  if (!S.sleeve) for (const l of S.lines) tools.push(notch(S, l, g.hs));
  return cut(outer, tools);
}
/* joint_solids.js notches(): a round slot where a line crosses an edge */
function notch(S, l, z) {
  const g = S.geo, d = S.holes.line, R = d / 2;
  const ovalRadius = (A, B, th) => A * B / Math.hypot(B * Math.cos(th), A * Math.sin(th));
  const r = ovalRadius(g.a, g.b, l.th), dth = 1e-4, r1 = ovalRadius(g.a, g.b, l.th + dth);
  const tangent = Math.atan2(r1 * Math.sin(l.th + dth) - r * Math.sin(l.th), r1 * Math.cos(l.th + dth) - r * Math.cos(l.th));
  return leaf("cylinder", {h: d, r: R}, chain(translation(0, 0, -d / 2), rotationY(90), rotationZ(tangent * DEG), translation(r * Math.cos(l.th), r * Math.sin(l.th), z)));
}

/* the sleeve at a pose: grid = joint_calc.js sleeveSurface (inner, outer: columns of rows).
 * Rings: one closed loop per row through every columnStep-th column. Straps: the sleeve's
 * own band through each tie-in U, kept inside its outer surface; head ones turned with the
 * head (pose matrix). withStraps false: the body alone */
function rings(side, columnStep) {
  const C = side.length, R = side[0].length, out = [];
  for (let k = 0; k < R; k++) { const ring = []; for (let j = 0; j < C; j += columnStep) ring.push(side[j][k]); out.push(ring); }
  return out;
}
/* a polyline resampled to n points evenly along it (joint_calc.js resample) */
function resample(pts, n) {
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
  const L = cum[cum.length - 1], out = [];
  for (let k = 0, i = 1; k < n; k++) {
    const want = L * k / (n - 1);
    while (i < pts.length - 1 && cum[i] < want) i++;
    const f = cum[i] > cum[i - 1] ? Math.max(0, Math.min(1, (want - cum[i - 1]) / (cum[i] - cum[i - 1]))) : 0;
    out.push(pts[i - 1].map((x, c) => x + (pts[i][c] - x) * f));
  }
  return out;
}
/* smooth: each column resampled evenly along its length (an interpolating surface through the
 * calc's rows, which bunch at the clamps, swings wildly) and one smooth skin through the grid;
 * else ruled between the calc's own rows (a flat strip per row, as the mesh) */
function sleeve(S, grid, poseMatrix, opts) {
  const step = opts.columnStep || 1;
  let outerSolid, body;
  if (opts.smooth) {
    const columns = side => side.filter((_, j) => j % step === 0).map(col => resample(col, opts.smoothRows || 40));
    outerSolid = leaf("gridSolid", {columns: columns(grid.outer)});
    body = leaf("gridTube", {outer: outerSolid.params.columns, inner: columns(grid.inner)});
  } else {
    outerSolid = leaf("loft", {rings: rings(grid.outer, step), ruled: true});
    /* the band itself: outer and inner skins and two flat end rings sewn into one solid (no boolean) */
    body = leaf("tube", {outer: outerSolid.params.rings, inner: rings(grid.inner, step), ruled: true});
  }
  if (!opts.withStraps) return body;
  const straps = [];
  for (const t of S.ties) for (const an of [t.head, t.base]) {
    if (!an.strap) continue;
    let st = hole(an, an.strap);
    if (an.part === "head") st = moved(st, poseMatrix);
    straps.push(common(st, outerSolid));
  }
  return straps.length ? union([body].concat(straps)) : body;
}

module.exports = {resample, IDENTITY, multiply, chain, translation, rotationX, rotationY, rotationZ, eulerXYZ, fromColumnMajor, fromPose,
                  leaf, union, cut, common, moved, countLeaves, hole, socketProfile, socket, sleeve, rings, rimRound};
