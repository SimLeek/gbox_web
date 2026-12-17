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
const withSleeve = (s, p) => SR.analyse(Object.assign({}, base, p || {}, {sleeve: Object.assign({mat: MAT, side: "both", t: 0.4, preload: 0, tol: 0.05, nozzle: 0.4}, s)}));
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

test("the sleeve lip replaces the planet's outer end face: the core is t shorter, so it bends more", () => {
  for (const t of [0.4, 0.8]) {
    const r = withSleeve({t, preload: 0.02}), c = r.sleeve.core[1];
    assert.ok(Math.abs(c.face - (base.b - t)) < 1e-12, "core face = face - t");
    assert.ok(Math.abs(c.factor / (Math.pow(c.sb / c.sc, 2) * base.b / (base.b - t)) - 1) < 1e-12, "bending x (sb / sc)^2 x b / (b - t)");
    assert.ok(Math.abs(c.stiff / (Math.pow(c.sb / c.sc, 3) * base.b / (base.b - t)) - 1) < 1e-12, "tooth compliance x (sb / sc)^3 x b / (b - t)");
  }
});

test("sleeve faults: under one nozzle line, preload past the strain limit, no core, a lip as wide as the face", () => {
  const thin = withSleeve({t: 0.2});
  assert.ok(thin.sleeve.problems.some(f => /thinner than one 0.4 mm nozzle line/.test(f)));
  const hard = withSleeve({t: 0.4, preload: 0.2});
  assert.ok(hard.sleeve.problems.some(f => /past its \d+% limit/.test(f)));
  const thick = withSleeve({t: 0.6});
  assert.ok(!thick.sleeve.problems.some(f => /carrier/.test(f)), "the lip is the planet's end face, not in the carrier gap");
  const narrow = withSleeve({t: 1, preload: 0.01}, {b: 1});
  assert.ok(narrow.sleeve.problems.some(f => /lip takes its whole 1 mm face/.test(f)));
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
  assert.doesNotMatch(els.sizeerr.textContent, /carrier plates/);
  /* side choice: auto by default, named in the row; P2 only reaches the analysis and the 3D model */
  assert.strictEqual(ctx.splitRing.strength().result.sleeve.side, "auto");
  assert.match(els.strength.innerHTML, /on P[12] \(auto; P[12](: \d| fails)/);
  els.slvside.value = "P2"; els.slvside.fire("change");
  const S2 = ctx.splitRing.strength();
  assert.strictEqual(S2.params.sleeve.side, "P2");
  assert.strictEqual(String(S2.result.sleeve.stages), "2");
  assert.strictEqual(String(ctx.splitRing.design().sleeve.stages), "2");
  assert.match(els.strength.innerHTML, /output play \d+(\.\d+)?% of rigid/);
  els.slvside.value = "both"; els.slvside.fire("change");
  assert.strictEqual(String(ctx.splitRing.strength().result.sleeve.stages), "1,2");
  assert.match(els.strength.innerHTML, /no backlash to/);
});

test("page: the sleeve side is saved and restored", () => {
  const first = load(PAGE);
  first.els.slv.checked = true; first.els.slv.fire("change");
  first.els.slvside.value = "P1"; first.els.slvside.fire("change");
  const again = load(PAGE, first.ctx.saved);
  assert.strictEqual(again.els.slvside.value, "P1");
  assert.strictEqual(String(again.ctx.splitRing.strength().result.sleeve.stages), "1");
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

test("sleeve materials: every one has a modulus, strength, heat limit, rebound and a source; rubbers get E from Shore A", () => {
  for (const n in SL.SLEEVE_MATERIALS) {
    const m = SL.resolveSleeve(n);
    assert.ok(m.E > 0 && m.uts > 0 && m.heat > 0 && m.rebound > 0 && m.rebound < 1 && m.src, n);
  }
  /* Gent's relation: about 1.1 MPa at 30A, 3.6 at 60A, 5.5 at 70A */
  assert.ok(Math.abs(SL.shoreAtoE(30) / 1.142e6 - 1) < 0.01);
  assert.ok(Math.abs(SL.shoreAtoE(70) / 5.52e6 - 1) < 0.01);
  const soft = SL.resolveSleeve("Silicone 30A (cast, Elastosil LR 3003/30)"), pebax = SL.resolveSleeve(SL.DEFAULT_SLEEVE);
  assert.ok(soft.E < pebax.E / 5, "silicone is far softer than the softest printed sleeve");
});

test("cast sleeves: lower flank pressure than Pebax at the same squeeze, no nozzle limit, hysteresis from their rebound", () => {
  const sil = withSleeve({mat: SL.resolveSleeve("Silicone 30A (cast, Elastosil LR 3003/30)"), t: 0.2, preload: 0.02});
  const peb = withSleeve({t: 0.2, preload: 0.02});
  assert.ok(sil.sleeve.meshes.r1.tightPeak < peb.sleeve.meshes.r1.tightPeak / 3);
  assert.ok(!sil.sleeve.problems.some(f => /nozzle line/.test(f)), "cast: no nozzle line");
  assert.ok(peb.sleeve.problems.some(f => /nozzle line/.test(f)));
  const nbr = withSleeve({mat: SL.resolveSleeve("Nitrile rubber 70A (cast, FST 70 NBR NB702201)"), t: 0.4, preload: 0.02});
  assert.ok(nbr.sleeve.hys0W > 0 && nbr.sleeve.meshes.r1.hys0 > 0, "rubber loses its 87% each squeeze too");
});

test("metal gears: bending limit is the smaller of 0.66 yield and fatigue, and a printed metal is flagged", () => {
  const al = MA.resolve("Aluminum 7075-T6 (milled)"), brass = MA.resolve("Brass C360 (milled)");
  assert.strictEqual(al.bendAllow, 160e6);
  assert.ok(Math.abs(brass.bendAllow - 0.66 * 140e6) < 1);
  assert.ok(al.cnc && !MA.resolve("PETG (Ultimaker)").cnc);
  const printed = SR.analyse(Object.assign({}, base, {gearMat: al, make: {method: "print"}}));
  assert.ok(printed.flags.some(f => /milled, not printed/.test(f)));
  const milled = SR.analyse(Object.assign({}, base, {gearMat: al, make: {method: "cnc"}}));
  assert.ok(!milled.flags.some(f => /milled, not printed/.test(f)));
  const petg = SR.analyse(base);
  const sf = (r, re) => Math.min(...r.checks.filter(c => re.test(c.name)).map(c => c.sf));
  assert.ok(sf(milled, /P1 bending$/) > 4 * sf(petg, /P1 bending$/), "7075 bends far less than PETG");
});

test("sleeve side: one side keeps its full core, tip-load bending and Hertz contact", () => {
  const both = withSleeve(), rigid = SR.analyse(base);
  for (const side of ["P1", "P2"]) {
    const st = side === "P1" ? 1 : 2, other = 3 - st, r = withSleeve({side});
    assert.deepStrictEqual(r.sleeve.stages, [st]);
    assert.strictEqual(r.sleeve.pick, side);
    assert.ok(r.sleeve.core[other].none && r.sleeve.core[other].factor === 1 && r.sleeve.core[other].stiff === 1);
    assert.strictEqual(r.sleeve.core[st].factor, both.sleeve.core[st].factor, "the sleeved side's core is as with both");
    const own = side === "P1" ? ["s1", "r1"] : ["r2"], rest = side === "P1" ? ["r2"] : ["s1", "r1"];
    assert.deepStrictEqual(Object.keys(r.sleeve.meshes).sort(), own.slice().sort());
    /* the rigid side's checks are the rigid design's */
    const re = side === "P1" ? /^P2 \/ ring 2 mesh: (P2 bending|surface)$/ : /^(Sun 1 \/ P1|P1 \/ ring 1) mesh: (P1 bending|surface)$/;
    for (const c of r.checks.filter(x => re.test(x.name))) {
      const c0 = rigid.checks.find(x => x.name === c.name);
      assert.ok(Math.abs(c.sf - c0.sf) < 1e-9 * c0.sf, c.name + " " + c.sf + " vs " + c0.sf);
    }
    assert.ok(r.flags.some(f => new RegExp("Sleeve on " + side + " only").test(f)));
    assert.ok(r.sleeve.play.left > 0 && r.sleeve.play.left < r.sleeve.play.rigid);
  }
  assert.strictEqual(both.sleeve.play.left, 0);
});

test("sleeve side auto: the slower pitch line, i.e. the smaller planet gear", () => {
  assert.strictEqual(withSleeve({side: "auto"}).sleeve.side, "auto");
  assert.strictEqual(withSleeve({side: undefined}).sleeve.side, "auto", "auto is the default");
  /* swap which planet gear is smaller: the pick follows */
  const a = withSleeve({side: "auto"}, {S1: 10, P1: 20, S2: 12, P2: 18}), b = withSleeve({side: "auto"}, {S1: 12, P1: 18, S2: 10, P2: 20});
  const slowA = a.sleeve.slow, slowB = b.sleeve.slow;
  assert.strictEqual(a.sleeve.pick, slowA); assert.strictEqual(b.sleeve.pick, slowB);
  for (const x of [a, b]) {
    const vs = x.checks.filter(c => c.v > 0), v1 = Math.max(...vs.filter(c => /P1 \/ ring 1/.test(c.name)).map(c => c.v)), v2 = Math.max(...vs.filter(c => /P2 \/ ring 2/.test(c.name)).map(c => c.v));
    assert.strictEqual(x.sleeve.slow, v1 < v2 ? "P1" : "P2", v1 + " vs " + v2);
  }
});

test("output play: ring 2's mesh counts once, ring 1's (p + q) / 2p, sun 1's |q - p| / 2p", () => {
  const r = withSleeve({side: "P2"}), w = r.sleeve.play.w;
  assert.strictEqual(w.r2, 1);
  assert.ok(Math.abs(r.sleeve.play.left - (w.s1 + w.r1)) < 1e-12);
  assert.ok(Math.abs(withSleeve({side: "P1"}).sleeve.play.left - 1) < 1e-12);
  /* the sleeve on the slow side takes out at least as much play as on the other */
  const auto = withSleeve({side: "auto"}), other = withSleeve({side: auto.sleeve.pick === "P1" ? "P2" : "P1"});
  assert.ok(auto.sleeve.play.left <= other.sleeve.play.left + 1e-12);
});

test("sleeve side auto when sizing: sizes P1 and P2 and keeps the better", () => {
  const p = Object.assign({}, base, {sleeve: {mat: MAT, side: "auto", t: 0.4, preload: 0, tol: 0.05, nozzle: 0.4}});
  const lock = {m1: false, b: true, t: false};
  const one = side => SR.size(Object.assign({}, p, {sleeve: Object.assign({}, p.sleeve, {side})}), lock, 1.5);
  const a = SR.size(p, lock, 1.5), s1 = one("P1"), s2 = one("P2");
  assert.strictEqual(a.result.sleeve.side, "auto", "the result still says auto");
  assert.ok(a.result.sleeve.pick === "P1" || a.result.sleeve.pick === "P2");
  assert.strictEqual(a.params.sleeve.side, a.result.sleeve.pick, "its params keep the side it chose");
  assert.strictEqual(a.result.sleeve.tried.length, 2);
  const kept = a.result.sleeve.pick === "P1" ? s1 : s2, other = a.result.sleeve.pick === "P1" ? s2 : s1;
  assert.strictEqual(a.result.outerDiameter, kept.result.outerDiameter);
  /* the other side is no better: it fails, or is over 1% larger, or no smaller and lossier */
  const pass = r => r.checks.every(c => c.sf >= 1.5 * (1 - 1e-9)) && !r.sleeve.problems.length;
  if (pass(other.result)) {
    assert.ok(pass(kept.result));
    assert.ok(other.result.outerDiameter >= kept.result.outerDiameter * 0.99 - 1e-9);
  }
  /* sizing a fixed side is untouched */
  assert.strictEqual(s1.result.sleeve.side, "P1"); assert.ok(!s1.result.sleeve.tried);
});
