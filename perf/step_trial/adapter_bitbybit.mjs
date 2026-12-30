/* Dev only (STEP library trial): recipe.js leaves on bitbybit's OCCT (@bitbybit-dev/occt), through
 * its own high-level services only (its kernel exposes no raw OpenCascade classes). */
import {createRequire} from "node:module";
import path from "node:path";
const require = createRequire(import.meta.url);

export async function makeAdapter() {
  const t0 = performance.now();
  const root = path.dirname(require.resolve("@bitbybit-dev/occt/package.json"));
  const init = (await import(root + "/bitbybit-dev-occt/bitbybit-dev-occt.js")).default;
  /* (bundled with esbuild: the package uses extensionless ESM imports, which neither Node nor a
   * browser loads without a bundler) */
  const {OCCTService} = await import("./bitbybit_occt.bundle.mjs");
  const occ = await init();
  const occt = new OCCTService(occ);
  const loadMs = performance.now() - t0;
  const {shapes, operations, transforms, booleans, io} = occt;
  const toColumnMajor = M => [M[0], M[4], M[8], 0, M[1], M[5], M[9], 0, M[2], M[6], M[10], 0, M[3], M[7], M[11], 1];
  const P = (r, z) => [r, 0, z];
  function profileWire(segs) {
    const parts = segs.map(s => {
      if (s.type === "line") return shapes.edge.line({start: P(...s.p0), end: P(...s.p1)});
      if (s.type === "arc") {
        const at = a => P(s.center[0] + s.r * Math.cos(a), s.center[1] + s.r * Math.sin(a));
        return shapes.edge.arcThroughThreePoints({start: at(s.from), middle: at((s.from + s.to) / 2), end: at(s.to)});
      }
      return shapes.wire.interpolatePoints({points: s.pts.map(p => P(p[0], p[1])), periodic: false, tolerance: 1e-7});
    });
    return shapes.wire.combineEdgesAndWiresIntoAWire({shapes: parts});
  }
  const closedSpline = ring => shapes.wire.interpolatePoints({points: ring, periodic: true, tolerance: 1e-7});
  const volume = s => shapes.solid.getSolidVolume({shape: s});
  const firstSolid = s => { const list = shapes.solid.getSolids({shape: s}); return list.length === 1 ? list[0] : s; };
  const adapter = {
    name: "bitbybit", loadMs, occt,
    makeLeaf(prim, q) {
      switch (prim) {
        case "ovalRevolve": {
          const face = shapes.face.createFaceFromWire({shape: profileWire(q.segs), planar: true});
          const solid = operations.revolve({shape: face, angle: 360, direction: [0, 0, 1]});
          return transforms.scale3d({shape: solid, scale: [1, q.squeezeY, 1], center: [0, 0, 0]});
        }
        case "ellipsoid": return transforms.scale3d({shape: shapes.solid.createSphere({radius: 1, center: [0, 0, 0]}), scale: [q.A, q.B, q.C], center: [0, 0, 0]});
        case "ovalPrism": {
          let face = shapes.face.createEllipseFace({center: [0, 0, 0], direction: [0, 0, 1], radiusMajor: Math.max(q.A, q.B), radiusMinor: Math.min(q.A, q.B)});
          /* (which way the major axis lies is the kernel's choice: turned if it isn't along x for A >= B) */
          const box = operations.boundingBoxSizeOfShape({shape: face});
          if ((box[0] >= box[1]) !== (q.A >= q.B)) face = transforms.rotate({shape: face, axis: [0, 0, 1], angle: 90});
          return operations.extrude({shape: face, direction: [0, 0, q.h]});
        }
        case "ring": {
          const section = q.section.circle ? shapes.face.createCircleFace({center: [q.R, 0, 0], direction: [0, 1, 0], radius: q.section.circle})
            : (() => { const [d, w] = q.section.rect, x0 = q.R - d / 2, x1 = q.R + d / 2; return shapes.face.createPolygonFace({points: [[x0, 0, -w / 2], [x1, 0, -w / 2], [x1, 0, w / 2], [x0, 0, w / 2]]}); })();
          return operations.revolve({shape: section, angle: q.deg, direction: [0, 0, 1]});
        }
        case "box": { const [x, y, z] = q.size; return shapes.solid.createBox({width: x, height: y, length: z, center: [0, 0, 0], originOnCenter: true}); }
        case "cylinder": return shapes.solid.createCylinder({radius: q.r, height: q.h, center: [0, 0, 0], direction: [0, 0, 1], originOnCenter: false});
        case "sphere": return shapes.solid.createSphere({radius: q.r, center: [0, 0, 0]});
        case "loft": return operations.loftAdvanced({shapes: q.rings.map(closedSpline), makeSolid: true, straight: !!q.ruled});
        case "tube": {
          const outer = q.outer.map(closedSpline), inner = q.inner.map(closedSpline);
          const skins = [outer, inner].map(ws => operations.loftAdvanced({shapes: ws, makeSolid: false, straight: !!q.ruled}));
          const caps = [0, outer.length - 1].map(i => shapes.face.createFaceFromWires({shapes: [outer[i], inner[i]], planar: true}));
          const faces = skins.flatMap(s => shapes.face.getFaces({shape: s})).concat(caps);
          const solid = shapes.solid.fromClosedShell({shape: shapes.shell.sewFaces({shapes: faces, tolerance: 1e-4})});
          return solid;
        }
        case "gridSolid": case "gridTube": {
          /* one smooth periodic skin through each grid, flat rings or discs at its two ends */
          const skin = columns => shapes.face.fromPointGrid({points: columns, interpolate: true, periodic: true});
          const ends = face => shapes.edge.getEdges({shape: face}).filter(e => { const p = shapes.edge.startPointOnEdge({shape: e}), q = shapes.edge.endPointOnEdge({shape: e}); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6; })
            .map(e => shapes.wire.createWireFromEdge({shape: e})).sort((u, w) => shapes.wire.startPointOnWire({shape: u})[2] - shapes.wire.startPointOnWire({shape: w})[2]);
          const outer = skin(q.columns || q.outer), oe = ends(outer);
          let faces = [outer];
          if (prim === "gridSolid") faces = faces.concat(oe.map(w => shapes.face.createFaceFromWire({shape: w, planar: true})));
          else {
            const inner = skin(q.inner), ie = ends(inner);
            faces = faces.concat([inner], [0, 1].map(i => shapes.face.createFaceFromWires({shapes: [oe[i], ie[i]], planar: true})));
          }
          return shapes.solid.fromClosedShell({shape: shapes.shell.sewFaces({shapes: faces, tolerance: 1e-4})});
        }
        default: throw new Error("no leaf " + prim);
      }
    },
    transform: (s, M) => transforms.transformByMatrix({shape: s, transformation: toColumnMajor(M)}),
    union: list => firstSolid(booleans.union({shapes: list, keepEdges: false})),
    cut: (s, tools) => firstSolid(booleans.difference({shape: s, shapes: tools, keepEdges: false})),
    common: (a, b) => firstSolid(booleans.intersection({shapes: [a, b], keepEdges: false})),
    volume,
    step: s => io.saveShapeSTEP({shape: s, fileName: "part.step", tryDownload: false, adjustYtoZ: false}),
    stl: (s, deflection) => io.saveShapeStl({shape: s, fileName: "part.stl", precision: deflection, tryDownload: false, adjustYtoZ: false, binary: true}),
    faceKinds: s => ({faces: shapes.face.getFaces({shape: s}).length})
  };
  return adapter;
}
