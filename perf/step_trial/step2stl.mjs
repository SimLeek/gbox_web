/* Dev only: STEP -> STL with occt-import-js (a separate OpenCascade reader), so each library's
 * STEP is checked by a program that did not write it. node step2stl.mjs <dir> */
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
const require = createRequire(import.meta.url);
const occtimportjs = require("occt-import-js");
const dir = process.argv[2], deflection = +(process.argv[3] || 0.01), occt = await occtimportjs();
const timing = {};
for (const f of fs.readdirSync(dir).filter(n => n.endsWith(".step"))) {
  const t0 = performance.now();
  const r = occt.ReadStepFile(new Uint8Array(fs.readFileSync(path.join(dir, f))), {linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: deflection, angularDeflection: 0.1});
  if (!r.success) { console.log(f, "READ FAILED"); continue; }
  const tris = [];
  for (const m of r.meshes) { const p = m.attributes.position.array, ix = m.index.array; for (let i = 0; i < ix.length; i++) tris.push(p[3 * ix[i]], p[3 * ix[i] + 1], p[3 * ix[i] + 2]); }
  const n = tris.length / 9, buf = Buffer.alloc(84 + 50 * n);
  buf.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) buf.writeFloatLE(tris[9 * i + k], 84 + 50 * i + 12 + 4 * k);
  fs.writeFileSync(path.join(dir, f.replace(/\.step$/, ".fromstep.stl")), buf);
  timing[f] = {readMs: performance.now() - t0, meshes: r.meshes.length, triangles: n};
  console.log(f, (performance.now() - t0).toFixed(0), "ms", r.meshes.length, "mesh", n, "tri");
}
fs.writeFileSync(path.join(dir, "step2stl_timing.json"), JSON.stringify(timing, null, 1));
