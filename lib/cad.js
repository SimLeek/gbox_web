/* CAD solids for the pages, and their STEP files: replicad (npm "replicad", MIT) on its
 * OpenCascade build (npm "replicad-opencascadejs", WASM, LGPL-2.1), picked by the STEP library
 * trial (perf/step_trial/README.md on the step-library-trial branch). docs/cad.md says how
 * the parts are built and which steps are slow.
 *
 * load() imports both once from jsdelivr at the package.json versions; node tests set
 * gbox.cadModule = {replicad, oc} first. kernel(cad) gives one build's tools (shapes,
 * placements, booleans, smooth skins, STEP), each shape kept and freed together at the end
 * (WASM memory is not garbage collected), with each operation's time. resample and meshOf
 * are the helpers around them; pieces and parts build the gearbox pages' pieces (lib/cad_view.js),
 * fast for the view and slow (joined, with STEP) for export. No DOM. */
"use strict";
(function (root) {
const PR = typeof module !== "undefined" ? require("./progress.js") : root.gbox.progress;
const REPLICAD_VERSION = "1.2.2", OPENCASCADE_VERSION = "1.2.1";
const REPLICAD_SOURCE = "https://cdn.jsdelivr.net/npm/replicad@" + REPLICAD_VERSION + "/dist/replicad.js";
const OPENCASCADE_DIR = "https://cdn.jsdelivr.net/npm/replicad-opencascadejs@" + OPENCASCADE_VERSION + "/dist/";
/* a mesh for the view: within VIEW_TOLERANCE of the true surface (mm), facets turned at most
 * VIEW_ANGLE (rad); for files: within FILE_TOLERANCE, as lib/facets.js's FACET_TOL */
const VIEW_TOLERANCE = 0.05, VIEW_ANGLE = 0.3, FILE_TOLERANCE = 0.01, FILE_ANGLE = 0.1;
/* an outline's corner: where it turns more than this between points (a gear's sampled
 * flanks turn a few degrees a point; a tooth's tip corner, 30 or more) */
const CORNER_DEGREES = 20;
/* a run's break too: where the step to the next point is this many times the step before
 * it, or a this many times smaller (a straight line beside fine points, a tip's small
 * round beside its flank): one spline through both swings off the points (a bevel gear
 * came out 9% small) */
const STEP_RATIO = 3;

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
  /* two steps along an outline too unlike for one spline through both (STEP_RATIO) */
  const uneven = (a, b) => a > STEP_RATIO * b || b > STEP_RATIO * a;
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
    /* a closed outline in the x-y plane (z = 0) as a wire: {circle: r, x, y}, or points
     * [[x, y], ...]. Points are split at corners (where the outline turns more than
     * CORNER_DEGREES) and where its steps change (STEP_RATIO), each smooth run a spline through its points (two points: a line), so
     * a gear's flanks are smooth curves with sharp tips kept sharp; no corner at all: one
     * closed spline */
    outlineWire: shape => {
      if (shape.circle) return rc.assembleWire([rc.makeCircle(shape.circle, [shape.x || 0, shape.y || 0, 0], [0, 0, 1])]);
      const pts = [];
      for (const p of shape.points || shape) { const last = pts[pts.length - 1]; if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-7) pts.push([p[0], p[1]]); }
      if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 1e-7) pts.pop();
      const n = pts.length, at = i => pts[((i % n) + n) % n];
      const turn = i => {
        const a = at(i - 1), b = at(i), c = at(i + 1), u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
        return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180 / Math.PI;
      };
      const step = i => Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]);
      const corners = [];
      for (let i = 0; i < n; i++) if (turn(i) > CORNER_DEGREES || uneven(step(i - 1), step(i))) corners.push(i);
      const p3 = p => [p[0], p[1], 0];
      if (!corners.length) {
        const interp = new oc.GeomAPI_Interpolate(pointArray(pts.map(p3)), true, 1e-7);
        interp.Perform();
        return rc.assembleWire([new rc.Edge(new oc.BRepBuilderAPI_MakeEdge(interp.Curve()).Edge())]);
      }
      const edges = [];
      corners.forEach((c0, j) => {
        const c1 = corners[(j + 1) % corners.length], run = [];
        for (let i = c0; ; i++) { run.push(at(i)); if (((i % n) + n) % n === c1 && run.length > 1) break; }
        if (run.length === 2) edges.push(rc.makeLine(p3(run[0]), p3(run[1])));
        else edges.push(new rc.Edge(new oc.BRepBuilderAPI_MakeEdge(spline(run.map(p3))).Edge()));
      });
      return rc.assembleWire(edges);
    },
    /* a flat face: outer outline less hole outlines (k.outlineWire's shapes), at z = 0 */
    flatFace: (outer, holes) => {
      const face = rc.makeFace(k.outlineWire(outer));
      return holes && holes.length ? rc.addHolesInFace(face, holes.map(k.outlineWire)) : face;
    },
    /* the face pushed along z from z0 to z1 */
    prism: (outer, holes, z0, z1) => k.moved(keep(rc.basicFaceExtrusion(k.flatFace(outer, holes), new rc.Vector([0, 0, z1 - z0]))), k.translation(0, 0, z0)),
    /* a closed outline in (r, z), straight between its points, turned round z: cylinders,
     * cones and flat rings, exact */
    lathe: rz => {
      const pts = rz.map(([r, z]) => [r, 0, z]);
      const face = rc.makeFace(rc.assembleWire(pts.map((p, i) => rc.makeLine(p, pts[(i + 1) % pts.length])).filter(Boolean)));
      return keep(rc.revolution(face, [0, 0, 0], [0, 0, 1], 360));
    },
    /* a closed tube of rings (each a closed loop of [x, y, z] points, all the same length,
     * the last ring joined back to the first), as one solid. Each ring is split at the
     * corners (points where any ring turns more than CORNER_DEGREES, or its steps change by
     * STEP_RATIO), each run between two
     * a spline through its points (two points: a line), so every ring has its edges at the
     * same points; one ruled loft (OpenCascade's ThruSections) then joins edge to edge,
     * ring to ring, back to the first: smooth along each ring, straight from ring to
     * ring, as a quad mesh of the same points has it. For shapes built ring by ring, like
     * a bevel gear's teeth on its back cone and straight to the apex */
    ringsTube: rings => keep(timed("rings", () => {
      const n = rings[0].length, at = (r, i) => r[((i % n) + n) % n];
      const turn = (r, i) => {
        const a = at(r, i - 1), b = at(r, i), c = at(r, i + 1), u = [0, 1, 2].map(j => b[j] - a[j]), v = [0, 1, 2].map(j => c[j] - b[j]);
        const lu = Math.hypot(...u), lv = Math.hypot(...v);
        return lu && lv ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv)))) * 180 / Math.PI : 0;
      };
      const step = (r, i) => { const a = at(r, i), b = at(r, i + 1); return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); };
      let corners = [];
      for (let i = 0; i < n; i++) if (rings.some(r => turn(r, i) > CORNER_DEGREES || uneven(step(r, i - 1), step(r, i)))) corners.push(i);
      /* (no corner: four even runs, so each ring is closed by its own edges) */
      if (corners.length < 3) corners = [0, 1, 2, 3].map(j => Math.floor(j * n / 4));
      const wireOf = r => rc.assembleWire(corners.map((c0, j) => {
        const c1 = corners[(j + 1) % corners.length], run = [];
        for (let i = c0; ; i++) { run.push(at(r, i)); if (((i % n) + n) % n === c1 && run.length > 1) break; }
        return run.length === 2 ? rc.makeLine(run[0], run[1]) : new rc.Edge(new oc.BRepBuilderAPI_MakeEdge(spline(run)).Edge());
      })).wrapped;
      const loft = new oc.BRepOffsetAPI_ThruSections(true, true, 1e-6), first = wireOf(rings[0]);
      loft.AddWire(first);
      for (const r of rings.slice(1)) loft.AddWire(wireOf(r));
      loft.AddWire(first);
      loft.Build(new oc.Message_ProgressRange());
      if (!loft.IsDone()) throw new Error("The ring by ring loft failed.");
      const shape = rc.cast(loft.Shape());
      loft.delete();
      return shape;
    })),
    /* a cylinder along z from z0 to z1 */
    rod: (r, z0, z1) => k.moved(k.cylinder(r, z1 - z0), k.translation(0, 0, z0)),
    /* a piece of a part: {kind, ...} (prism: outer, holes, z0, z1; lathe: rz; rod: r, z0,
     * z1; box: size [x, y, z] centred on at [x, y, z]; rings: rings), moved by place (12
     * numbers: rows of a placement, k.rows) into its mesh's frame, less the pieces in cut
     * (each in that same frame), then moved by world (12 numbers: the mesh's frame to the
     * world, set for export by lib/cad_view.js) */
    piece: spec => {
      let s;
      if (spec.kind === "prism") s = k.prism(spec.outer, spec.holes, spec.z0, spec.z1);
      else if (spec.kind === "lathe") s = k.lathe(spec.rz);
      else if (spec.kind === "rod") s = k.rod(spec.r, spec.z0, spec.z1);
      else if (spec.kind === "box") s = k.moved(k.box(...spec.size), k.translation(...(spec.at || [0, 0, 0])));
      else if (spec.kind === "rings") s = k.ringsTube(spec.rings);
      else throw new Error("No CAD piece " + spec.kind + ".");
      if (spec.place) s = k.moved(s, k.rows(spec.place));
      if (spec.cut && spec.cut.length) s = k.cutAll(s, spec.cut.map(k.piece));
      return spec.world ? k.moved(s, k.rows(spec.world)) : s;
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

/* ---------- parts made of pieces, for the gearbox pages (lib/cad_view.js on the page) ----------
 * pieces: the view's fast mode: each piece alone (as the page draws it, in its own mesh),
 * meshed for the view. Returns {meshes: [{positions, triangles}], times} */
function pieces(cad, list, opts) {
  opts = opts || {};
  const k = kernel(cad);
  try {
    /* each piece's share of the bar by its cost: a ring by ring loft about 20 times a prism,
     * a cut tool about one more (perf/time_cad_pages.js) */
    const cost = list.map(s => (s.kind === "rings" ? 20 : 1) + (s.cut ? s.cut.length : 0)), total = cost.reduce((a, b) => a + b, 0);
    let done = 0;
    const meshes = list.map((spec, i) => {
      const f0 = done / total;
      done += cost[i];
      return PR.part(f0, done / total, () => meshOf(k, k.piece(spec), opts.tolerance || VIEW_TOLERANCE, opts.angle || VIEW_ANGLE));
    });
    for (const name of Object.keys(k.times)) k.times[name] = Math.round(k.times[name]);
    return {meshes, times: k.times};
  } finally { k.free(); }
}
/* parts: export's slow mode: each part's pieces (placed as at rest) joined into one solid in
 * one boolean, meshed for the files, with its STEP. list: [{name, pieces}]. Returns {parts:
 * [{name, mesh, step, volume, solids (how many came out: 1 for one solid)}], times} */
function parts(cad, list, opts) {
  opts = opts || {};
  const k = kernel(cad), rc = cad.replicad;
  try {
    /* each part's share of the bar by its pieces' cost, as in pieces() (the join, mesh and
     * STEP grow with it) */
    const cost = list.map(p => p.pieces.reduce((a, s) => a + (s.kind === "rings" ? 20 : 1) + (s.cut ? s.cut.length : 0), 0)), total = cost.reduce((a, b) => a + b, 0);
    const from = cost.map((_, i) => cost.slice(0, i).reduce((a, b) => a + b, 0) / total);
    const out = list.map((part, i) => PR.part(from[i], from[i] + cost[i] / total, () => k.part(part.name, () => {
      const shapes = part.pieces.map(k.piece);
      const shape = shapes.length > 1 ? k.boolean("fuse", shapes[0], shapes.slice(1), false, true) : shapes[0];
      const solids = [...rc.iterTopo(shape.wrapped, "solid")].length;
      return {name: part.name, mesh: meshOf(k, shape, opts.tolerance || FILE_TOLERANCE, opts.angle || FILE_ANGLE), step: k.timed("STEP", () => k.step(shape)), volume: k.volume(shape), solids};
    }), part.name));
    for (const name of Object.keys(k.times)) k.times[name] = Math.round(k.times[name]);
    return {parts: out, times: k.times};
  } finally { k.free(); }
}
/* the same with the libraries loaded first: what a worker of lib/jobs.js runs */
function piecesLoaded(list, opts) { const resume = PR.resume(); return load().then(cad => resume(() => pieces(cad, list, opts))); }
function partsLoaded(list, opts) { const resume = PR.resume(); return load().then(cad => resume(() => parts(cad, list, opts))); }

const api = {load, kernel, resample, meshOf, pieces, parts, piecesLoaded, partsLoaded, REPLICAD_VERSION, OPENCASCADE_VERSION, REPLICAD_SOURCE, OPENCASCADE_DIR, VIEW_TOLERANCE, VIEW_ANGLE, FILE_TOLERANCE, FILE_ANGLE};
root.gbox = root.gbox || {};
root.gbox.cad = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
