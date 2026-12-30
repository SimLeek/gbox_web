/* Dev only: builds the current manifold-3d joint solids for each case, saves STL, timings,
 * the design data (no functions) and the sleeve's section grids at rest and bent */
"use strict";
const path = require("path"), fs = require("fs");
const REPO = path.join(__dirname, "..", "..");
const J = require(REPO + "/joint/joint_calc.js");
const JS = require(REPO + "/joint/joint_solids.js");
const KN = require(REPO + "/lib/kernel.js");
const OUT = process.argv[2], cases = JSON.parse(fs.readFileSync(path.join(OUT, "cases.json"), "utf8"));
const only = process.argv[3] ? process.argv[3].split(",") : Object.keys(cases);
const POSES = {rest: [0, 0], flex40: [40, 0], mixed: [-30, 20]};
function writeStl(file, mesh) {
  const t = mesh.triangles, p = mesh.positions, n = t.length / 3, buf = Buffer.alloc(84 + 50 * n);
  buf.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) buf.writeFloatLE(p[3 * t[3 * i + c] + k], 84 + 50 * i + 12 + 12 * c + 4 * k);
  fs.writeFileSync(file, buf);
}
const clean = S => JSON.parse(JSON.stringify(S, (k, v) => (typeof v === "function" ? undefined : v instanceof Float64Array || v instanceof Float32Array ? Array.from(v) : (typeof v === "number" && !isFinite(v) ? null : v))));
(async () => {
  const Module = (await import(REPO + "/node_modules/manifold-3d/manifold.js")).default;
  let t0 = performance.now();
  const w = await Module(); w.setup();
  const timing = {load: performance.now() - t0};
  for (const name of only) {
    const p = cases[name];
    t0 = performance.now(); const S = J.design(p); const tDesign = performance.now() - t0;
    t0 = performance.now(); const out = JS.build(w, S); const tBuild = performance.now() - t0;
    timing[name] = {design: tDesign, build: tBuild, volumes: out.volumes};
    console.log(name, "design", tDesign.toFixed(0), "ms build", tBuild.toFixed(0), "ms vol", JSON.stringify(out.volumes));
    for (const part of ["head", "socket", "sleeve"]) if (out[part]) writeStl(path.join(OUT, name + "_" + part + "_manifold.stl"), out[part]);
    const data = {S: clean(S), poses: {}};
    if (S.sleeve) {
      for (const [pose, [fl, sd]] of Object.entries(POSES)) {
        const T = pose === "rest" ? {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]} : J.viewPose(S, fl, sd);
        t0 = performance.now(); const sf = J.sleeveSurface(S, T, 96); const tGrid = performance.now() - t0;
        const sm = J.sleeveMesh(S, T, 96);
        /* the sleeve's body alone (no straps, no holes) as the mesh has it, through manifold for a clean solid */
        const body = new w.Manifold(new w.Mesh({numProp: 3, vertProperties: Float32Array.from(sm.positions), triVerts: Uint32Array.from(sm.triangles)}));
        writeStl(path.join(OUT, name + "_sleevebody-" + pose + "_manifold.stl"), KN.meshOf(body));
        data.poses[pose] = {T, inner: sf.inner, outer: sf.outer, gridMs: tGrid, volume: body.volume()};
        body.delete();
      }
    }
    fs.writeFileSync(path.join(OUT, name + "_design.json"), JSON.stringify(data));
  }
  fs.writeFileSync(path.join(OUT, "timing_manifold_" + only.join("-") + ".json"), JSON.stringify(timing, null, 1));
})();
