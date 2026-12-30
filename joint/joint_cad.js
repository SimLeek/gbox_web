/* Joint only: the oval joint's parts as exact CAD solids, for the 3D view, the STL files and
 * STEP files. replicad (npm "replicad", MIT) on its OpenCascade build (npm
 * "replicad-opencascadejs", WASM, LGPL-2.1), picked by the STEP library trial
 * (perf/step_trial/README.md on the step-library-trial branch): the only one of three whose
 * parts matched the mesh build on every test.
 *
 * Built from what joint_calc.js design() returns, the same parts as joint_solids.js (the
 * manifold-3d mesh build the tests check clearances with), but exact: curves are true curves
 * (no facets, no FACET_TOL growth), the bevel a spline through the calc's points, the sleeve
 * one smooth skin through the calc's sleeve lines.
 *
 *   head:   one profile (quarter ellipse, the end's side, the bevel, the tube) turned round z
 *           as one exact NURBS surface squeezed in y to the oval, less the bore and the
 *           anchors' holes, all cut in one boolean;
 *   socket: the same for the socket's outline, less the hollow, the bore and the holes;
 *   cap:    the shell between the socket's hollow and the running surface, to the rim;
 *   sleeve: two smooth skins (outer less inner), less a clear hole per clamp screw, with a
 *           strap per tie-in clamp.
 *
 * Fast and slow (docs/cad.md keeps the list of what's slow and why): booleans on curved
 * surfaces are OpenCascade's slow case, 1 to 3 s per strap joined. mode "fast", for the view,
 * leaves the straps as their own solids beside the sleeve (their legs end inside its wall,
 * joint_calc.js strapEnds, so it looks the same); mode "slow", for export, joins them all in
 * one boolean, so a slicer gets one solid.
 *
 * load() imports replicad and OpenCascade once from jsdelivr at the package.json versions;
 * node tests set gbox.cadModule = {replicad, oc} first. build(cad, S, opts) is synchronous;
 * buildLoaded(S, opts) loads first (what a worker of lib/jobs.js runs). No DOM. */
