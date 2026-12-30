/* Dev only: times joint_calc's design() on the saved page cases, required directly (no vm) */
"use strict";
const J = require("../joint/joint_calc.js"), cases = require("./joint_cases.json");
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(cases)) {
  const t = performance.now(); const S = J.design(cases[k]);
  console.log(k.padEnd(12), (performance.now() - t).toFixed(0).padStart(7), "ms", S.ok ? "ok" : "not ok");
}
