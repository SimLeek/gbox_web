/* node --test tests/ : the oval joint's CAD parts (joint/joint_cad.js, replicad on
 * OpenCascade): each a closed solid, close to the mesh build (joint_solids.js) the clearance
 * tests check, a STEP that reads back as the same solid; the sleeve's straps inside its wall;
 * the view's bent sleeve back where it was at rest. Timings are dev only: perf/time_cad.js */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const J = require("../joint/joint_calc.js");
const JD = require("../joint/joint_cad.js");
const CAD = require("../lib/cad.js");
const JS = require("../joint/joint_solids.js");
const KN = require("../lib/kernel.js");
const ST = require("../lib/stl.js");
const {loadCad} = require("./cad_shim.js");
const CASES = require("../perf/joint_cases.json");
let wasm = null;
const kernel = async () => {
  if (!wasm) { const M = (await import("manifold-3d")).default; wasm = await M(); wasm.setup(); }
  return wasm;
};
const strapCase = () => { const p = JSON.parse(JSON.stringify(CASES.sleeveNylon)); p.ties.forEach(t => { t.anchor = "strap"; }); return p; };
const closed = m => ST.check(KN.cornersOf(m));

test("strap legs end inside the sleeve's wall, at least 0.3 mm in from each skin", () => {
  for (const p of [strapCase()]) {
    const S = J.design(p), straps = S.ties.flatMap(t => [t.head, t.base]).map(an => an.strap);
    assert.ok(straps.length === 8 && straps.every(Boolean));
    for (const h of straps) for (const m of h.margins) assert.ok(m >= 0.3, "margin " + m);
  }
});

test("CAD parts, fast and slow: closed, within 0.5 % of the mesh build's volume; the slow sleeve one solid", async () => {
  const cad = await loadCad(), w = await kernel();
  for (const [name, p] of [["cords", CASES.cords], ["strap sleeve", strapCase()]]) {
    const S = J.design(p), mesh = JS.build(w, S);
    for (const mode of name === "cords" ? ["fast"] : ["fast", "slow"]) {
      /* (at the files' tolerance: the view's coarser mesh can leave hairline cracks where
       * two faces' edges are split differently, which only a file has to be free of) */
      const P = JD.build(cad, S, {mode, tolerance: CAD.FILE_TOLERANCE, angle: CAD.FILE_ANGLE});
      assert.equal(P.dropped.count, 0, name + " " + mode + ": nothing cut off");
      for (const k of ["head", "socket", "sleeve"]) {
        if (!mesh[k]) continue;
        const c = closed(P[k]);
        /* (fast: the straps are their own solids beside the sleeve) */
        const shells = k === "sleeve" && mode === "fast" ? P.sleeveShells : 1;
        assert.ok(c.closed && c.shells === shells && c.volume > 0, name + " " + mode + " " + k + ": " + JSON.stringify(c));
        /* (the mesh build's holes are grown by FACET_TOL and its curves are flats; the fast
         * sleeve counts the straps' legs twice where they overlap the wall) */
        if (!(k === "sleeve" && mode === "fast")) assert.ok(Math.abs(P.volumes[k] / mesh.volumes[k] - 1) < 0.005, name + " " + mode + " " + k + ": " + P.volumes[k] + " vs " + mesh.volumes[k]);
      }
    }
  }
});

test("each part's STEP reads back (occt-import-js) as the same solid", async () => {
  const cad = await loadCad(), occt = await require("occt-import-js")();
  const S = J.design(strapCase()), P = JD.build(cad, S, {mode: "slow", step: true});
  for (const k of ["head", "socket", "sleeve"]) {
    const r = occt.ReadStepFile(new TextEncoder().encode(P.step[k]), {linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.01, angularDeflection: 0.1});
    assert.ok(r.success && r.meshes.length === 1, k);
    /* (its own mesher can leave hairline cracks, so the volume only: perf/cad_check.js
     * measures how far its surface is from the mesh build's) */
    const m = r.meshes[0], c = closed({positions: Float32Array.from(m.attributes.position.array), triangles: Uint32Array.from(m.index.array)});
    assert.ok(Math.abs(c.volume / P.volumes[k] - 1) < 0.005, k + ": " + c.volume + " vs " + P.volumes[k]);
  }
});

