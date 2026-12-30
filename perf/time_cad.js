/* Dev only: the oval joint's CAD build (joint/joint_cad.js) timed per part and operation,
 * fast (the view) and slow (export, with STEP), on the saved page cases and a tie-in strap
 * sleeve. The numbers in docs/cad.md come from here. One core, node; a browser's WASM runs
 * about the same, plus the libraries' download and compile on first use.
 *
 *   node perf/time_cad.js [case ...] */
"use strict";
const J = require("../joint/joint_calc.js"), JD = require("../joint/joint_cad.js");
const {loadCad} = require("../tests/cad_shim.js");
const CASES = Object.assign({}, require("./joint_cases.json"));
CASES.sleeveStrap = JSON.parse(JSON.stringify(CASES.sleeveNylon));
CASES.sleeveStrap.ties.forEach(t => { t.anchor = "strap"; });
(async () => {
  let t0 = performance.now();
  const cad = await loadCad();
  console.log("load (node, from disk)", (performance.now() - t0).toFixed(0), "ms");
  const only = process.argv.slice(2);
  for (const name of only.length ? only : Object.keys(CASES)) {
    const S = J.design(CASES[name]);
    for (const opts of [{mode: "fast"}, {mode: "slow", step: true}]) {
      t0 = performance.now();
      const P = JD.build(cad, S, opts);
      const total = performance.now() - t0, vertices = ["head", "socket", "cap", "sleeve"].filter(k => P[k]).map(k => k + " " + P[k].positions.length / 3).join(", ");
      console.log(name.padEnd(12), opts.mode.padEnd(5), (total / 1000).toFixed(1).padStart(5), "s |", Object.entries(P.times).map(([k, v]) => k + " " + (v / 1000).toFixed(2) + " s").join(", "), "| vertices:", vertices);
    }
  }
})();
