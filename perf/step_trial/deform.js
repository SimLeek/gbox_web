/* Dev only (STEP library trial): the fallback for animation. The sleeve is built once in CAD at
 * rest and meshed; each frame its mesh points are moved with the calc's own sleeve grid (the
 * bones: joint_calc.js sleeveSurface at the frame's pose), so CAD stays out of the frame loop.
 *
 * Each point is tied once to the rest grid: its column (angle round the oval), its row (along
 * the limb) and how far it sits from the inner skin to the outer (0 to 1). A frame moves it to
 * the same place in that frame's grid. Points under the inner skin (the straps, in the parts'
 * walls) move with their part: the socket's stay, the head's turn with the head.
 *
 * node deform.js <out dir> <rest STL> <tag> */
"use strict";
const fs = require("fs"), path = require("path");
const J = require("../../joint/joint_calc.js");
const [OUT, REST_STL, TAG] = process.argv.slice(2);
const cases = JSON.parse(fs.readFileSync(path.join(OUT, "cases.json"), "utf8"));

function readStl(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(80), p = new Float32Array(9 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) p[9 * i + k] = b.readFloatLE(84 + 50 * i + 12 + 4 * k);
  return p;
}
function writeStl(file, p) {
  const n = p.length / 9, buf = Buffer.alloc(84 + 50 * n);
  buf.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) buf.writeFloatLE(p[9 * i + k], 84 + 50 * i + 12 + 4 * k);
  fs.writeFileSync(file, buf);
}

let t0 = performance.now();
const S = J.design(cases.sleeveTieIn);
console.log("design", (performance.now() - t0).toFixed(0), "ms (once per design, not per frame)");
const g = S.geo, COLS = 48 /* the page's SLEEVE_COLS */, I = {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]};
const rest = J.sleeveSurface(S, I, COLS), C = rest.inner.length, R = rest.inner[0].length;
const ovalScale = (x, y) => Math.hypot(x / g.a, y / g.b) * g.a;

/* ---------- tie each point to the rest grid, once ---------- */
const corners = readStl(REST_STL), count = corners.length / 3;
t0 = performance.now();
const column = new Float64Array(count), row = new Float64Array(count), across = new Float64Array(count), part = new Int8Array(count);
const zMid = (S.sleeve.zLow + S.sleeve.zHigh) / 2;
for (let i = 0; i < count; i++) {
  const x = corners[3 * i], y = corners[3 * i + 1], z = corners[3 * i + 2];
  let th = Math.atan2(y / g.b, x / g.a); if (th < 0) th += 2 * Math.PI;
  const c = th / (2 * Math.PI) * C, j0 = Math.floor(c) % C, j1 = (j0 + 1) % C, f = c - Math.floor(c);
  /* the row: where the column (blended between its two neighbours) reaches this z; at rest
   * every column climbs the limb, so z sets it */
  const zAt = k => (1 - f) * rest.inner[j0][k][2] + f * rest.inner[j1][k][2];
  let k = 0;
  while (k < R - 2 && zAt(k + 1) < z) k++;
  const z0 = zAt(k), z1 = zAt(k + 1), fk = Math.max(0, Math.min(1, z1 > z0 ? (z - z0) / (z1 - z0) : 0));
  const blend = side => { const p = (jj, kk) => side[jj][kk]; const q = (jj) => [0, 1, 2].map(m => (1 - fk) * p(jj, k)[m] + fk * p(jj, k + 1)[m]); const a = q(j0), b = q(j1); return [0, 1, 2].map(m => (1 - f) * a[m] + f * b[m]); };
  const inner = blend(rest.inner), outer = blend(rest.outer);
  const si = ovalScale(inner[0], inner[1]), so = ovalScale(outer[0], outer[1]), s = ovalScale(x, y);
  column[i] = c; row[i] = k + fk; across[i] = so > si ? (s - si) / (so - si) : 0;
  /* under the inner skin by more than a hair: a strap in a part's wall, moved with that part */
  part[i] = across[i] < -0.05 ? (z > zMid ? 2 : 1) : 0;
}
const tieMs = performance.now() - t0;
console.log("tie", count, "points to the grid", tieMs.toFixed(0), "ms (once per design)");

/* ---------- a frame: the grid at the pose, then every point from its ties ---------- */
function frame(T) {
  const tg = performance.now();
  const grid = J.sleeveSurface(S, T, COLS);
  const gridMs = performance.now() - tg, tm = performance.now(), out = new Float32Array(corners.length);
  for (let i = 0; i < count; i++) {
    if (part[i] === 1) { out[3 * i] = corners[3 * i]; out[3 * i + 1] = corners[3 * i + 1]; out[3 * i + 2] = corners[3 * i + 2]; continue; }
    if (part[i] === 2) {
      const p = [corners[3 * i], corners[3 * i + 1], corners[3 * i + 2]];
      for (let m = 0; m < 3; m++) out[3 * i + m] = T.R[m][0] * p[0] + T.R[m][1] * p[1] + T.R[m][2] * p[2] + T.t[m];
      continue;
    }
    const c = column[i], j0 = Math.floor(c) % C, j1 = (j0 + 1) % C, f = c - Math.floor(c);
    const k = Math.min(R - 2, Math.floor(row[i])), fk = row[i] - k, t = across[i];
    for (let m = 0; m < 3; m++) {
      const at = side => (1 - f) * ((1 - fk) * side[j0][k][m] + fk * side[j0][k + 1][m]) + f * ((1 - fk) * side[j1][k][m] + fk * side[j1][k + 1][m]);
      out[3 * i + m] = (1 - t) * at(grid.inner) + t * at(grid.outer);
    }
  }
  return {out, gridMs, moveMs: performance.now() - tm};
}
const report = {points: count, tieMs, frames: {}};
for (const [pose, fl, sd] of [["rest", 0, 0], ["flex40", 40, 0], ["mixed", -30, 20]]) {
  const T = pose === "rest" ? I : J.viewPose(S, fl, sd);
  const runs = [];
  let last = null;
  for (let r = 0; r < 5; r++) { last = frame(T); runs.push([last.gridMs, last.moveMs]); }
  const med = idx => runs.map(x => x[idx]).sort((a, b) => a - b)[2];
  report.frames[pose] = {gridMs: med(0), moveMs: med(1)};
  writeStl(path.join(OUT, "deformed_" + TAG + "_" + pose + ".stl"), last.out);
  console.log(pose, "calc grid", med(0).toFixed(1), "ms, move points", med(1).toFixed(1), "ms");
}
/* the grid alone at the page's own column count, the part the page already pays each frame */
fs.writeFileSync(path.join(OUT, "deform_" + TAG + ".json"), JSON.stringify(report, null, 1));