test("the view's sleeve: bent to rest it is where it was; bent, it moves with the calc's grid", async () => {
  const cad = await loadCad(), S = J.design(strapCase()), P = JD.build(cad, S, {mode: "fast"});
  const bend = J.sleeveBender(S, P.sleeve.positions, JD.SLEEVE_COLUMNS);
  const rest = bend.move({R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]});
  let worst = 0;
  for (let i = 0; i < rest.length; i++) worst = Math.max(worst, Math.abs(rest[i] - P.sleeve.positions[i]));
  assert.ok(worst < 0.05, "at rest, moved " + worst + " mm");
  /* bent: each point as near the calc's own sleeve at that pose as it was at rest, to a mm
   * (the trial's check against a CAD rebuild at a pose: within 1 mm, most at the fold) */
  const I = {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]}, sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  /* the distance from p to the nearest of a mesh's triangles (Ericson's closest point) */
  const near = (mesh, p) => {
    const P = mesh.positions, at = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
    let best = Infinity;
    for (let i = 0; i < mesh.triangles.length; i += 3) {
      const a = at(mesh.triangles[i]), b = at(mesh.triangles[i + 1]), c = at(mesh.triangles[i + 2]);
      const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
      let q;
      if (d1 <= 0 && d2 <= 0) q = a;
      else {
        const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp), cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
        const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
        if (d3 >= 0 && d4 <= d3) q = b;
        else if (d6 >= 0 && d5 <= d6) q = c;
        else if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); q = a.map((x, m) => x + v * ab[m]); }
        else if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w2 = d2 / (d2 - d6); q = a.map((x, m) => x + w2 * ac[m]); }
        else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w2 = (d4 - d3) / ((d4 - d3) + (d5 - d6)); q = b.map((x, m) => x + w2 * (c[m] - x)); }
        else { const den = 1 / (va + vb + vc), v = vb * den, w2 = vc * den; q = a.map((x, m) => x + ab[m] * v + ac[m] * w2); }
      }
      best = Math.min(best, Math.hypot(...sub(p, q)));
    }
    return best;
  };
  const T = J.viewPose(S, 40, 0), bent = bend.move(T), atRest = J.sleeveMesh(S, I, JD.SLEEVE_COLUMNS), atT = J.sleeveMesh(S, T, JD.SLEEVE_COLUMNS);
  let worse = 0;
  for (let i = 0; i < bent.length; i += 3 * 37) {
    const d0 = near(atRest, [P.sleeve.positions[i], P.sleeve.positions[i + 1], P.sleeve.positions[i + 2]]);
    /* (a strap's points in a part's slot move with the part, not the sleeve) */
    if (d0 > 0.5) continue;
    worse = Math.max(worse, near(atT, [bent[i], bent[i + 1], bent[i + 2]]) - d0);
  }
  assert.ok(worse < 1, "bent sleeve off the calc's by " + worse + " mm more than at rest");
});

test("the CAD libraries the page imports are the versions the tests run", () => {
  const pkg = require("../package.json");
  assert.equal(pkg.devDependencies.replicad, CAD.REPLICAD_VERSION);
  assert.equal(pkg.devDependencies["replicad-opencascadejs"], CAD.OPENCASCADE_VERSION);
  assert.ok(CAD.REPLICAD_SOURCE.includes("replicad@" + CAD.REPLICAD_VERSION + "/") && CAD.OPENCASCADE_DIR.includes("replicad-opencascadejs@" + CAD.OPENCASCADE_VERSION + "/"));
});
