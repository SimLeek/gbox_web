/* Dev only: the joint page's design() inputs for a few page settings, saved as JSON for
 * perf/profile.js (so a profile runs the calc alone, outside the page shim) */
"use strict";
const path = require("path"), fs = require("fs");
const {load} = require("../tests/page_shim.js");
const out = {};
let last = null;
const c = load(path.join(__dirname, "..", "index.html"), null, ctx => {
  const J = ctx.gbox.joint, real = J.design;
  J.design = p => { last = JSON.parse(JSON.stringify(p)); return {p, geo: null, problems: {shape: ["captured"], lines: [], ties: []}}; };
  ctx.restoreDesign = () => { J.design = real; };
}, {markup: "jointMarkup", page: "jointPage"});
const set = (id, v) => { c.els[id].value = v; c.els[id].fire("change"); };
out.cords = last;
set("hold", "sleeve"); out.sleeveNylon = last;
set("mat", "PETG (Ultimaker)"); out.sleevePETG = last;
set("mat", "Aluminum 6061-T6 (milled)"); out.sleeveAl = last;
fs.writeFileSync(path.join(__dirname, "joint_cases.json"), JSON.stringify(out, null, 1));
console.log(Object.keys(out).map(k => k + ": " + (out[k] ? out[k].mat + ", " + out[k].hold : "none")).join("\n"));