"use strict";
(function (root) {
const JC = typeof module !== "undefined" ? require("./joint_calc.js") : root.gbox.joint;
const PR = typeof module !== "undefined" ? require("../lib/progress.js") : root.gbox.progress;
const REPLICAD_VERSION = "1.2.2", OPENCASCADE_VERSION = "1.2.1";
const REPLICAD_SOURCE = "https://cdn.jsdelivr.net/npm/replicad@" + REPLICAD_VERSION + "/dist/replicad.js";
const OPENCASCADE_DIR = "https://cdn.jsdelivr.net/npm/replicad-opencascadejs@" + OPENCASCADE_VERSION + "/dist/";
/* the view's mesh: within VIEW_TOLERANCE of the true surface (mm), facets turned at most
 * VIEW_ANGLE (rad); files: within FILE_TOLERANCE, as lib/facets.js's FACET_TOL */
const VIEW_TOLERANCE = 0.05, VIEW_ANGLE = 0.3, FILE_TOLERANCE = 0.01, FILE_ANGLE = 0.1;
/* the sleeve's skins: through the calc's sleeve lines (as the view's), each resampled evenly
 * to SLEEVE_ROWS (the calc's rows bunch at the clamps, and a smooth skin through them swings) */
const SLEEVE_COLUMNS = 48, SLEEVE_ROWS = 40;
const DEG = 180 / Math.PI;

let loading = null;
function load() {
  if (loading) return loading;
  const given = root.gbox && root.gbox.cadModule;
  loading = given ? Promise.resolve(given) : Promise.all([import(REPLICAD_SOURCE), import(OPENCASCADE_DIR + "replicad_single.js")])
    .then(([replicad, occt]) => occt.default({locateFile: () => OPENCASCADE_DIR + "replicad_single.wasm", print: () => {}, printErr: () => {}}).then(oc => ({replicad, oc})));
  loading = loading.then(cad => { cad.replicad.setOC(cad.oc); return cad; });
  loading.catch(() => { loading = null; });
  return loading;
}

/* ---------- 4x4 row-major matrices (arrays of 16), applied right to left by chain ---------- */
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(A, B) {
  const out = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) out[4 * i + j] += A[4 * i + k] * B[4 * k + j];
  return out;
}
/* chain(M1, M2, ...): M1 first, then M2, ... */
const chain = (...ms) => ms.reduce((acc, m) => multiply(m, acc), IDENTITY);
const translation = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const rotationX = deg => { const c = Math.cos(deg / DEG), s = Math.sin(deg / DEG); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; };
const rotationY = deg => { const c = Math.cos(deg / DEG), s = Math.sin(deg / DEG); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]; };
const rotationZ = deg => { const c = Math.cos(deg / DEG), s = Math.sin(deg / DEG); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
/* manifold's 16-number column-major transform (joint_solids.js's arc hole) to ours */
const fromColumnMajor = c => [c[0], c[4], c[8], c[12], c[1], c[5], c[9], c[13], c[2], c[6], c[10], c[14], 0, 0, 0, 1];

/* ---------- the kernel: replicad shapes from OpenCascade calls ----------
 * Every shape made in a build is kept and freed at the end (WASM memory is not garbage
 * collected); times: each operation's total, ms, for docs/cad.md and perf/time_cad.js */
function kernel(cad) {
  const rc = cad.replicad, oc = cad.oc, made = [], times = {};
  const keep = s => { made.push(s); return s; };
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  /* (each time under the part being built, set by k.part) */
  let part = "";
  const timed = (name, f) => { const t0 = now(), r = f(), key = (part ? part + ": " : "") + name; times[key] = (times[key] || 0) + now() - t0; return r; };
  const point = (x, y, z) => new oc.gp_Pnt(x, y, z);
  const array1 = (kind, list) => { const a = new oc[kind](1, list.length); list.forEach((x, i) => a.SetValue(i + 1, x)); return a; };
  const pointArray = pts => {
    const plain = new oc.NCollection_Array1_gp_Pnt(1, pts.length);
    pts.forEach((p, i) => plain.SetValue(i + 1, point(p[0], p[1], p[2])));
    return new oc.NCollection_HArray1_gp_Pnt(plain);
  };
  /* a boolean's result as one solid: the biggest, where a cut leaves crumbs (a notch at an
   * edge can cut off a sliver); dropped tells how much was dropped (mm^3) */
  const dropped = {count: 0, volume: 0};
  const solidOf = s => {
    if (!(s instanceof rc.Compound)) return s;
    const solids = [...rc.iterTopo(s.wrapped, "solid")].map(x => rc.cast(x));
    if (!solids.length) return s;
    const vols = solids.map(x => rc.measureVolume(x)), best = vols.indexOf(Math.max(...vols));
    vols.forEach((v, i) => { if (i !== best) { dropped.count++; dropped.volume += v; } });
    return solids[best];
  };
  /* an open cubic through points (GeomAPI_Interpolate) */
  const spline = pts => {
    const interp = new oc.GeomAPI_Interpolate(pointArray(pts), false, 1e-7);
    interp.Perform();
    if (!interp.IsDone()) throw new Error("A spline through the calc's points failed.");
    return interp.Curve();
  };
  /* a profile segment in (r, z) as a rational curve {degree, poles [[r, z]], weights, knots,
   * mults}: a line, a circular arc, a quarter ellipse (centre, semi-axes, from the axis up),
   * or a spline through points (OpenCascade's, read back) */
  function segmentCurve(s) {
    if (s.type === "line") return {degree: 1, poles: [s.p0, s.p1], weights: [1, 1], knots: [0, 1], mults: [2, 2]};
    if (s.type === "arc") {
      const half = (s.to - s.from) / 2, mid = s.from + half, at = (a, k) => [s.center[0] + k * s.r * Math.cos(a), s.center[1] + k * s.r * Math.sin(a)];
      return {degree: 2, poles: [at(s.from, 1), at(mid, 1 / Math.cos(half)), at(s.to, 1)], weights: [1, Math.cos(half), 1], knots: [0, 1], mults: [3, 3]};
    }
    if (s.type === "quarterEllipse") {
      /* from (0, zc - C) on the axis out to (A, zc): a quarter circle's poles, scaled */
      return {degree: 2, poles: [[0, s.zc - s.C], [s.A, s.zc - s.C], [s.A, s.zc]], weights: [1, Math.SQRT1_2, 1], knots: [0, 1], mults: [3, 3]};
    }
    const c = spline(s.pts.map(p => [p[0], 0, p[1]])), out = {degree: c.Degree(), poles: [], weights: [], knots: [], mults: []};
    for (let i = 1; i <= c.NbPoles(); i++) { const q = c.Pole(i); out.poles.push([q.X(), q.Z()]); out.weights.push(c.Weight(i)); }
    for (let i = 1; i <= c.NbKnots(); i++) { out.knots.push(c.Knot(i)); out.mults.push(c.Multiplicity(i)); }
    return out;
  }
  /* a segment turned round z and squeezed in y, as one exact NURBS face: u the full turn (9
   * rational quadratic poles), v the segment's own curve. (replicad's OpenCascade build has no
   * uneven scale, BRepBuilderAPI_GTransform: this is how its own makeEllipsoid works) */
  const CIRCLE = Array.from({length: 9}, (_, k) => {
    const a = k * Math.PI / 4, odd = k % 2 === 1, rad = odd ? Math.SQRT2 : 1;
    return {x: rad * Math.cos(a), y: rad * Math.sin(a), w: odd ? Math.SQRT1_2 : 1};
  });
  function revolvedFace(curve, squeezeY) {
    const nv = curve.poles.length;
    const poles = new oc.NCollection_Array2_gp_Pnt(1, 9, 1, nv), weights = new oc.NCollection_Array2_double(1, 9, 1, nv);
    CIRCLE.forEach((c, i) => curve.poles.forEach(([r, z], j) => {
      poles.SetValue(i + 1, j + 1, point(r * c.x, squeezeY * r * c.y, z));
      weights.SetValue(i + 1, j + 1, c.w * curve.weights[j]);
    }));
    const surface = new oc.Geom_BSplineSurface(poles, weights, array1("NCollection_Array1_double", [0, 1, 2, 3, 4]), array1("NCollection_Array1_double", curve.knots),
      array1("NCollection_Array1_int", [3, 2, 2, 2, 3]), array1("NCollection_Array1_int", curve.mults), 2, curve.degree, false, false);
    return new rc.Face(new oc.BRepBuilderAPI_MakeFace(surface, 1e-7).Face());
  }
  /* faces sewn into one solid, outward (replicad's own sews at 1e-6 mm, too tight for a
   * skin's ends against a flat cap made on the same curves) */
  const sewSolid = faces => {
    const sewing = new oc.BRepBuilderAPI_Sewing(1e-4, true, true, true, false);
    for (const f of faces) sewing.Add(f.wrapped);
    sewing.Perform();
    const solid = rc.makeSolid([rc.cast(sewing.SewedShape())]);
    return rc.measureVolume(solid) < 0 ? solid.flipOrientation() : solid;
  };
  const transformOf = M => {
    const t = new oc.gp_Trsf();
    t.SetValues(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11]);
    return t;
  };
  const ellipseWire = (A, B) => (A >= B ? rc.assembleWire([rc.makeEllipse(A, B, [0, 0, 0], [0, 0, 1], [1, 0, 0])]) : rc.assembleWire([rc.makeEllipse(B, A, [0, 0, 0], [0, 0, 1], [0, 1, 0])]));
  const k = {
    keep, times, timed, dropped,
    part: (name, fn) => { const was = part; part = name; try { return fn(); } finally { part = was; } },
    moved: (s, M) => keep(rc.cast(new oc.BRepBuilderAPI_Transform(s.wrapped, transformOf(M), true).Shape())),
    /* a closed (r, z) outline turned round z, squeezed in y; its stretches on the axis add no face */
    ovalRevolve: (segs, squeezeY) => keep(timed("revolve", () => sewSolid(segs.filter(s => !(s.type === "line" && s.p0[0] === 0 && s.p1[0] === 0)).map(s => revolvedFace(segmentCurve(s), squeezeY))))),
    ellipsoid: (A, B, C) => keep(rc.makeEllipsoid(A, B, C)),
    ovalPrism: (A, B, h) => keep(rc.basicFaceExtrusion(rc.makeFace(ellipseWire(A, B)), new rc.Vector([0, 0, h]))),
    /* a section turned deg round z about the origin, centred on (R, 0, 0) in the x-z plane:
     * a circle of radius `circle`, or a rectangle [across x, along z] */
    ring: (R, section, deg) => {
      let face;
      if (section.circle) face = rc.makeFace(rc.assembleWire([rc.makeCircle(section.circle, [R, 0, 0], [0, 1, 0])]));
      else {
        const [d, w] = section.rect, x0 = R - d / 2, x1 = R + d / 2;
        face = rc.makeFace(rc.assembleWire([rc.makeLine([x0, 0, -w / 2], [x1, 0, -w / 2]), rc.makeLine([x1, 0, -w / 2], [x1, 0, w / 2]), rc.makeLine([x1, 0, w / 2], [x0, 0, w / 2]), rc.makeLine([x0, 0, w / 2], [x0, 0, -w / 2])]));
      }
      return keep(rc.revolution(face, [0, 0, 0], [0, 0, 1], deg));
    },
    box: (x, y, z) => keep(rc.makeBox([-x / 2, -y / 2, -z / 2], [x / 2, y / 2, z / 2])),
    cylinder: (r, h) => keep(rc.makeCylinder(r, h, [0, 0, 0], [0, 0, 1])),
    sphere: r => keep(rc.makeSphere(r)),
    /* a flat band's leg, h thick along z from 0: in the x-y plane from x = 0 at y = -w / 2
     * out to the end (a spline through [x, y] points, y rising) and back to x = 0 at y = w / 2 */
    leg: (end, w, h) => {
      const at = (x, y) => [x, y, 0], p = end.map(([x, y]) => at(x, y));
      const curve = new rc.Edge(new oc.BRepBuilderAPI_MakeEdge(spline(p)).Edge());
      const wire = rc.assembleWire([rc.makeLine(at(0, -w / 2), p[0]), curve, rc.makeLine(p[p.length - 1], at(0, w / 2)), rc.makeLine(at(0, w / 2), at(0, -w / 2))]);
      return keep(rc.basicFaceExtrusion(rc.makeFace(wire), new rc.Vector([0, 0, h])));
    },
    /* a band between two smooth skins through grids of columns (each a list of points up
     * the limb, inner and outer alike), closed round: the outer skin, the inner turned to face
     * in, and a ruled ring at each end between their end curves, sewn into one solid. No
     * boolean (outer less inner left a thin disc where their ends sit at different heights).
     * GeomAPI_PointsToBSplineSurface, periodic round */
    band: (outerColumns, innerColumns) => keep(timed("skins", () => {
      const skin = columns => {
        const grid = new oc.NCollection_Array2_gp_Pnt(1, columns.length, 1, columns[0].length);
        columns.forEach((col, i) => col.forEach((p, j) => grid.SetValue(i + 1, j + 1, point(p[0], p[1], p[2]))));
        const maker = new oc.GeomAPI_PointsToBSplineSurface();
        maker.Interpolate(grid, true);
        const face = new rc.Face(new oc.BRepBuilderAPI_MakeFace(maker.Surface(), 1e-7).Face());
        /* its two closed edges round the limb, lowest first */
        const ends = [...rc.iterTopo(face.wrapped, "edge")].map(e => new rc.Edge(e)).filter(e => { const p = e.startPoint, q = e.endPoint; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-6; })
          .sort((e, f) => e.startPoint.z + e.endPoint.z - f.startPoint.z - f.endPoint.z);
        return {face, ends};
      };
      const outer = skin(outerColumns), inner = skin(innerColumns);
      const ring = (e1, e2) => {
        const loft = new oc.BRepOffsetAPI_ThruSections(false, true, 1e-6);
        loft.AddWire(rc.assembleWire([e1]).wrapped); loft.AddWire(rc.assembleWire([e2]).wrapped);
        loft.Build(new oc.Message_ProgressRange());
        return rc.cast(loft.Shape());
      };
      const inside = rc.cast(inner.face.wrapped.Reversed());
      return sewSolid([outer.face, inside, ring(inner.ends[0], outer.ends[0]), ring(inner.ends[1], outer.ends[1])]);
    })),
    /* booleans, each one call with every tool at once (one at a time, replicad merges faces
     * after each: slower). simplify: merge same-domain faces after (tidier STEP, slower) */
    boolean: (kind, base, tools, simplify, whole) => {
      if (!tools.length) return base;
      return keep(timed(kind + " x" + tools.length, () => {
        const args = new oc.NCollection_List_TopoDS_Shape(), list = new oc.NCollection_List_TopoDS_Shape();
        args.Append(base.wrapped);
        for (const t of tools) list.Append(t.wrapped);
        const op = kind === "cut" ? new oc.BRepAlgoAPI_Cut() : kind === "fuse" ? new oc.BRepAlgoAPI_Fuse() : new oc.BRepAlgoAPI_Common();
        op.SetArguments(args); op.SetTools(list);
        op.Build();
        if (!op.IsDone() || op.HasErrors()) throw new Error("A " + kind + " in the CAD kernel failed.");
        if (simplify) op.SimplifyResult(true, true, 1e-3);
        const out = rc.cast(op.Shape());
        op.delete();
        return whole ? out : solidOf(out);
      }));
    },
    /* shapes side by side as one (replicad's makeCompound deletes its inputs) */
    /* base less every tool: the tools joined first (one boolean, kept whole: they may be
     * apart), then one cut. (One cut with many tools that overlap each other gave wrong
     * results in this OpenCascade build: docs/cad.md) */
    cutAll: (base, tools) => (tools.length > 1 ? k.boolean("cut", base, [k.boolean("fuse", tools[0], tools.slice(1), false, true)]) : k.boolean("cut", base, tools)),
    compound: shapes => {
      const builder = new oc.TopoDS_Builder(), compound = new oc.TopoDS_Compound();
      builder.MakeCompound(compound);
      for (const s of shapes) builder.Add(compound, s.wrapped);
      builder.delete();
      return keep(rc.cast(compound));
    },
    /* a shape as STEP text (AP214, mm), written to the WASM's own file system and read back
     * at once (replicad's exportSTEP gives a Blob, read only later) */
    step: s => {
      const writer = new oc.STEPControl_Writer(), progress = new oc.Message_ProgressRange(), file = "/joint_part.step";
      oc.Interface_Static.SetIVal("write.step.schema", 5);
      writer.Transfer(s.wrapped, oc.STEPControl_StepModelType.STEPControl_AsIs, true, progress);
      const done = writer.Write(file);
      writer.delete(); progress.delete();
      if (done !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) throw new Error("Writing a STEP file failed.");
      const text = oc.FS.readFile(file, {encoding: "utf8"});
      oc.FS.unlink(file);
      return text;
    },
    volume: s => rc.measureVolume(s),
    free: () => { for (const s of made) { try { s.delete(); } catch (e) { /* freed already */ } } made.length = 0; }
  };
  return k;
}

