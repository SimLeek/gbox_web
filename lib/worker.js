/* The worker side of lib/jobs.js. Each worker of the pool loads workerpool and the page's own
 * calc scripts (their addresses come in this script's #fragment, set by jobs.js, so the
 * worker runs the very copies the page runs, lib/jobs.js among them), then runs one function at a time:
 * run("joint.design", [p]) calls gbox.joint.design(p), with lib/progress.js sending its
 * progress back as it goes. Results go back without their functions (a worker can't send
 * those), and their typed arrays are moved, not copied.
 *
 * In a page (no importScripts) this file only gives jobs.js its own address. */
"use strict";
(function (root) {
const inWorker = typeof root.importScripts === "function" && typeof root.document === "undefined";
if (!inWorker) {
  /* the page: jobs.js finds this script's stamped address among the page's scripts */
  root.gbox = root.gbox || {};
  root.gbox.workerScript = true;
  return;
}
let scripts = [];
try { scripts = JSON.parse(decodeURIComponent(root.location.hash.slice(1))); } catch (e) { scripts = []; }
root.importScripts(...scripts);
const G = root.gbox, PR = G.progress, WP = root.workerpool, plain = G.jobs.plain;
/* every typed array's buffer in a result, once each, to move rather than copy */
function buffers(v, seen, out) {
  if (v === null || typeof v !== "object" || seen.has(v)) return out;
  seen.add(v);
  if (ArrayBuffer.isView(v)) { if (!out.includes(v.buffer)) out.push(v.buffer); return out; }
  for (const k of Object.keys(v)) buffers(v[k], seen, out);
  return out;
}
function find(path) {
  let fn = G;
  for (const k of path.split(".")) fn = fn && fn[k];
  if (typeof fn !== "function") throw new Error("No function " + path + " in the worker.");
  return fn;
}
function run(path, args) {
  const fn = find(path);
  const send = (f, label) => WP.workerEmit({f, label});
  const answer = out => { const copy = plain(out); return new WP.Transfer(copy, buffers(copy, new Set(), [])); };
  const out = PR.track(() => fn(...(args || [])), send);
  return out && typeof out.then === "function" ? out.then(answer) : answer(out);
}
WP.worker({run});
})(typeof self !== "undefined" ? self : globalThis);
