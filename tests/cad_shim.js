/* The CAD libraries lib/cad.js builds parts with (the joint's: joint/joint_cad.js), from node_modules
 * at the versions the page loads from jsdelivr, loaded once per test file. OpenCascade's own
 * printing (a STEP file's statistics) is silenced, as on the page. */
"use strict";
const path = require("path");
let loading = null;
function loadCad() {
  if (loading) return loading;
  const dist = path.join(__dirname, "..", "node_modules", "replicad-opencascadejs", "dist");
  loading = Promise.all([import("replicad"), import(path.join(dist, "replicad_single.js"))])
    .then(([replicad, occt]) => occt.default({locateFile: () => path.join(dist, "replicad_single.wasm"), print: () => {}, printErr: () => {}})
      .then(oc => { replicad.setOC(oc); return {replicad, oc}; }));
  return loading;
}
module.exports = {loadCad};
