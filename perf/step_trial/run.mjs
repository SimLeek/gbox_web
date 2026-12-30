/* Dev only (STEP library trial): node run.mjs <library> <out dir> [jobs]
 * Builds the oval joint socket and tie-in sleeve with one library, writes STEP and the
 * library's own STL, and a timing/report JSON. Library: occtwasm | replicad | bitbybit */
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
const require = createRequire(import.meta.url);
const R = require("./recipe.js"), {build, opTimes} = require("./builder.js");

const [library, OUT, jobsArg] = process.argv.slice(2);
const {makeAdapter} = await import("./adapter_" + library + ".mjs");
const adapter = await makeAdapter();
const report = {library, loadMs: adapter.loadMs, jobs: {}};
console.log(library, "load", adapter.loadMs.toFixed(0), "ms");

const design = name => JSON.parse(fs.readFileSync(path.join(OUT, name + "_design.json"), "utf8"));
const JOBS = {
  socket_tiein: () => { const d = design("sleeveTieIn"); return R.socket(d.S); },
  socket_cords: () => { const d = design("cords"); return R.socket(d.S); },
  sleeve_tiein: () => { const d = design("sleeveTieIn"), p = d.poses.rest; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: true, columnStep: 2}); },
  "sleevebody_rest": () => { const d = design("sleeveTieIn"), p = d.poses.rest; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: false, columnStep: 2}); },
  "sleevebody_flex40": () => { const d = design("sleeveTieIn"), p = d.poses.flex40; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: false, columnStep: 2}); },
  "sleevebody_mixed": () => { const d = design("sleeveTieIn"), p = d.poses.mixed; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: false, columnStep: 2}); },
  sleeve_tiein_smooth: () => { const d = design("sleeveTieIn"), p = d.poses.rest; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: true, columnStep: 2, smooth: true}); },
  sleevebody_smooth_rest: () => { const d = design("sleeveTieIn"), p = d.poses.rest; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: false, columnStep: 2, smooth: true}); },
  sleevebody_smooth_flex40: () => { const d = design("sleeveTieIn"), p = d.poses.flex40; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: false, columnStep: 2, smooth: true}); },
  sleevebody_smooth_mixed: () => { const d = design("sleeveTieIn"), p = d.poses.mixed; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: false, columnStep: 2, smooth: true}); },
  sleeve_tiein_smooth_mixed: () => { const d = design("sleeveTieIn"), p = d.poses.mixed; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: true, columnStep: 2, smooth: true}); },
  "sleeve_tiein_mixed": () => { const d = design("sleeveTieIn"), p = d.poses.mixed; return R.sleeve(d.S, p, R.fromPose(p.T), {withStraps: true, columnStep: 2}); }
};
const jobs = jobsArg ? jobsArg.split(",") : Object.keys(JOBS);
for (const job of jobs) {
  const entry = report.jobs[job] = {};
  try {
    const tree = JOBS[job]();
    entry.leaves = R.countLeaves(tree);
    let t0 = performance.now();
    const shape = build(tree, adapter);
    entry.buildMs = performance.now() - t0;
    entry.ops = Object.fromEntries(Object.entries(opTimes).map(([k, ms]) => [k, Math.round(ms)]));
    for (const k of Object.keys(opTimes)) delete opTimes[k];
    entry.volume = adapter.volume(shape);
    entry.valid = adapter.isValid ? adapter.isValid(shape) : null;
    if (adapter.faceKinds) entry.faces = adapter.faceKinds(shape);
    t0 = performance.now();
    const step = await adapter.step(shape);
    entry.stepMs = performance.now() - t0;
    fs.writeFileSync(path.join(OUT, job + "_" + library + ".step"), step);
    entry.stepBytes = Buffer.byteLength(step);
    t0 = performance.now();
    const stl = await adapter.stl(shape, 0.01);
    entry.stlMs = performance.now() - t0;
    fs.writeFileSync(path.join(OUT, job + "_" + library + ".stl"), Buffer.from(stl.buffer ? new Uint8Array(stl.buffer, stl.byteOffset, stl.byteLength) : stl));
    console.log(job, "build", entry.buildMs.toFixed(0), "ms step", entry.stepMs.toFixed(0), "ms vol", entry.volume.toFixed(1), "mm3 valid", entry.valid, JSON.stringify(entry.faces || {}), JSON.stringify(entry.ops));
  } catch (e) {
    entry.error = String(e && e.message || e);
    console.log(job, "FAILED", entry.error.slice(0, 400));
  }
  if (adapter.freeAll) adapter.freeAll();
}
fs.writeFileSync(path.join(OUT, "report_" + library + (jobsArg ? "_" + jobs.join("-") : "") + ".json"), JSON.stringify(report, null, 1));
