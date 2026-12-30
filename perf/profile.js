/* Dev only: summarizes a .cpuprofile (from node --cpu-prof) by function: self ms and
 * inclusive ms (time with the function anywhere on the stack, counted once per sample).
 * Run: node --cpu-prof --cpu-prof-dir=/tmp/prof perf/time_joint.js sleevePETG
 *      node perf/profile.js /tmp/prof/<file>.cpuprofile [rows] */
"use strict";
const fs = require("fs");
const prof = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), rows = +process.argv[3] || 40;
const byId = new Map(prof.nodes.map(n => [n.id, n])), parent = new Map();
for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n.id);
const key = n => n.callFrame.functionName + " " + n.callFrame.url.split("/").slice(-2).join("/") + ":" + (n.callFrame.lineNumber + 1);
const self = new Map(), incl = new Map();
const dt = prof.timeDeltas;
for (let i = 0; i < prof.samples.length; i++) {
  const ms = (dt[i + 1] !== undefined ? dt[i + 1] : 0) / 1000;
  let id = prof.samples[i];
  const k0 = key(byId.get(id));
  self.set(k0, (self.get(k0) || 0) + ms);
  const seen = new Set();
  while (id !== undefined) { const k = key(byId.get(id)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + ms); } id = parent.get(id); }
}
const show = (title, m) => {
  console.log("\n" + title);
  [...m].filter(([k]) => !/^\(|^ :0/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, rows).forEach(([k, v]) => console.log(v.toFixed(0).padStart(8) + " ms  " + k));
};
show("inclusive", incl); show("self", self);
