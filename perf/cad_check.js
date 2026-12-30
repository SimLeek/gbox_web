/* Dev only: the CAD parts (joint/joint_cad.js) against the mesh build (joint/joint_solids.js),
 * the check docs/README.md plans for each page's move to CAD: in one frame, exact booleans
 * with manifold-3d, old minus new and new minus old; the leftover volume is the score. The
 * CAD part is its slow build (straps joined), meshed to the files' tolerance; its STEP is
 * read back by occt-import-js (a separate OpenCascade reader) and its volume compared too.
 * Writes each part's STL (old, new) and STEP to the out dir for a look.
 *
 *   node perf/cad_check.js <out dir> [case ...]      (cases: perf/joint_cases.json, and
 *                                                     sleeveStrap: sleeveNylon with tie-in straps) */
"use strict";
const fs = require("fs"), path = require("path");
const J = require("../joint/joint_calc.js"), JD = require("../joint/joint_cad.js"), JS = require("../joint/joint_solids.js");
const {loadCad} = require("../tests/cad_shim.js");
const CASES = Object.assign({}, require("./joint_cases.json"));
CASES.sleeveStrap = JSON.parse(JSON.stringify(CASES.sleeveNylon));
CASES.sleeveStrap.ties.forEach(t => { t.anchor = "strap"; });
const [OUT, ...only] = process.argv.slice(2);
function writeStl(file, mesh) {
  const t = mesh.triangles, p = mesh.positions, n = t.length / 3, buf = Buffer.alloc(84 + 50 * n);
  buf.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) buf.writeFloatLE(p[3 * t[3 * i + c] + k], 84 + 50 * i + 12 + 12 * c + 4 * k);
  fs.writeFileSync(file, buf);
}
(async () => {
  fs.mkdirSync(OUT, {recursive: true});
  const cad = await loadCad(), occt = await require("occt-import-js")();
  const w = await (await import("manifold-3d")).default(); w.setup();
  /* (the CAD mesh repeats each vertex per face it borders: merged first, to 1e-5 mm) */
  const weld = m => {
    const key = new Map(), pos = [], tri = new Uint32Array(m.triangles.length), p = m.positions;
    for (let i = 0; i < m.triangles.length; i++) {
      const j = m.triangles[i], k = Math.round(p[3 * j] * 1e5) + "," + Math.round(p[3 * j + 1] * 1e5) + "," + Math.round(p[3 * j + 2] * 1e5);
      let id = key.get(k);
      if (id === undefined) { id = key.size; key.set(k, id); pos.push(p[3 * j], p[3 * j + 1], p[3 * j + 2]); }
      tri[i] = id;
    }
    return {positions: Float32Array.from(pos), triangles: tri};
  };
  const man = m => { const q = weld(m); return new w.Manifold(new w.Mesh({numProp: 3, vertProperties: q.positions, triVerts: q.triangles})); };
  const report = {};
  for (const name of only.length ? only : Object.keys(CASES)) {
    const S = J.design(CASES[name]), old = JS.build(w, S), P = JD.build(cad, S, {mode: "slow", step: true});
    report[name] = {};
    for (const part of ["head", "socket", "cap", "sleeve"]) {
      if (!old[part] || !P[part]) continue;
      const a = man(old[part]), b = man(P[part]);
      const r = occt.ReadStepFile(new TextEncoder().encode(P.step[part]), {linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.01, angularDeflection: 0.1});
      let stepVolume = 0;
      for (const m of r.meshes) {
        const p = m.attributes.position.array, ix = m.index.array;
        for (let i = 0; i < ix.length; i += 3) {
          const q = [ix[i], ix[i + 1], ix[i + 2]].map(j => [p[3 * j], p[3 * j + 1], p[3 * j + 2]]);
          stepVolume += (q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0])) / 6;
        }
      }
      const oldMinusNew = w.Manifold.difference([a, b]).volume(), newMinusOld = w.Manifold.difference([b, a]).volume();
      /* the leftover over the part's surface: about how thick the difference is, mm */
      const area = b.surfaceArea();
      report[name][part] = {oldVolume: +a.volume().toFixed(1), newVolume: +P.volumes[part].toFixed(1), stepVolume: +stepVolume.toFixed(1),
                            oldMinusNew: +oldMinusNew.toFixed(2), newMinusOld: +newMinusOld.toFixed(2), meanGapMm: +((oldMinusNew + newMinusOld) / area).toFixed(4), stepSolids: r.meshes.length};
      writeStl(path.join(OUT, name + "_" + part + "_mesh.stl"), old[part]);
      writeStl(path.join(OUT, name + "_" + part + "_cad.stl"), P[part]);
      fs.writeFileSync(path.join(OUT, name + "_" + part + ".step"), P.step[part]);
      console.log(name.padEnd(12), part.padEnd(7), JSON.stringify(report[name][part]));
      a.delete(); b.delete();
    }
  }
  fs.writeFileSync(path.join(OUT, "cad_check.json"), JSON.stringify(report, null, 1));
})();