/* ---------- the joint's parts ---------- */
/* a hole of joint_solids.js hole(e, h), as solids to cut (or, a strap, to join), turned to e.th */
function holeSolids(k, e, h) {
  const R = h.d / 2, out = [];
  let pieces;
  if (h.axis === "arc") {
    const wide = h.wide > 0, u0 = h.tilt ? h.u - h.pivot : h.u;
    /* a half ring turned into place (x -> along the limb, y -> inward), with a leg out past
     * the side at each end */
    pieces = [[k.ring(h.R, wide ? {rect: [h.d, h.wide]} : {circle: R}, 180), fromColumnMajor([0, 0, 1, 0, -1, 0, 0, 0, 0, -1, 0, 0, u0, h.v, h.z, 1])]];
    [-h.R, h.R].forEach((dz, i) => {
      const L = h.stubs ? h.stubs[i] : 1.5;
      /* (a sleeve strap's leg ends along the sleeve's wall: joint_calc.js strapEnds) */
      if (h.ends) pieces.push([k.leg(h.ends[i].map(([v, l]) => [l, v]), h.wide, h.d), translation(u0 - 0.5, h.v, h.z + dz - h.d / 2)]);
      else if (wide) pieces.push([k.box(L, h.wide, h.d), translation(u0 - 0.5 + L / 2, h.v, h.z + dz)]);
      else pieces.push([k.cylinder(R, L), chain(rotationY(90), translation(u0 - 0.5, h.v, h.z + dz))]);
    });
    const tilt = h.tilt ? chain(rotationZ(h.tilt * DEG), translation(h.pivot, 0, 0)) : IDENTITY;
    for (const [s, M] of pieces) out.push(k.moved(s, chain(M, tilt, rotationZ(e.th * DEG))));
    return out;
  }
  let M, length;
  if (h.axis === "z") { const z0 = Math.min(h.z0, h.z1), z1 = Math.max(h.z0, h.z1); length = z1 - z0; M = translation(h.u, h.v, z0); }
  else if (h.axis === "u") { length = h.u1 - h.u0; M = chain(rotationY(90), translation(h.u0, h.v, h.z)); }
  else { length = h.v1 - h.v0; M = chain(rotationX(-90), translation(h.u, h.v0, h.z)); }
  pieces = [[k.cylinder(R, length), M]];
  if (h.round) {
    const ends = h.axis === "u" ? [[h.u0, h.v, h.z], [h.u1, h.v, h.z]] : h.axis === "z" ? [[h.u, h.v, h.z0], [h.u, h.v, h.z1]] : [[h.u, h.v0, h.z], [h.u, h.v1, h.z]];
    for (const p of ends) pieces.push([k.sphere(R), translation(p[0], p[1], p[2])]);
  }
  for (const [s, M2] of pieces) out.push(k.moved(s, chain(M2, rotationZ(e.th * DEG))));
  return out;
}
/* joint_solids.js notches(): a round slot where a line crosses an edge, at height z */
function notchSolids(k, S, z) {
  if (S.sleeve) return [];
  const g = S.geo, d = S.holes.line, R = d / 2;
  return S.lines.map(l => {
    const r = JC.ovalRadius(g.a, g.b, l.th), dth = 1e-4, r1 = JC.ovalRadius(g.a, g.b, l.th + dth);
    const tangent = Math.atan2(r1 * Math.sin(l.th + dth) - r * Math.sin(l.th), r1 * Math.cos(l.th + dth) - r * Math.cos(l.th));
    return k.moved(k.cylinder(R, d), chain(translation(0, 0, -d / 2), rotationY(90), rotationZ(tangent * DEG), translation(r * Math.cos(l.th), r * Math.sin(l.th), z)));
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
const ellipsoidAt = (k, A, B, C, zc) => k.moved(k.ellipsoid(A, B, C), translation(0, 0, zc));
const prismAt = (k, A, B, z0, z1) => k.moved(k.ovalPrism(A, B, z1 - z0), translation(0, 0, z0));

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
  const below = k.moved(k.box(4 * g.Ao, 4 * g.Bo, h), translation(0, 0, -g.gap - 1 + h / 2));
  return k.boolean("cut", k.boolean("common", shell, [below]), [ellipsoidAt(k, g.a + g.gc, g.b + g.gc, g.c + g.gc, g.c)]);
}
/* a polyline resampled to n points evenly along it */
function resample(pts, n) {
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
  const L = cum[cum.length - 1], out = [];
  for (let n0 = 0, i = 1; n0 < n; n0++) {
    const want = L * n0 / (n - 1);
    while (i < pts.length - 1 && cum[i] < want) i++;
    const f = cum[i] > cum[i - 1] ? Math.max(0, Math.min(1, (want - cum[i - 1]) / (cum[i] - cum[i - 1]))) : 0;
    out.push(pts[i - 1].map((x, c) => x + (pts[i][c] - x) * f));
  }
  return out;
}
/* the sleeve at rest: {body (the band less its screw holes), straps (solids)} */
function sleeveSolids(k, S, rows) {
  const grid = JC.sleeveSurface(S, {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]}, SLEEVE_COLUMNS);
  const columns = side => side.map(col => (rows === 0 ? col : resample(col, rows || SLEEVE_ROWS)));
  let body = k.band(columns(grid.outer), columns(grid.inner));
  /* a screw's clear hole through the sleeve at each screw clamp, square to the side */
  const holes = [];
  for (const cl of S.ties) for (const an of [cl.head, cl.base]) {
    if (!an.screw) continue;
    const clear = an.screw.d + 0.3, L = S.sleeve.t + 3 + Math.max(0, (an.rTop || an.r) - an.r);
    holes.push(k.moved(k.cylinder(clear / 2, L), chain(rotationY(90), translation(an.r - 1, 0, an.zScrew), rotationZ(an.th * DEG))));
  }
  body = k.cutAll(body, holes);
  /* each strap its half ring and two legs joined (small, quick), so a slow build joins 8 to the sleeve, not 24 */
  const straps = S.ties.flatMap(cl => [cl.head, cl.base]).filter(an => an.strap).map(an => { const p = holeSolids(k, an, an.strap); return k.boolean("fuse", p[0], p.slice(1)); });
  return {body, straps};
}

/* a shape's triangles: positions (x y z per vertex, mm) and triangles (three vertex indices
 * each, counter clockwise seen from outside), as lib/kernel.js meshOf gives */
function meshOf(k, shape, tolerance, angle) {
  const m = k.timed("mesh", () => shape.mesh({tolerance, angularTolerance: angle}));
  return {positions: Float32Array.from(m.vertices), triangles: Uint32Array.from(m.triangles)};
}

/* the parts. opts: mode "fast" (the view: straps beside the sleeve) or "slow" (export: joined
 * in one boolean); step true: each part's STEP text too; tolerance, angle: the mesh's (mm,
 * rad; default the view's, or the files' with step). Returns {head, socket, cap, sleeve:
 * meshes (sleeveShells: the fast sleeve's solids, body first), step: {part: text}, volumes
 * (mm^3), times (ms per operation), mode} */
function build(cad, S, opts) {
  opts = opts || {};
  const slow = opts.mode === "slow", k = kernel(cad);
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
        out[name] = meshOf(k, shape, tolerance, angle);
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
  return load().then(cad => resume(() => build(cad, S, opts)));
}
const api = {build, buildLoaded, load, REPLICAD_VERSION, OPENCASCADE_VERSION, REPLICAD_SOURCE, OPENCASCADE_DIR, VIEW_TOLERANCE, FILE_TOLERANCE, FILE_ANGLE, SLEEVE_COLUMNS,
             headProfile, socketProfile, kernel, holeSolids, notchSolids};
root.gbox = root.gbox || {};
root.gbox.jointCad = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
