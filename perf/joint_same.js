/* Dev only: checks that a speed-up leaves joint design() results exactly as they were.
 * node perf/joint_same.js save   -> writes /tmp/joint_baseline.json from the current code
 * node perf/joint_same.js        -> compares the current code against it */
"use strict";
const fs = require("fs"), J = require("../joint/joint_calc.js"), cases = require("./joint_cases.json");
const FILE = "/tmp/joint_baseline.json", out = {};
const clean = S => JSON.parse(JSON.stringify(S, (k, v) => (typeof v === "function" ? "fn" : v instanceof Float64Array ? Array.from(v) : (typeof v === "number" && !isFinite(v) ? String(v) : v))));
for (const k of Object.keys(cases)) { const t = performance.now(); out[k] = clean(J.design(cases[k])); console.log(k, (performance.now() - t).toFixed(0) + " ms"); }
if (process.argv[2] === "save") fs.writeFileSync(FILE, JSON.stringify(out));
else {
  const base = JSON.parse(fs.readFileSync(FILE, "utf8"));
  let diffs = 0;
  const walk = (a, b, at) => {
    if (diffs > 20) return;
    if (typeof a !== typeof b || (a && b && typeof a === "object" && Array.isArray(a) !== Array.isArray(b))) { diffs++; console.log("type", at); return; }
    if (a && typeof a === "object") { const keys = new Set([...Object.keys(a), ...Object.keys(b)]); for (const key of keys) walk(a[key], b[key], at + "." + key); return; }
    if (a !== b) { diffs++; console.log("diff", at, a, b); }
  };
  walk(base, out, "");
  console.log(diffs ? diffs + " differences" : "identical");
}
/* the view's paths rebuilt from a copy (as a worker sends it) match the design's own */
{
  const S = J.design(cases.sleeveAl), C = structuredClone(Object.fromEntries(Object.entries(S).filter(([, v]) => typeof v !== "function"))), V = J.viewRoutes(C);
  let worst = 0;
  for (const [fl, sd] of [[0, 0], [30, 10], [-50, 20], [10, -25]]) {
    const T = J.viewPose(S, fl, sd);
    for (const l of S.lines) { const a = S.lineRoute(T, l), b = V.lineRoute(T, l); a.forEach((q, i) => q.forEach((x, k) => { worst = Math.max(worst, Math.abs(x - b[i][k])); })); }
    for (const t of S.ties) { const a = S.tieRoute(T, t), b = V.tieRoute(T, t); a.forEach((q, i) => q.forEach((x, k) => { worst = Math.max(worst, Math.abs(x - b[i][k])); })); }
  }
  console.log("view paths from a copy: largest difference", worst, "mm");
}
