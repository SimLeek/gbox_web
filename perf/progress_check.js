/* Dev only: how evenly a calc's progress runs. Runs it with a listener that notes every
 * report, then prints, at each tenth of the real time, the fraction the bar showed and the
 * piece it named. A straight run (10% at 10%, ...) means the shares match the times; a jump
 * or a long flat stretch shows which piece's share to change.
 * node perf/progress_check.js joint [case]   (cases: perf/joint_cases.json) */
"use strict";
const PR = require("../lib/progress.js");
const runs = {
  joint: name => { const J = require("../joint/joint_calc.js"), cases = require("./joint_cases.json"); return () => J.design(cases[name || "cords"]); }
};
const [what, name] = process.argv.slice(2);
const fn = runs[what || "joint"](name), seen = [];
const t0 = performance.now();
PR.track(fn, (f, label) => seen.push([performance.now() - t0, f, label]));
const total = performance.now() - t0;
console.log(what + (name ? " " + name : "") + ": " + total.toFixed(0) + " ms, " + seen.length + " reports");
for (let k = 1; k <= 10; k++) {
  const t = total * k / 10, last = seen.filter(s => s[0] <= t + 1e-6).pop() || [0, 0, ""];
  console.log(String(k * 10).padStart(4) + "% of the time: bar at " + (100 * last[1]).toFixed(0).padStart(3) + "%  " + last[2]);
}
