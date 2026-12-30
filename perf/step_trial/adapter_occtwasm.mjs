/* Dev only (STEP library trial): recipe.js leaves on occt-wasm (brepjs's kernel). brepjs's own
 * API has no non-uniform scale or general loft-through-splines helpers that the joint needs
 * beyond what occt-wasm gives, so its parts are built on occt-wasm directly, as brepjs does. */
import {OcctKernel} from "occt-wasm";

export async function makeAdapter() {
  const t0 = performance.now();
  const kernel = await OcctKernel.init();
  const loadMs = performance.now() - t0;
  const v = (x, y, z) => ({x, y, z});
  const P = (r, z) => v(r, 0, z);
  const faceOfEdges = edges => kernel.makeFace(kernel.makeWire(edges));
  function profileEdges(segs) {
    const edges = [];
    for (const s of segs) {
      if (s.type === "line") edges.push(kernel.makeLineEdge(P(...s.p0), P(...s.p1)));
      else if (s.type === "arc") {
        const at = a => P(s.center[0] + s.r * Math.cos(a), s.center[1] + s.r * Math.sin(a));
        edges.push(kernel.makeArcEdge(at(s.from), at((s.from + s.to) / 2), at(s.to)));
      } else if (s.type === "spline") edges.push(kernel.interpolatePoints(s.pts.map(p => P(p[0], p[1])), false));
    }
    return edges;
  }
  function ellipseFace(A, B) {
    /* the ellipse's major axis is x when A >= B */
    if (A >= B) return faceOfEdges([kernel.makeEllipseEdge(v(0, 0, 0), v(0, 0, 1), A, B)]);
    return kernel.rotate(faceOfEdges([kernel.makeEllipseEdge(v(0, 0, 0), v(0, 0, 1), B, A)]), {point: v(0, 0, 0), direction: v(0, 0, 1)}, Math.PI / 2);
  }
  const rect = (x0, x1, z0, z1) => faceOfEdges([kernel.makeLineEdge(P(x0, z0), P(x1, z0)), kernel.makeLineEdge(P(x1, z0), P(x1, z1)), kernel.makeLineEdge(P(x1, z1), P(x0, z1)), kernel.makeLineEdge(P(x0, z1), P(x0, z0))]);
  const zAxis = {point: v(0, 0, 0), direction: v(0, 0, 1)};
  const firstSolid = s => { const solids = kernel.getSubShapes(s, "solid"); return solids.length === 1 ? solids[0] : s; };
  const adapter = {
    name: "occt-wasm", loadMs, kernel,
    makeLeaf(prim, q) {
      switch (prim) {
        case "ovalRevolve": {
          const solid = kernel.revolve(faceOfEdges(profileEdges(q.segs)), zAxis, 2 * Math.PI);
          return kernel.generalTransform(solid, [1, 0, 0, 0, 0, q.squeezeY, 0, 0, 0, 0, 1, 0]);
        }
        case "ellipsoid": return kernel.makeEllipsoid(q.A, q.B, q.C);
        case "ovalPrism": return kernel.extrude(ellipseFace(q.A, q.B), 0, 0, q.h);
        case "ring": {
          const section = q.section.circle ? faceOfEdges([kernel.makeCircleEdge(v(q.R, 0, 0), v(0, 1, 0), q.section.circle)])
            : rect(q.R - q.section.rect[0] / 2, q.R + q.section.rect[0] / 2, -q.section.rect[1] / 2, q.section.rect[1] / 2);
          return kernel.revolve(section, zAxis, q.deg * Math.PI / 180);
        }
        case "box": { const [x, y, z] = q.size; return kernel.makeBoxFromCorners(v(-x / 2, -y / 2, -z / 2), v(x / 2, y / 2, z / 2)); }
        case "cylinder": return kernel.makeCylinder(q.r, q.h);
        case "sphere": return kernel.makeSphere(q.r);
        case "loft": {
          const wires = q.rings.map(ring => kernel.makeWire([kernel.interpolatePoints(ring.map(p => v(...p)), true)]));
          return kernel.loft(wires, true, !!q.ruled);
        }
        case "tube": {
          const wiresOf = list => list.map(ring => kernel.makeWire([kernel.interpolatePoints(ring.map(p => v(...p)), true)]));
          const outer = wiresOf(q.outer), inner = wiresOf(q.inner);
          const skins = [kernel.loft(outer, false, !!q.ruled), kernel.loft(inner, false, !!q.ruled)];
          const caps = [0, outer.length - 1].map(i => kernel.addHolesInFace(kernel.makeFace(outer[i]), [inner[i]]));
          const solid = kernel.makeSolid(kernel.sew(skins.concat(caps), 1e-4));
          return kernel.getVolume(solid) < 0 ? kernel.reverseShape(solid) : solid;
        }
        case "gridSolid": case "gridTube": {
          /* occt-wasm has no surface through a grid of points: a smooth (not ruled) loft through
           * rings across the evenly resampled columns instead */
          const ringsOf = columns => columns[0].map((_, k) => columns.map(c => c[k]));
          if (prim === "gridSolid") return kernel.loft(ringsOf(q.columns).map(r => kernel.makeWire([kernel.interpolatePoints(r.map(p => v(...p)), true)])), true, false);
          return adapter.makeLeaf("tube", {outer: ringsOf(q.outer), inner: ringsOf(q.inner), ruled: false});
        }
        default: throw new Error("no leaf " + prim);
      }
    },
    transform: (s, M) => kernel.transform(s, M.slice(0, 12)),
    union: shapes => firstSolid(kernel.fuseAll(shapes)),
    cut: (s, tools) => firstSolid(kernel.cutAll(s, tools)),
    common: (a, b) => firstSolid(kernel.common(a, b)),
    volume: s => kernel.getVolume(s),
    isValid: s => kernel.isValid(s),
    step: s => kernel.exportStep(s),
    stl: (s, deflection) => kernel.exportStl(s, deflection),
    faceKinds(s) {
      const kinds = {};
      for (const f of kernel.getSubShapes(s, "face")) { const k = kernel.surfaceType(f); kinds[k] = (kinds[k] || 0) + 1; }
      return kinds;
    },
    freeAll: () => kernel.releaseAll()
  };
  return adapter;
}
