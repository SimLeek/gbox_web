/* Dev only (STEP library trial): recipe.js leaves on replicad. replicad's OpenCascade build has no
 * BRepBuilderAPI_GTransform (non-uniform scale), so the oval revolve is built the way replicad's
 * own makeEllipsoid is: an exact NURBS surface whose control points are mapped (here: revolved
 * and squeezed in y). Periodic splines and NURBS surfaces come from its raw OpenCascade (getOC). */
import path from "node:path";
import {createRequire} from "node:module";
import * as rc from "replicad";
const require = createRequire(import.meta.url);

export async function makeAdapter() {
  const t0 = performance.now();
  const dist = path.dirname(require.resolve("replicad-opencascadejs/package.json")) + "/dist/";
  const opencascade = (await import(dist + "replicad_single.js")).default;
  const oc = await opencascade({locateFile: () => dist + "replicad_single.wasm"});
  rc.setOC(oc);
  const loadMs = performance.now() - t0;

  const point = (x, y, z) => new oc.gp_Pnt(x, y, z);
  /* a periodic cubic through the points (GeomAPI_Interpolate) as a replicad Wire */
  const pointArray = pts => {
    const plain = new oc.NCollection_Array1_gp_Pnt(1, pts.length);
    pts.forEach((p, i) => plain.SetValue(i + 1, point(p[0], p[1], p[2])));
    return new oc.NCollection_HArray1_gp_Pnt(plain);
  };
  function closedSpline(pts) {
    const arr = pointArray(pts);
    const interp = new oc.GeomAPI_Interpolate(arr, true, 1e-7);
    interp.Perform();
    if (!interp.IsDone()) throw new Error("periodic interpolation failed");
    return rc.assembleWire([new rc.Edge(new oc.BRepBuilderAPI_MakeEdge(interp.Curve()).Edge())]);
  }
  /* a profile segment in (r, z) as a rational curve: degree, poles [[r, z]], weights, knots, mults */
  function segmentCurve(s) {
    if (s.type === "line") return {degree: 1, poles: [s.p0, s.p1], weights: [1, 1], knots: [0, 1], mults: [2, 2]};
    if (s.type === "arc") {
      const half = (s.to - s.from) / 2, mid = s.from + half, at = (a, k) => [s.center[0] + k * s.r * Math.cos(a), s.center[1] + k * s.r * Math.sin(a)];
      return {degree: 2, poles: [at(s.from, 1), at(mid, 1 / Math.cos(half)), at(s.to, 1)], weights: [1, Math.cos(half), 1], knots: [0, 1], mults: [3, 3]};
    }
    /* a spline through points: OpenCascade's interpolation, read back as poles and knots */
    const arr = pointArray(s.pts.map(p => [p[0], 0, p[1]]));
    const interp = new oc.GeomAPI_Interpolate(arr, false, 1e-7);
    interp.Perform();
    const c = interp.Curve(), out = {degree: c.Degree(), poles: [], weights: [], knots: [], mults: []};
    for (let i = 1; i <= c.NbPoles(); i++) { const q = c.Pole(i); out.poles.push([q.X(), q.Z()]); out.weights.push(c.Weight(i)); }
    for (let i = 1; i <= c.NbKnots(); i++) { out.knots.push(c.Knot(i)); out.mults.push(c.Multiplicity(i)); }
    return out;
  }
  /* the segment turned round z and squeezed in y, as one exact NURBS face: u the full turn
   * (9 rational quadratic poles), v the segment's own curve */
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
    const array1 = (Kind, list) => { const a = new oc[Kind](1, list.length); list.forEach((x, i) => a.SetValue(i + 1, x)); return a; };
    const surface = new oc.Geom_BSplineSurface(poles, weights, array1("NCollection_Array1_double", [0, 1, 2, 3, 4]), array1("NCollection_Array1_double", curve.knots),
      array1("NCollection_Array1_int", [3, 2, 2, 2, 3]), array1("NCollection_Array1_int", curve.mults), 2, curve.degree, false, false);
    return new rc.Face(new oc.BRepBuilderAPI_MakeFace(surface, 1e-7).Face());
  }
  /* (replicad's weldShellsAndFaces sews at 1e-6 mm, too tight for a loft's ends against a flat
   * cap made on the same splines: sewn here at 1e-4 mm, as occt-wasm's sew) */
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
  const solidOf = s => (s instanceof rc.Compound ? [...rc.iterTopo(s.wrapped, "solid")].map(x => rc.cast(x)).find(Boolean) || s : s);
  const adapter = {
    name: "replicad", loadMs, oc,
    makeLeaf(prim, q) {
      switch (prim) {
        case "ovalRevolve": return sewSolid(q.segs.filter(s => !(s.type === "line" && s.p0[0] === 0 && s.p1[0] === 0)).map(s => revolvedFace(segmentCurve(s), q.squeezeY)));
        case "ellipsoid": return rc.makeEllipsoid(q.A, q.B, q.C);
        case "ovalPrism": return rc.basicFaceExtrusion(rc.makeFace(ellipseWire(q.A, q.B)), new rc.Vector([0, 0, q.h]));
        case "ring": {
          let section;
          if (q.section.circle) section = rc.makeFace(rc.assembleWire([rc.makeCircle(q.section.circle, [q.R, 0, 0], [0, 1, 0])]));
          else {
            const [d, w] = q.section.rect, x0 = q.R - d / 2, x1 = q.R + d / 2;
            section = rc.makeFace(rc.assembleWire([rc.makeLine([x0, 0, -w / 2], [x1, 0, -w / 2]), rc.makeLine([x1, 0, -w / 2], [x1, 0, w / 2]), rc.makeLine([x1, 0, w / 2], [x0, 0, w / 2]), rc.makeLine([x0, 0, w / 2], [x0, 0, -w / 2])]));
          }
          return rc.revolution(section, [0, 0, 0], [0, 0, 1], q.deg);
        }
        case "box": { const [x, y, z] = q.size; return rc.makeBox([-x / 2, -y / 2, -z / 2], [x / 2, y / 2, z / 2]); }
        case "cylinder": return rc.makeCylinder(q.r, q.h, [0, 0, 0], [0, 0, 1]);
        case "sphere": return rc.makeSphere(q.r);
        case "loft": return rc.loft(q.rings.map(closedSpline), {ruled: !!q.ruled});
        case "tube": {
          /* (sewing the two skins and flat end rings, as on occt-wasm, gave a closed shell with
           * no free edges whose inner skin still faced the wrong way, and replicad's build has
           * no ShapeFix_Solid to orient it: so the band is the outer loft less the inner) */
          const outer = rc.loft(q.outer.map(closedSpline), {ruled: !!q.ruled}), inner = rc.loft(q.inner.map(closedSpline), {ruled: !!q.ruled});
          return solidOf(outer.cut(inner));
        }
        case "gridSolid": case "gridTube": {
          /* one smooth skin through each grid (GeomAPI_PointsToBSplineSurface, periodic round),
           * solid = skin and end caps; the band = outer solid less inner (see "tube") */
          const skinSolid = columns => {
            const grid = new oc.NCollection_Array2_gp_Pnt(1, columns.length, 1, columns[0].length);
            columns.forEach((col, i) => col.forEach((p, j) => grid.SetValue(i + 1, j + 1, point(p[0], p[1], p[2]))));
            const maker = new oc.GeomAPI_PointsToBSplineSurface();
            maker.Interpolate(grid, true);
            const skin = new rc.Face(new oc.BRepBuilderAPI_MakeFace(maker.Surface(), 1e-7).Face());
            const ends = [...rc.iterTopo(skin.wrapped, "edge")].map(e => new rc.Edge(e)).filter(e => { const p = e.startPoint, q = e.endPoint; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-6; })
              .sort((e, f) => e.startPoint.z - f.startPoint.z);
            return sewSolid([skin].concat(ends.map(e => rc.makeFace(rc.assembleWire([e])))));
          };
          if (prim === "gridSolid") return skinSolid(q.columns);
          return solidOf(skinSolid(q.outer).cut(skinSolid(q.inner)));
        }
        default: throw new Error("no leaf " + prim);
      }
    },
    transform: (s, M) => rc.cast(new oc.BRepBuilderAPI_Transform(s.wrapped, transformOf(M), true).Shape()),
    union: shapes => solidOf(shapes.slice(1).reduce((acc, s) => acc.fuse(s), shapes[0])),
    cut: (s, tools) => solidOf(tools.reduce((acc, t) => acc.cut(t), s)),
    common: (a, b) => solidOf(a.intersect(b)),
    volume: s => rc.measureVolume(s),
    isValid: s => s.isValid ? s.isValid() : new oc.BRepCheck_Analyzer(s.wrapped, true, false).IsValid(),
    step: s => s.blobSTEP().text(),
    stl: async (s, deflection) => new Uint8Array(await s.blobSTL({tolerance: deflection, angularTolerance: 0.5, binary: true}).arrayBuffer()),
    faceKinds(s) {
      const kinds = {};
      for (const f of rc.iterTopo(s.wrapped, "face")) { const k = rc.cast(f).geomType; kinds[k] = (kinds[k] || 0) + 1; }
      return kinds;
    }
  };
  return adapter;
}
