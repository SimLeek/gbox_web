/* Planet sleeves: the thin-layer contact law against its sources' limits, the preload
 * lift-off, and what a sleeve does to a split ring design. */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SL = require("../lib/sleeve.js");
const SR = require("../split_ring/split_ring_calc.js");
const MA = require("../lib/materials.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

const MPa = 1e6, mm = 1e-3, R = 5 * mm;
const MAT = SL.resolveSleeve(SL.DEFAULT_SLEEVE);
const base = {S1: 12, P1: 18, S2: 10, P2: 20, N: 3, sun2: false, drive: {inp: "s1", fix: "r1", out: "r2"}, Tin: 0.3, m1: 2, b: 8, t: 2,
  gearMat: MA.resolve("PETG (Ultimaker)"), rpm: 1000, mu: 0.1, carrier: "pin", target: 1.5, housingH: 0};
const withSleeve = (s, p) => SR.analyse(Object.assign({}, base, p || {}, {sleeve: Object.assign({mat: MAT, t: 0.4, preload: 0, tol: 0.05, nozzle: 0.4}, s)}));
const sfOf = (r, re) => Math.min(...r.checks.filter(c => re.test(c.name)).map(c => c.sf));

test("sleeve contact: Hertz for a thick layer, Johnson's thin-layer law for a thin one", () => {
  const E = 50 * MPa, Es = E / (1 - 0.25), d = 0.01 * mm, a = Math.sqrt(6 * R * d);
  const hertz = Math.PI * a * a * Es / (4 * R);
  assert.ok(Math.abs(SL.incompressible(d, 6 * a, E, R) / hertz - 1) < 1e-9, "h/a above 5: Hertz");
  const h = 0.02 * a, johnson = Es * Math.pow(a, 5) / (30 * R * h * h * h);
  assert.ok(Math.abs(SL.incompressible(d, h, E, R) / johnson - 1) < 1e-9, "h/a = 0.02: Johnson's limit");
  for (const r of [0.3, 1, 3]) {
    const fit = hertz * (1 + 0.9 * Math.pow(r, -1.77));
    assert.ok(SL.incompressible(d, r * a, E, R) >= fit * (1 - 1e-9), "never below the eq 38 fit at h/a " + r);
  }
});

test("sleeve contact: stiffer the thinner the layer, and the bulk modulus only softens it", () => {
  const d = 0.02 * mm;
  assert.ok(SL.lineLoad(d, 0.2 * mm, MAT, R) > SL.lineLoad(d, 0.4 * mm, MAT, R));
  assert.ok(SL.lineLoad(d, 0.4 * mm, MAT, R) > SL.lineLoad(d, 0.8 * mm, MAT, R));
  assert.ok(SL.lineLoad(d, 0.2 * mm, MAT, R) <= SL.incompressible(d, 0.2 * mm, MAT.E, R));
});

test("preload: a flank lifts off at F(2 d0), 2x the preload force for a straight spring, more for a stiffening one", () => {
  const q = SL.mesh({h: 0.4 * mm, mat: MAT, R, L: 8 * mm, d0: 0.01 * mm});
  assert.ok(Math.abs(q.lift / q.F(0.02 * mm) - 1) < 1e-12);
  assert.ok(q.lift > 2 * q.Fp, "the contact stiffens, so lift-off is past 2 F_p");
  const at = q.at(q.lift * 0.5);
  assert.ok(at.back > 0 && at.drive > 0.01 * mm, "under lift-off both flanks touch");
  assert.ok(Math.abs(q.F(at.drive) - q.F(at.back) - q.lift * 0.5) / q.lift < 1e-6, "flank forces differ by the load");
});

test("auto preload, per mesh, keeps both flanks touching at the working load", () => {
  const r = withSleeve({});
  assert.ok(r.sleeve.auto && r.sleeve.preload > 0);
  for (const m in r.sleeve.meshes) { const q = r.sleeve.meshes[m]; assert.ok(q.lift >= q.Wd * (1 - 1e-6), m); }
  assert.ok(r.shock.Tzero >= Math.abs(r.T.r2) * (1 - 1e-6), "no backlash at the working torque");
  const M = r.sleeve.meshes;
  assert.ok(M.s1.W < M.r1.W && M.s1.d0 < M.r1.d0, "each mesh gets its own squeeze: the light sun mesh needs less");
});

test("sleeve vs rigid: mate pressure down, planet bending up by the core factor, efficiency down", () => {
  const rigid = SR.analyse(base), s = withSleeve({});
  assert.strictEqual(rigid.sleeve, null);
  assert.ok(sfOf(s, /surface on the sleeve$/) > sfOf(rigid, /surface$/), "contact SF up");
  assert.ok(sfOf(s, /P1 bending$/) < sfOf(rigid, /P1 bending$/), "planet bending SF down");
  const c = s.checks.find(x => /P1 \/ ring 1 mesh: P1 bending$/.test(x.name));
  assert.ok(c.core > 1 && Math.abs(c.core - s.sleeve.core[1].factor) < 1e-12);
  assert.ok(s.eff.forward < rigid.eff.forward, "hysteresis and preload rubbing cost efficiency");
  assert.ok(s.sleeve.hysW > 0 && s.sleeve.dragW > 0);
  assert.ok(s.checks.some(x => x.kind === "heat" && /Planet sleeve heat/.test(x.name)));
});

test("shock: a sleeve lowers the bending limit and raises the surface limit, both reported", () => {
  const rigid = SR.analyse(base), s = withSleeve({});
  for (const r of [rigid, s]) assert.ok(r.shock.bend && r.shock.surface && r.shock.T === Math.min(r.shock.bend.T, r.shock.surface.T));
  assert.ok(s.shock.bend.T < rigid.shock.bend.T, "thinner core: bending limit down");
  assert.ok(s.shock.surface.T > rigid.shock.surface.T, "sleeve spreads the load: surface limit up");
  assert.ok(s.shock.surface.J > rigid.shock.surface.J, "and it holds more energy before the flanks go");
  assert.strictEqual(rigid.shock.bend.sleeveShare, 0);
  assert.ok(s.shock.bend.sleeveShare > 0 && s.shock.bend.sleeveShare < 0.5, "a stiff thin sleeve holds the smaller share of a hit");
  assert.ok(s.shock.stiffRatio > 1, "the sleeve is stiffer than the tooth pair it sits in series with");
  /* bending at the limit matches the check: load factor = SF x speed factor */
  const c = s.checks.filter(x => x.kind === "bend" && /^(Sun 1 \/ P1|P1 \/ ring 1|P2 \/ ring 2) mesh/.test(x.name)).reduce((a, x) => Math.min(a, x.sf * x.Kv), Infinity);
  assert.ok(Math.abs(s.shock.bend.T / Math.abs(s.T.r2) - c) < 1e-9);
});

test("thickness sweep: thicker sleeve, softer contact on the mate, weaker planet core", () => {
  const rs = [0.2, 0.4, 0.6].map(t => withSleeve({t, preload: 0.02}));
  for (let i = 1; i < rs.length; i++) {
    assert.ok(sfOf(rs[i], /surface on the sleeve$/) > sfOf(rs[i - 1], /surface on the sleeve$/), "contact SF rises");
    assert.ok(sfOf(rs[i], /P1 bending$/) < sfOf(rs[i - 1], /P1 bending$/), "bending SF falls");
  }
});

test("sleeve faults: under one nozzle line, preload past the strain limit, lips in the carrier gap, no core", () => {
  const thin = withSleeve({t: 0.2});
  assert.ok(thin.sleeve.problems.some(f => /thinner than one 0.4 mm nozzle line/.test(f)));
  const hard = withSleeve({t: 0.4, preload: 0.2});
  assert.ok(hard.sleeve.problems.some(f => /past its \d+% limit/.test(f)));
  const thick = withSleeve({t: 0.6});
  assert.ok(thick.sleeve.problems.some(f => /gap to the carrier plates/.test(f)));
  const gone = withSleeve({t: 2, preload: 0.01}, {m1: 0.5});
  assert.ok(gone.sleeve.problems.some(f => /no core left/.test(f)));
  assert.ok(withSleeve({}).flags.some(f => /under the 0.05 mm print error/.test(f)), "auto preload sits under the print error");
});

test("page: sleeves on show a sleeve row, a shock row and the squeeze checks", () => {
  const {ctx, els} = load(PAGE);
  const rigid = ctx.splitRing.strength();
  assert.ok(rigid && !rigid.result.sleeve);
  assert.match(els.strength.innerHTML, /Shock: bending/);
  assert.match(els.strength.innerHTML, /Shock: surface/);
  assert.doesNotMatch(els.strength.innerHTML, /Planet sleeves/);
  els.slv.checked = true; els.slv.fire("change");
  const S = ctx.splitRing.strength();
  assert.ok(S.result.sleeve, "sleeve in the analysis");
  assert.strictEqual(S.params.sleeve.mat.name, SL.DEFAULT_SLEEVE);
  assert.ok(!els.slvrow.hidden);
  assert.match(els.strength.innerHTML, /Planet sleeves/);
  assert.match(els.strength.innerHTML, /sleeve squeeze/);
  els.slvt.value = "0.6"; els.slvt.fire("change");
  assert.match(els.sizeerr.textContent, /carrier plates/);
});

test("3D sleeve: the core outline under the shell never crosses itself, even past rounded tips", () => {
  const fs = require("fs"), MS = require("../lib/made_shape.js");
  const body = fs.readFileSync(PAGE, "utf8").match(/function inset\(pts, d\) \{[\s\S]*?\n\}\n/)[0];
  const V = function (x, y) { this.x = x; this.y = y; };
  const inset = new Function("THREE", body + "return inset;")({Vector2: V});
  const area = P => P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + (p.x * q.y - q.x * p.y) / 2; }, 0);
  const perim = P => P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const crosses = (a, b, c, e) => side(a, b, c) * side(a, b, e) < 0 && side(c, e, a) * side(c, e, b) < 0;
  for (const [z, m, x, d, method] of [[39, 0.9, 0.7, 0.4, "print"], [13, 3.5, 0, 0.4, "print"], [24, 2, 0.7, 0.6, "cnc"]]) {
    const g = MS.gear(z, m, false, x, 1, method, 0.4, 0.1 * m), P = MS.outline(g, g.trim ? 12 : 7).map(([a, b]) => new V(a, b));
    const C = inset(P, d);
    let n = 0;
    for (let i = 0; i < C.length; i++) for (let j = i + 2; j < C.length; j++) {
      if (i === 0 && j === C.length - 1) continue;
      if (crosses(C[i], C[(i + 1) % C.length], C[j], C[(j + 1) % C.length])) n++;
    }
    assert.strictEqual(n, 0, z + " teeth, " + method);
    assert.ok(Math.abs(Math.abs(area(C)) / (Math.abs(area(P)) - perim(P) * d) - 1) < 0.01, "core area = outline less the shell");
  }
});
