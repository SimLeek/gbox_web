/* Progress of a long calc, for the page's green bar. Each function says how far through
 * its own work it is, 0 to 1; a caller gives each piece of its work a share of its own
 * 0 to 1, so the fractions nest:
 *
 *   part(0, 0.25, sizeA)          sizeA's 0..1 is the first quarter
 *   part(0.25, 0.5, sizeB)        sizeB's 0..1 is the second quarter; inside sizeB,
 *     part(0, 0.2, stepB1)        its first fifth done -> 0.25 + 0.2 * 0.25 = 30% overall
 *
 * Shares come from measured times (perf/progress_check.js shows how even a bar runs).
 * With no one listening (the node tests, a page without a bar) every call returns at once,
 * so the calcs stay as fast as before. Reports are thinned to one per REPORT_MS and never
 * go backwards. No DOM. */
"use strict";
(function (root) {
/* (perf/progress_check.js sets PROGRESS_MS=0 to see every report) */
const envMs = root.process && root.process.env ? root.process.env.PROGRESS_MS : undefined;
const REPORT_MS = envMs !== undefined && envMs !== "" ? +envMs : 50;
let listener = null, low = 0, width = 1, label = "", shown = 0, shownAt = 0, shownLabel = "";
const stack = [];
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
function send(force) {
  const value = Math.max(shown, Math.min(1, low));
  const t = now();
  if (!force && t - shownAt < REPORT_MS && label === shownLabel) return;
  shown = value; shownAt = t; shownLabel = label;
  listener(value, label);
}
/* how far through the current piece: f from 0 to 1 */
function at(f) {
  if (!listener) return;
  const keep = low;
  low = keep + width * Math.max(0, Math.min(1, f));
  send(false);
  low = keep;
}
/* step i of n done */
function step(i, n) { if (listener && n > 0) at(i / n); }
/* a search that halves its bracket from width0 down to tol: how far it is at width now */
function halving(width0, widthNow, tol) {
  if (!listener || !(width0 > tol)) return;
  at(Math.log(width0 / Math.max(widthNow, tol)) / Math.log(width0 / tol));
}
/* runs fn as the piece from f0 to f1 of the current one (fn's own 0..1 maps there); name,
 * if given, is shown after the page's label while it runs. Returns what fn returns */
function part(f0, f1, fn, name) {
  if (!listener) return fn();
  at(f0);
  stack.push([low, width, label]);
  low += width * f0; width *= f1 - f0;
  if (name) label = name;
  try { return fn(); } finally {
    [low, width, label] = stack.pop();
    at(f1);
  }
}
/* runs fn with onProgress(fraction 0..1, name) told how far it is; the end is always sent */
function track(fn, onProgress) {
  const outer = [listener, low, width, label, shown, shownAt, shownLabel, stack.length];
  listener = onProgress; low = 0; width = 1; label = ""; shown = 0; shownAt = 0; shownLabel = "";
  /* (work that goes on after an await, a promise: its resume() sends the end; a 100% here
   * would show while it still runs, and the bar never goes back) */
  try { const out = fn(); if (!(out && typeof out.then === "function")) { low = 1; send(true); } return out; } finally {
    [listener, low, width, label, shown, shownAt, shownLabel] = outer;
    stack.length = outer[7];
  }
}
/* for work that goes on after an await (a library loading, then the work): called before
 * the await, returns run(fn), which runs fn later with the same listener, fn's 0..1 the rest
 * of the bar from where it stood. With no one listening, run(fn) just calls fn */
function resume() {
  const keep = listener, from = Math.max(shown, Math.min(1, low));
  if (!keep) return fn => fn();
  return fn => track(fn, (f, name) => keep(from + (1 - from) * f, name));
}
const api = {at, step, halving, part, track, resume, REPORT_MS};
root.gbox = root.gbox || {};
root.gbox.progress = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
