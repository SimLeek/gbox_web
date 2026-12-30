/* CAD solids for the pages, and their STEP files: replicad (npm "replicad", MIT) on its
 * OpenCascade build (npm "replicad-opencascadejs", WASM, LGPL-2.1), picked by the STEP library
 * trial (perf/step_trial/README.md on the step-library-trial branch). docs/cad.md says how
 * the parts are built and which steps are slow.
 *
 * load() imports both once from jsdelivr at the package.json versions; node tests set
 * gbox.cadModule = {replicad, oc} first. kernel(cad) gives one build's tools (shapes,
 * placements, booleans, smooth skins, STEP), each shape kept and freed together at the end
 * (WASM memory is not garbage collected), with each operation's time. resample and meshOf
 * are the helpers around them. No DOM. */
"use strict";
(function (root) {
const REPLICAD_VERSION = "1.2.2", OPENCASCADE_VERSION = "1.2.1";
const REPLICAD_SOURCE = "https://cdn.jsdelivr.net/npm/replicad@" + REPLICAD_VERSION + "/dist/replicad.js";
const OPENCASCADE_DIR = "https://cdn.jsdelivr.net/npm/replicad-opencascadejs@" + OPENCASCADE_VERSION + "/dist/";
/* a mesh for the view: within VIEW_TOLERANCE of the true surface (mm), facets turned at most
 * VIEW_ANGLE (rad); for files: within FILE_TOLERANCE, as lib/facets.js's FACET_TOL */
const VIEW_TOLERANCE = 0.05, VIEW_ANGLE = 0.3, FILE_TOLERANCE = 0.01, FILE_ANGLE = 0.1;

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
  /* placements: OpenCascade's own (gp_Trsf), kept and freed with the shapes */
  const placements = [];
  const placement = () => { const t = new oc.gp_Trsf(); placements.push(t); return t; };
  const AXES = {x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]};
  const ellipseWire = (A, B) => (A >= B ? rc.assembleWire([rc.makeEllipse(A, B, [0, 0, 0], [0, 0, 1], [1, 0, 0])]) : rc.assembleWire([rc.makeEllipse(B, A, [0, 0, 0], [0, 0, 1], [0, 1, 0])]));
  const k = {
    keep, times, timed, dropped,
    part: (name, fn) => { const was = part; part = name; try { return fn(); } finally { part = was; } },
    /* placements, mm and degrees: translation, rotation about an axis through the origin, or
     * one given by its rows (3 by 4: the turned x, y and z axes' parts, then the move); chain
     * runs them first to last; moved(shape, placement) a moved copy */
    translation: (x, y, z) => { const t = placement(); t.SetTranslation(new oc.gp_Vec(x, y, z)); return t; },
    rotation: (axis, degrees) => { const t = placement(), d = AXES[axis]; t.SetRotation(new oc.gp_Ax1(new oc.gp_Pnt(0, 0, 0), new oc.gp_Dir(d[0], d[1], d[2])), degrees * Math.PI / 180); return t; },
    rows: values => { const t = placement(); t.SetValues(...values); return t; },
    chain: (...steps) => steps.reduce((done, next) => { const t = next.Multiplied(done); placements.push(t); return t; }),
    moved: (s, placed) => keep(rc.cast(new oc.BRepBuilderAPI_Transform(s.wrapped, placed, true).Shape())),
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
    free: () => {
      for (const s of made.concat(placements)) { try { s.delete(); } catch (e) { /* freed already */ } }
      made.length = 0; placements.length = 0;
    }
  };
  return k;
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
/* a shape's triangles: positions (x y z per vertex, mm) and triangles (three vertex indices
 * each, counter clockwise seen from outside), as lib/kernel.js meshOf gives */
function meshOf(k, shape, tolerance, angle) {
  const m = k.timed("mesh", () => shape.mesh({tolerance, angularTolerance: angle}));
  return {positions: Float32Array.from(m.vertices), triangles: Uint32Array.from(m.triangles)};
}

const api = {load, kernel, resample, meshOf, REPLICAD_VERSION, OPENCASCADE_VERSION, REPLICAD_SOURCE, OPENCASCADE_DIR, VIEW_TOLERANCE, VIEW_ANGLE, FILE_TOLERANCE, FILE_ANGLE};
root.gbox = root.gbox || {};
root.gbox.cad = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
