/* node --test tests/ : the bevel designer (bevel/): cones, virtual gears, loads, the box of
 * four, phases, search, sizing, the housing, its solids, and the page mounted without a
 * browser */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const BV = require("../bevel/bevel_calc.js");
const BH = require("../bevel/bevel_housing.js");
const BS = require("../bevel/bevel_solids.js");
const GP = require("../lib/gear_pair.js");
const MA = require("../lib/materials.js");
const {load} = require("./page_shim.js");

const petg = MA.resolve("PETG (Ultimaker)"), yieldPa = petg.bendAllow / MA.BEND_OF_YIELD;
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b));
const base = {zIn: 16, zOut: 32, angle: 90, box: false, m: 2.5, b: 9, t: 3, x1: 0, Tout: 1, rpm: 1000, mu: 0.04, nearTip: true, gearMat: petg,
              make: {method: "print", tool: 0.4}, target: 1.5, ambient: 25, heatLimit: petg.heat, housingH: 10};
const withShafts = p => Object.assign({}, p, {shafts: BV.shaftsFor(p, yieldPa)});

test("cones: the two cone angles add to the shaft angle; at 90 deg tan(d_in) = z_in / z_out", () => {
  const [d1, d2] = BV.coneAngles(16, 32, 90);
  assert.ok(near(Math.tan(d1), 0.5) && near(d1 + d2, Math.PI / 2));
  for (const a of [30, 60, 120, 150]) {
    const [e1, e2] = BV.coneAngles(15, 40, a);
    assert.ok(near(e1 + e2, a * BV.DEG), a + " deg");
    assert.ok(near(15 / Math.sin(e1), 40 / Math.sin(e2)), "one cone distance for both");
  }
});

test("virtual gears: z / cos d teeth at the mid face module, rated by the shared pair", () => {
  const g = BV.geometry(base), a = g.gears.a, b = g.gears.b;
  assert.ok(near(a.zv, 16 / Math.cos(a.delta)) && near(b.zv, 32 / Math.cos(b.delta)));
  assert.ok(near(a.R, 2.5 * 16 / (2 * Math.sin(a.delta))) && near(a.mMid, 2.5 * (a.R - 4.5) / a.R));
  const r = BV.analyse(withShafts(base)), F = r.Ft * r.checks[0].Kv;
  const ref = GP.toothChecks({Ft: r.Ft, Kv: r.checks[0].Kv, b: 9e-3, m: a.mMid * 1e-3, z1: a.zv, z2: b.zv, mat1: petg, mat2: petg});
  assert.ok(near(r.checks[0].stress, ref.checks[0].stress) && near(r.checks[2].stress, ref.checks[2].stress), "bending and surface");
  assert.ok(F > 0 && near(r.Ft * b.rMid * 1e-3, 1 + r.bearings.b.torque, 1e-6), "output teeth carry the output torque plus the output's own friction");
});

test("pair: each gear's thrust is Ft tan(a) sin(d), and the input pays every loss", () => {
  const r = BV.analyse(withShafts(base)), t = Math.tan(20 * BV.DEG);
  for (const k of ["a", "b"]) assert.ok(near(r.bearings[k].r.axial, r.Ft * t * Math.sin(r.gears[k].delta), 1e-9), k);
  assert.ok(r.eff.forward < r.meshEff && r.eff.forward > 0.5);
  assert.ok(near(r.torqueIn, r.torqueOut / (r.ratio * r.eff.forward), 1e-9));
  const lossless = BV.analyse(withShafts(Object.assign({}, base, {mu: 0, rpm: 0})));
  assert.ok(near(lossless.torqueIn, 0.5, 1e-9), "ideal: out / 2");
  const back = BV.analyse(withShafts(Object.assign({}, base, {Tout: undefined, Tin: lossless.torqueIn})));
  assert.ok(near(back.torqueIn, 0.5, 1e-6) && back.torqueOut < 1, "input torque given: the output is solved");
});

test("box: four gears only at 90 deg; even sharing cancels the side loads and beats the pair", () => {
  assert.ok(BV.geometry(Object.assign({}, base, {box: true, angle: 60})).problems.some(t => /90 deg/.test(t)));
  const pair = BV.analyse(withShafts(base)), box = BV.analyse(withShafts(Object.assign({}, base, {box: true, loadShare: 1})));
  for (const k of ["a", "b", "c", "d"]) {
    assert.ok(box.bearings[k].r.r1 < 1e-6 * box.Ft && box.bearings[k].r.r2 < 1e-6 * box.Ft, k + ": no side load");
    assert.ok(box.bearings[k].r.axial > 0, k + ": the thrust stays");
  }
  assert.ok(box.eff.forward > pair.eff.forward, "box " + box.eff.forward + " vs pair " + pair.eff.forward);
  assert.ok(box.meshEff < pair.meshEff, "the teeth alone lose more: four meshes");
  const uneven = BV.analyse(withShafts(Object.assign({}, base, {box: true, loadShare: 1.4})));
  const bend = r => r.checks.find(c => c.name === "Input / output mesh: input bending").stress / r.Ft;
  assert.ok(near(bend(uneven) / bend(box), 1.4, 1e-6), "load sharing scales the busiest mesh");
  assert.ok(uneven.checks.some(c => c.name === "Idler c / idler d mesh: idler c bending" && c.reversed), "idlers bend both ways");
});

test("phases: every mesh lines up, and the gears' surfaces move together at each contact", () => {
  for (const p of [base, Object.assign({}, base, {box: true}), Object.assign({}, base, {angle: 60}), Object.assign({}, base, {angle: 135, zIn: 13, zOut: 21})]) {
    const g = BV.geometry(p), ph = BV.phases(g);
    assert.ok(ph.ok, "teeth line up at " + p.angle + (p.box ? " box" : ""));
    for (const [k, j] of g.meshes) {
      const gk = g.gears[k], gj = g.gears[j], u = gk.u, v = gj.u;
      /* the pitch point between them: along each pitch cone, in the plane of both axes */
      const c = u[0] * v[0] + u[2] * v[2], w = [v[0] - c * u[0], 0, v[2] - c * u[2]], n = Math.hypot(w[0], w[2]);
      const P = [0, 1, 2].map(i => gk.R * (Math.cos(gk.delta) * u[i] + Math.sin(gk.delta) * w[i] / n));
      const vel = (s, a) => [s * (a[1] * P[2] - a[2] * P[1]), s * (a[2] * P[0] - a[0] * P[2]), s * (a[0] * P[1] - a[1] * P[0])];
      const vk = vel(ph.spin[k], u), vj = vel(ph.spin[j], v);
      for (let i = 0; i < 3; i++) assert.ok(near(vk[i], vj[i], 1e-9), k + "-" + j + " at " + p.angle);
    }
    assert.ok(near(ph.spin.b, -p.zIn / p.zOut), "output turns z_in / z_out as fast");
  }
});

test("search: exact ratios first, max diameters and the box's angle respected", () => {
  const out = BV.search({target: 3, angle: 90, lo: 10, hi: 60, count: 10, make: {method: "print", tool: 0.4}});
  assert.ok(out.length && out[0].off === 0 && out[0].zOut === 3 * out[0].zIn);
  const small = BV.search({target: 3, angle: 90, lo: 10, hi: 60, count: 10, make: {method: "print", tool: 0.4}, maxIn: 15, maxOut: 30});
  assert.ok(small.every(b => b.dIn <= 15 && b.dOut <= 30) && small.tooBig > 0);
  assert.equal(BV.search({target: 2, angle: 60, box: true}).length, 0);
});

test("sizing: the sized checks reach the target, and only just", () => {
  const p = withShafts(base), s = BV.size(p, {}, 1.5);
  assert.ok(s.ok);
  const worst = BV.minSf(s.result, BV.sizeGate);
  assert.ok(worst >= 1.5 - 1e-6 && worst < 1.5 * 1.02, "worst " + worst);
  assert.ok(BV.minSf(BV.analyse(Object.assign({}, s.params, {m: s.params.m * 0.97})), BV.sizeGate) < 1.5, "3% smaller fails");
  assert.ok(s.params.b <= BV.FACE_MAX * s.result.gears.a.R + 1e-9, "face within cone distance / 3");
  const auto = BV.autoDesign(Object.assign({}, p, {autoShift: true}), {}, 1.5);
  assert.ok(auto.ok && auto.tried > 1);
});

test("housing: walls square to each axis, a boss per gear, screws hold the split", () => {
  for (const p of [base, Object.assign({}, base, {box: true}), Object.assign({}, base, {angle: 60})]) {
    const s = BV.size(withShafts(p), {}, 1.5), r = s.result, P = r.layout;
    assert.equal(P.walls.length, 4);
    assert.equal(Object.keys(P.bosses).length, p.box ? 4 : 2);
    for (const B of Object.values(P.bosses)) assert.ok(B.sOut > B.sIn && B.thrustRo > B.thrustRi && B.room >= 1, B.key);
    for (const w of P.walls) {
      const n3 = [w.n[0], 0, w.n[1]];
      for (const gr of Object.values(r.gears)) for (const q of BH.bodyPoints({u: gr.u, body: gr})) assert.ok(q[0] * n3[0] + q[2] * n3[2] < w.dIn, "every gear inside the walls");
    }
    const H = BH.design(P, r.Fsep, 1.5, yieldPa);
    assert.ok(H.screws.sf >= 1.5 && H.screws.s.d >= BH.AUTO_MIN_D && H.screws.at.length === 4);
    /* at this wall the screw may need more: the page thickens it until it doesn't */
    const thick = BV.analyse(Object.assign({}, s.params, {t: Math.max(s.params.t, H.screws.wallNeeded)})), H2 = BH.design(thick.layout, thick.Fsep, 1.5, yieldPa);
    assert.deepEqual(H2.problems, [], p.angle + (p.box ? " box" : ""));
  }
});

test("box screws: down through thicker walls, centred on the split, a driver hole above the head", () => {
  const s = BV.size(withShafts(base), {}, 1.5), P = BV.analyse(Object.assign({}, s.params, {t: 8})).layout;
  for (const insert of [false, true]) {
    const H = BH.design(P, 400, 1.5, yieldPa, {insert}), sc = H.screws, need = sc.hole.engage;
    assert.ok(sc.length / 2 >= need - 1e-9 && sc.half === sc.length / 2, "the lower half of the screw holds its whole thread");
    assert.ok(sc.driver >= sc.s.dk, "the head passes the driver hole");
    assert.ok(sc.wallNeeded >= sc.driver + 2 * Math.max(0.8, 2 * sc.s.d / 3) - 1e-9 && sc.wallNeeded >= sc.hole.d + 2 * sc.hole.wall - 1e-9);
    if (insert) assert.equal(sc.hole.kind, "insert");
    for (const [i, c] of sc.at.entries()) {
      const w = P.walls[i];
      const toFace = d => Math.abs(w.n[0] * c[0] + w.n[1] * c[1] - d);
      assert.ok(near(toFace(w.dIn), P.tw / 2, 1e-9) && near(toFace(w.dIn + P.tw), P.tw / 2, 1e-9), "screw in the middle of the wall");
    }
  }
  const wide = BH.design(P, 400, 1.5, yieldPa, {driver: 7});
  assert.equal(wide.screws.driver, 7);
  const thin = BH.design(BV.analyse(Object.assign({}, s.params, {t: 2})).layout, 400, 1.5, yieldPa, {driver: 7});
  assert.ok(thin.problems.some(t => /thinner than/.test(t)), "a wall too thin for the driver hole is named");
});

test("solids: the tooth ring goes once round, between root and tip", () => {
  const g = BV.geometry(base);
  for (const k of ["a", "b"]) {
    const gr = g.gears[k], T = BS.toothLoop(gr, {method: "print", tool: 0.4}, 0.25);
    assert.ok(T.every((q, i) => i === 0 || q.phi > T[i - 1].phi), k + ": angle rises");
    assert.ok(T[T.length - 1].phi - T[0].phi < 2 * Math.PI);
    assert.ok(T.every(q => q.r >= gr.rRoot - 1e-6 && q.r <= gr.rTip + 1e-6));
    const tb = BS.tube(BS.gearRings(gr, {method: "print", tool: 0.4}, 0.25, 2, 5, gr.hPlane + 10));
    assert.ok(tb.volume > 0);
  }
  assert.ok(near(BS.rayRadius([[1, -1], [1, 1], [-1, 1], [-1, -1]], Math.PI / 4), Math.SQRT2, 1e-12), "a square's corner");
});

const page = (saved, before) => load(path.join(__dirname, "..", "index.html"), saved, before, {libraries: true, markup: "bevelMarkup", page: "bevelPage"});

test("page: mounts from the landing page, sizes the default pair, and its STL parts are closed", () => {
  const {ctx, els} = page();
  const S = ctx.bevelPage.strength();
  assert.ok(S && S.result.eff.forward > 0.5);
  assert.ok(S.params.t >= S.housing.screws.wallNeeded - 1e-9, "the walls thickened for the screws");
  assert.equal(els.sizeerr.textContent, ""); assert.equal(els.holeerr.textContent, "");
  assert.match(els.strength.innerHTML, /Input hub in its boss/);
  const out = ctx.bevelPage.exportStl();
  assert.deepEqual(out.list.map(p => p.file), ["input_gear", "output_gear", "box_top", "box_bottom", "shaft_in", "shaft_out"]);
  assert.ok(out.list.every(p => p.check.closed && p.check.volume > 0), out.list.filter(p => !p.check.closed).map(p => p.file).join());
  assert.ok(out.files["assembly.html"] && out.files["design/design.json"]);
  const turn = ctx.bevelPage.pose(90), ph = S.result.phases;
  assert.ok(near(turn.b - ph.psi.b, -0.5 * Math.PI / 2, 1e-9), "output turns half as far, the other way");
});

test("page: Box sets 90 deg and exports four gears; one max diameter fills the other", () => {
  const {ctx, els} = page();
  els.sa.value = "70"; els.sa.fire("change");
  els.lay.value = "box"; els.lay.fire("change");
  assert.equal(els.sa.value, "90");
  assert.equal(els.ksbox.hidden, false);
  const out = ctx.bevelPage.exportStl();
  assert.ok(["idler_c", "idler_d"].every(f => out.list.some(p => p.file === f)) && out.list.every(p => p.check.closed));
  els.dmo.value = "80"; els.dmo.fire("change");
  assert.equal(els.dmi.value, "80 mm");
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.bevelPage.maxDiameters())), {maxIn: 80, maxOut: 80});
  els.dmo.value = ""; els.dmo.fire("change");
  assert.equal(els.dmi.value, "");
});

test("auto face: searched on a continuous range of the cone distance, no list; under 3 mm for a tiny torque, over 30 mm for a big one", () => {
  const auto = o => { const p = withShafts(Object.assign({}, base, {autoShift: true}, o)); return BV.autoDesign(p, {}, 1.5); };
  const tiny = auto({Tout: 0.005, rpm: 3000, make: {method: "print", tool: 0.2}}), big = auto({Tout: 40, rpm: 100});
  for (const A of [tiny, big]) {
    assert.ok(A.ok && A.faceFrac >= BV.FACE_MIN - 1e-12 && A.faceFrac <= BV.FACE_MAX + 1e-12, "fraction " + A.faceFrac);
    assert.ok(Math.abs(A.params.b - Math.floor(100 * A.faceFrac * BV.coneDistance(A.params, A.params.m) + 1e-9) / 100) < 1e-9);
  }
  assert.ok(tiny.params.b < 3, "tiny face " + tiny.params.b);
  assert.ok(big.params.b > 30, "big face " + big.params.b);
  assert.ok(!("FACES" in BV), "no list of fractions");
});

/* ---------- boss walls and shafts sized with the gears ---------- */
test("boss wall: sized from its hub's push, not the box wall; thicker where the push needs it", () => {
  const p = withShafts(Object.assign({}, base, {t: 7.67, Tout: 0.1}));
  const a = BV.analyse(p), wallMin = 2 * 2 * 0.4;   /* 2 smallest walls, 2 lines each at a 0.4 mm nozzle */
  for (const B of [a.layout.bosses.input, a.layout.bosses.output]) assert.ok(B.rbo - B.bore < 2 && B.rbo - B.bore >= wallMin - 1e-9, "boss wall " + (B.rbo - B.bore));
  assert.ok(a.checks.filter(c => c.kind === "boss").every(c => c.sf >= 1.5 - 1e-9));
  /* a big push on a short boss: the wall grows until its hoop pull holds */
  const big = BV.analyse(withShafts(Object.assign({}, base, {m: 1, b: 3, Tout: 6, target: 10})));
  const B = big.layout.bosses.output, hoop = big.checks.find(c => c.name === "Output boss wall: hub push");
  assert.ok(hoop && hoop.sf >= 10 - 1e-6, "hoop SF " + (hoop && hoop.sf));
  assert.ok(B.rbo - B.bore > 2 * 0.8 + 1e-9, "grown boss wall " + (B.rbo - B.bore));
});

test("grow shafts: a check a bigger shaft eases is met by the smallest shaft that passes it", () => {
  /* a tiny milled 10-20 pair at 1 N*m: the shafts hold the torque, but the hubs round
   * them are too small for the tooth push */
  const p = withShafts(Object.assign({}, base, {zIn: 10, zOut: 20, m: 0.15, b: 0.45, Tout: 1, make: {method: "cnc", tool: 0}}));
  const before = BV.analyse(p).checks.find(c => c.name === "Input hub in its boss: bearing pressure");
  assert.ok(before.grows === "a" && before.sf < 1.5, "bearing SF " + before.sf);
  const g = BV.growShafts(p, yieldPa);
  assert.ok(g.a > p.shafts.a.size, "grown " + g.a + " from " + p.shafts.a.size);
  const at = s => { const q = Object.assign({}, p, {shaftIn: {size: s}}); q.shafts = Object.assign({}, p.shafts, {a: BV.shaftsFor(q, yieldPa).a}); return BV.analyse(q).checks.find(c => c.name === before.name).sf; };
  assert.ok(at(g.a) >= 1.5 - 1e-9 && at(+(g.a - 0.01).toFixed(2)) < 1.5, "the smallest to 0.01 mm: " + at(g.a) + ", " + at(+(g.a - 0.01).toFixed(2)));
});

test("page: the 90 deg 16-32 PETG pair at 0.1 N*m (Dec 21): no boss error, gears sized by their teeth", () => {
  const state = {lay: "pair", sa: "90", zi: "16", zo: "32", tout: ".1", gmat: "PETG (Ultimaker)", make: "print", tool: "0.4", rpm: "1000", mu: "0.04", oil: true,
    amb: "25", hcool: "10", tsf: "1.5", dmo: "50", shpi: "d", shpo: "trilobe", xbest: true,
    locks: {tout: true, tin: false, dmo: true, shpi: true, shpo: false, shsi: false, shso: false, m: false, h: false, t: false, drv: false}};
  const {ctx, els} = page(JSON.stringify(state));
  const S = ctx.bevelPage.strength(), q = S.params, a = S.result;
  assert.equal(els.sizeerr.textContent, ""); assert.equal(els.holeerr.textContent, "");
  assert.ok(q.t > 5, "the box wall grew for the 5 mm driver hole: " + q.t);
  for (const B of [a.layout.bosses.input, a.layout.bosses.output]) assert.ok(B.rbo - B.bore < 2, "boss wall " + (B.rbo - B.bore) + " mm, not the box wall");
  assert.ok(q.m < 1.3, "module " + q.m + " (1.436 mm when the boss grew the gears)");
  assert.ok(a.checks.every(c => c.sf >= 1.5 - 1e-9), a.checks.filter(c => c.sf < 1.5).map(c => c.name).join());
  /* the shafts are solved, not from a list */
  assert.ok([q.shafts.a.size, q.shafts.b.size].every(s => Math.abs(100 * s - Math.round(100 * s)) < 1e-9));
});

/* ---------- pulley ---------- */
const pulleyOf = o => Object.assign({top: true, bottom: false, front: false, bearing: true, wire: 1, tie: true}, o || {});
const withPulley = (p, o) => withShafts(Object.assign({}, p, {pulley: pulleyOf(o)}));
/* inside a convex polygon [[x, z]] (either winding), with a margin */
function inside(poly, q, margin) {
  let pos = 0, neg = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const c = ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / len;
    if (c > margin) pos++; else if (c < -margin) neg++; else return false;
  }
  return pos === 0 || neg === 0;
}

test("pulley room: no gear inside it, the output shaft's line runs through it, guard walls stay off the gears", () => {
  for (const [lay, angle] of [[false, 90], [true, 90], [false, 110], [false, 60]]) {
    const r = BV.analyse(withPulley(Object.assign({}, base, {box: lay, angle}), {front: true})), R = r.layout.pulley, tag = (lay ? "box " : "pair ") + angle;
    assert.ok(R && R.ok, tag);
    for (const k of Object.keys(r.gears)) {
      const g = r.gears[k];
      for (const p of BH.bodyPoints({u: g.u, body: g})) {
        assert.ok(!inside(R.room, [p[0], p[2]], 1e-6), tag + ": gear " + k + " in the room");
        for (const gw of R.guards) assert.ok(!inside(gw.poly, [p[0], p[2]], 1e-6), tag + ": gear " + k + " in the " + gw.key + " guard");
      }
    }
    const ub = r.gears.b.u;
    for (let i = 0; i <= 10; i++) {
      const s = R.zoneFar + (R.sNear - R.zoneFar) * i / 10;
      assert.ok(inside(R.room, [s * ub[0], s * ub[2]], -1e-6), tag + ": shaft at " + s);
    }
    assert.ok(R.length > 5, tag + ": room " + R.length + " mm");
    assert.equal(R.openings.some(o => o.side === "front"), !lay, tag + ": front only on a pair");
  }
  const shut = BV.analyse(withPulley(base, {top: false, front: false}));
  assert.ok(shut.layout.pulley.problems.some(t => /open the top, bottom or front/.test(t)));
  const boxFront = BV.analyse(withPulley(Object.assign({}, base, {box: true}), {top: false, front: true}));
  assert.ok(boxFront.layout.pulley.problems.some(t => /open the top/.test(t)), "a box has no front to open");
});

test("pulley loads: wire pull = Tout / (r + wire / 2); a far bearing takes its beam share and keeps efficiency up", () => {
  for (const box of [false, true]) {
    const on = BV.analyse(withPulley(Object.assign({}, base, {box}))), off = BV.analyse(withPulley(Object.assign({}, base, {box}), {bearing: false}));
    const plain = BV.analyse(withShafts(Object.assign({}, base, {box}))), w = on.pulley.wire, sh = on.shafts.b;
    assert.ok(near(w.F, 1 / ((sh.rOut + 0.5) * 1e-3), 1e-12), "pull");
    assert.ok(near(w.Ffar, w.F * (w.s1 - w.sw) / (w.s1 - w.sF), 1e-12) && w.Ffar > 0 && w.Ffar < w.F, "beam share");
    assert.equal(on.pulley.far.kind, box ? "idler" : "boss");
    assert.ok(on.eff.forward < plain.eff.forward && on.eff.forward > off.eff.forward, (box ? "box" : "pair") + ": " + plain.eff.forward + " > " + on.eff.forward + " > " + off.eff.forward);
    assert.ok(on.checks.some(c => c.name === "Far end bearing: pressure") && !off.checks.some(c => /Far end/.test(c.name)));
    assert.ok(on.checks.some(c => /bending at the tie hole/.test(c.name)) && off.checks.some(c => /bending at the hub/.test(c.name)));
    assert.ok(on.checks.filter(c => c.kind === "pulley").every(c => c.sf > 0 && isFinite(c.sf)));
    if (box) assert.ok(on.pulley.far.bore > sh.rOut && off.pulley.far.bore > on.pulley.far.bore, "idler d's hollow: a running fit, looser without a bearing");
    else assert.ok(on.layout.bosses["far end"] && !off.layout.bosses["far end"], "pair: a boss in the far wall");
  }
});

test("page: pulley on: guard walls and windows in the halves, a longer output shaft, closed STL parts, a tie hole step", () => {
  const plain = page(), {ctx, els} = page();
  els.pul.checked = true; els.pul.fire("change");
  els.pof.checked = true; els.pof.fire("change");
  const S = ctx.bevelPage.strength();
  assert.ok(S.result.pulley && S.result.pulley.wire.F > 0);
  assert.equal(els.holeerr.textContent, "");
  assert.match(els.strength.innerHTML, /Wire pull/);
  /* wire speed: output turns x 2 pi x the wire's radius (1000 rpm in, 16-32 pair: 500 rpm out) */
  const speed = /Wire speed<\/span><\/span><span>([0-9.]+) mm\/s/.exec(els.strength.innerHTML);
  assert.ok(speed, "wire speed row");
  assert.ok(Math.abs(+speed[1] / (500 / 60 * 2 * Math.PI * S.result.pulley.wire.r) - 1) < 1e-3, speed[1]);
  const out = ctx.bevelPage.exportStl(), before = plain.ctx.bevelPage.exportStl();
  assert.ok(out.list.every(p => p.check.closed && p.check.volume > 0), out.list.filter(p => !p.check.closed).map(p => p.file).join());
  const vol = (o, f) => o.list.find(p => p.file === f).check.volume;
  assert.ok(vol(out, "shaft_out") > vol(before, "shaft_out"), "the shaft runs on across the box");
  assert.ok(vol(out, "box_top") < vol(before, "box_top"), "the top's window");
  const guide = o => new TextDecoder().decode(o.files["assembly.html"]);
  assert.doesNotMatch(guide(out), /Drill/, "tie hole ticked: cut in the shaft, nothing to drill");
  /* tie hole off: a plain shaft and a drill step; on, the hole takes about its own volume
   * out of the shaft (a cylinder of the hole's width across the shaft) */
  els.ptie.checked = false; els.ptie.fire("change");
  const plainShaft = ctx.bevelPage.exportStl(), sh = S.shafts.b, tie = S.result.pulley.tie;
  assert.match(guide(plainShaft), /Drill the output shaft across: a 1.4 mm hole/);
  assert.match(els.strength.innerHTML, /1.4 mm at .*drill/);
  const taken = vol(plainShaft, "shaft_out") - vol(out, "shaft_out"), across = Math.PI * tie * tie / 4 * 2 * sh.rOut;
  assert.ok(taken > 0.5 * Math.PI * tie * tie / 4 * 2 * sh.rRoot && taken < 1.3 * across, "hole volume " + taken + " vs " + across);
  assert.ok(out.list.find(p => p.file === "shaft_out").check.closed, "the cut shaft is closed");
  els.pot.checked = false; els.pot.fire("change"); els.pof.checked = false; els.pof.fire("change");
  assert.match(els.holeerr.textContent, /open the top, bottom or front/);
});

test("tie hole: the shaft's section less a hole straight across, the worse way round", () => {
  const d = 10e-3, Z0 = Math.PI * d * d * d / 32;
  assert.ok(near(BV.netModulus(d, 0), Z0, 1e-12));
  /* a small hole: the usual pi d^3 / 32 - h d^2 / 6, within 1% */
  assert.ok(near(BV.netModulus(d, 1e-3), Z0 - 1e-3 * d * d / 6, 0.01));
  /* never negative, 0 at a hole as wide as the shaft, and less with a bigger hole */
  assert.equal(BV.netModulus(d, d), 0);
  const big = BV.netModulus(1.87e-3, 1.4e-3);
  assert.ok(big > 0 && big < BV.netModulus(1.87e-3, 1e-3) && big < Math.PI * Math.pow(1.87e-3, 3) / 32);
});

test("page: the Dec 21 16-32 PETG pair with the pulley: the output shaft grows for the wire, not the gears", () => {
  const state = {lay: "pair", sa: "90", zi: "16", zo: "32", tout: ".1", gmat: "PETG (Ultimaker)", make: "print", tool: "0.4", rpm: "1000", mu: "0.04", oil: true,
    amb: "25", hcool: "10", tsf: "1.5", dmo: "50", shpi: "d", shpo: "trilobe", xbest: true, pul: true, pfar: true, pwd: "1", pot: true, pob: true, pof: false, ptie: true,
    locks: {tout: true, tin: false, dmo: true, shpi: true, shpo: false, shsi: false, shso: false, m: false, h: false, t: false, drv: false}};
  const {ctx, els} = page(JSON.stringify(state));
  const S = ctx.bevelPage.strength(), q = S.params, a = S.result;
  assert.equal(els.sizeerr.textContent, ""); assert.equal(els.holeerr.textContent, "");
  const bend = a.checks.find(c => /Output shaft bending at the tie hole/.test(c.name));
  assert.ok(bend && bend.sf >= 1.5 - 1e-9 && isFinite(bend.sf), "bending SF " + (bend && bend.sf));
  assert.ok(q.shafts.b.size > 2, "the output shaft grew past 2 mm: " + q.shafts.b.size);
  assert.ok(q.m < 1.3, "module " + q.m);
  assert.ok(a.checks.every(c => c.sf >= 1.5 - 1e-9), a.checks.filter(c => c.sf < 1.5).map(c => c.name).join());
  /* a locked 2 mm trilobe stays: its core is 1.2 mm across, so the 1.4 mm tie hole cuts
   * it in two: SF 0, said plainly (it read 1.15e-21 before) */
  const locked = page(JSON.stringify(Object.assign({}, state, {shso: "2", locks: Object.assign({}, state.locks, {shso: true})})));
  const L = locked.ctx.bevelPage.strength(), lb = L.result.checks.find(c => /bending at the tie hole/.test(c.name));
  assert.equal(L.shafts.b.size, 2);
  assert.equal(lb.sf, 0);
  assert.match(locked.els.sizeerr.textContent + locked.els.holeerr.textContent, /Tie hole 1\.4 mm is as wide as the shaft's 1\.2 mm core: it cuts the shaft in two/);
});

test("round holes: facets within 0.01 mm of the circle, corners outside it so no hole is undersize; the box's shaft holes lie on it", () => {
  for (const r of [0.7, 5, 30]) {
    const n = BS.facetsFor(r), R = BS.holeArc(0, 0, r, 0, 2 * Math.PI)[0][0];
    assert.ok(n % 2 === 0 && R * (1 - Math.cos(Math.PI / n)) <= BS.FACET_TOL * 1.01 + 1e-12, r + " mm: " + n + " facets");
    assert.ok(near(R * Math.cos(Math.PI / n), r, 1e-12), "the flats touch the true radius");
  }
  assert.ok(BS.facetsFor(30) > BS.facetsFor(5), "a big hole gets more facets");
  const {ctx} = page(), S = ctx.bevelPage.strength(), B = S.housing.layout.bosses.input;
  const top = ctx.bevelPage.stlParts().find(p => p.file === "box_top");
  assert.ok(top.check.closed && top.check.volume > 0);
  /* every vertex of the half on the bore's cylinder (within the wall) sits on its circle:
   * no stair steps (the old slabs left corners inside it) */
  const b = Buffer.from(top.stl), n = b.readUInt32LE(80), u = B.u, w = B.wall, tw = S.housing.layout.tw;
  const Rc = B.bore / Math.cos(Math.PI / BS.facetsFor(B.bore));
  let near0 = 0, inside = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    const o = 84 + 50 * i + 12 + 12 * j, q = [b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)];
    const s = q[0] * u[0] + q[2] * u[2];
    if (s < w.dIn - 0.01 || s > w.dIn + tw + 0.01) continue;
    const r = Math.hypot(q[0] - s * u[0], q[1], q[2] - s * u[2]);
    if (Math.abs(r - Rc) < 1e-3) near0++; else if (r < B.bore + 0.4) inside++;   /* a step's corner */
  }
  assert.ok(near0 > 0 && inside === 0, near0 + " on the circle, " + inside + " step corners just off it");
});

test("round tie hole: corners on its circle, the shaft's surface kept, closed pieces", () => {
  const {ctx} = page(), B3 = ctx.gbox.bevelSolids, ST = require("../lib/stl.js");
  const R = 3, outline = Array.from({length: 360}, (_, i) => [R * Math.cos(2 * Math.PI * i / 360), R * Math.sin(2 * Math.PI * i / 360)]);
  const r = 0.7, at = 0, Rc = r / Math.cos(Math.PI / B3.facetsFor(r));
  const tris = m => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position, out = []; for (let k = 0; k < p.count; k++) out.push(p.getX(k), p.getY(k), p.getZ(k)); return out; };
  const all = [], plain = [];
  for (const m of B3.shaftMesh(outline, -10, 10, null, {at, d: 2 * r}).children) {
    const t = tris(m), c = ST.check(t, 1e-4);
    assert.ok(c.closed && c.volume > 0, "piece open " + c.open + ", volume " + c.volume);
    all.push(...t);
  }
  plain.push(...tris(B3.shaftMesh(outline, -10, 10, null, null)));
  /* the hole: about a cylinder of its width across the shaft */
  const taken = ST.check(plain, 1e-4).volume - ST.check(all, 1e-4).volume, across = Math.PI * r * r * 2 * R;
  assert.ok(taken > 0.9 * across && taken < 1.05 * across, "taken " + taken + " vs " + across);
  /* no stair steps: every corner near the hole is on its circle, or well clear of it */
  let on = 0, step = 0;
  for (let k = 0; k < all.length; k += 3) {
    const d = Math.hypot(all[k], all[k + 2] - at);
    if (Math.abs(d - Rc) < 1e-6) on++; else if (d > r - 1e-6 && d < Rc + 0.15) step++;
  }
  assert.ok(on > 0 && step === 0, on + " on the circle, " + step + " step corners");
});

/* ---------- output sleeve ---------- */
const SL = require("../lib/sleeve.js");
const sleeveOf = o => Object.assign({mat: SL.resolveSleeve("Pebax 2533 (77A)"), t: 0.4, preload: 0, tol: 0.05, lip: 2}, o || {});

test("sleeve: the core bends harder, the input's flank meets the shell, auto preload lifts off at the working load, and it costs a little efficiency", () => {
  for (const box of [false, true]) {
    const plain = BV.analyse(withShafts(Object.assign({}, base, {box}))), r = BV.analyse(withShafts(Object.assign({}, base, {box, sleeve: sleeveOf()}))), s = r.sleeve;
    const bend = c => c.find(x => x.name === "Input / output mesh: output bending");
    assert.ok(s.core.factor > 1 && near(bend(r.checks).stress, bend(plain.checks).stress * s.core.factor, 1e-9), "core factor");
    assert.ok(near(s.core.factor, Math.pow(s.core.sb / s.core.sc, 2) * base.b / (base.b - 0.4), 1e-12), "lip: core t shorter");
    assert.ok(!r.checks.some(c => c.name === "Input / output mesh: surface") && r.checks.some(c => c.name === "Input flank on the output sleeve"));
    assert.ok(near(s.lift, s.Wd, 1e-6), "auto preload: the back flank lifts off just at the working load");
    assert.ok(s.preload > 0 && s.preload < 0.4 && s.strain > 0 && s.strain < s.mat.strainLim);
    assert.ok(s.hysW > 0 && s.dragW > 0 && r.eff.forward < plain.eff.forward && r.eff.forward > plain.eff.forward - 0.05, (box ? "box " : "pair ") + r.eff.forward);
    const B = r.layout.bosses.output, g = r.gears.b;
    assert.ok(near(B.thrustRo, Math.min(B.rbo, g.rc - 2), 1e-12), "thrust only inside the lip");
  }
  const noLip = BV.analyse(withShafts(Object.assign({}, base, {sleeve: sleeveOf({lip: 0})})));
  assert.ok(noLip.sleeve.lip === 0 && near(noLip.sleeve.core.factor, Math.pow(noLip.sleeve.core.sb / noLip.sleeve.core.sc, 2), 1e-12));
  assert.equal(BV.analyse(withShafts(Object.assign({}, base, {sleeve: sleeveOf({lip: 0.3})}))).sleeve.lip, 0.8, "a lip is 2 shells at least");
  const fat = BV.analyse(withShafts(Object.assign({}, base, {sleeve: sleeveOf({t: 3})})));
  assert.ok(fat.sleeve.problems.some(t => /No core left/.test(t)) && bend(fat.checks).sf === 0);
  function bend(c) { return c.find(x => x.name === "Input / output mesh: output bending"); }
});

test("page: sleeve on: a sleeve STL beside the output core, both closed; the lip adds to it; auto preload shown", () => {
  const {ctx, els} = page();
  els.slv.checked = true; els.slv.fire("change");
  const S = ctx.bevelPage.strength();
  assert.ok(S.result.sleeve && Number.parseFloat(els.slvp.value) > 0, els.slvp.value);
  assert.match(els.strength.innerHTML, /Output sleeve/);
  const out = ctx.bevelPage.exportStl(), part = (o, f) => o.list.find(p => p.file === f);
  assert.ok(part(out, "output_sleeve") && out.list.every(p => p.check.closed && p.check.volume > 0), out.list.filter(p => !p.check.closed).map(p => p.file).join());
  assert.match(new TextDecoder().decode(out.files["assembly.html"]), /Stretch the sleeve over the output gear's teeth, its lip/);
  els.slvlip.value = "0"; els.slvlip.fire("change");
  const flat = ctx.bevelPage.exportStl();
  assert.ok(part(flat, "output_sleeve").check.closed && part(flat, "output_sleeve").check.volume < part(out, "output_sleeve").check.volume, "no lip, less sleeve");
});

test("box load sharing: worked out from each path's give and the loop error", () => {
  const box = o => BV.analyse(withShafts(Object.assign({}, base, {box: true}, o)));
  /* no error, rigid meshes: the direct path (1 mesh) takes 3/4, the long way (3) 1/4 */
  const exact = box({loopError: 0});
  assert.ok(near(exact.share.direct, 0.75, 1e-6) && near(exact.Ks, 1.5, 1e-6), "Ks " + exact.Ks);
  /* the direct path closes first by the loop error, and takes more, up to all of it */
  const small = box({loopError: 0.005}), printed = box({});
  assert.ok(small.Ks > exact.Ks && small.Ks < 2, "Ks " + small.Ks);
  assert.equal(printed.share.loopError, BV.LOOP_ERROR_MM.print);
  assert.ok(printed.Ks >= small.Ks && printed.Ks <= 2);
  assert.equal(box({make: {method: "cnc", tool: 0}}).share.loopError, BV.LOOP_ERROR_MM.cnc);
  /* by hand: F1 C1 = F2 C2 + e, F1 + F2 = W, C2 = 3 C1 for rigid meshes */
  const s = BV.boxShare({Ft: 100, E: 2e9, b: 10, loopError: 0.001, sleeve: null}), W = 100 / Math.cos(20 * Math.PI / 180), C = s.rigid;
  const F1 = (W * 3 * C + 1e-6) / (4 * C);
  assert.ok(near(s.Ks, Math.max(F1, W - F1) / (W / 2), 1e-6), s.Ks + " vs " + Math.max(F1, W - F1) / (W / 2));
  /* given: kept, between 1 and 2 */
  assert.ok(box({loadShare: 1.2}).Ks === 1.2 && box({loadShare: 5}).Ks === 2 && box({loadShare: 1.2}).share.given);
  /* the pair has one path */
  assert.equal(BV.analyse(withShafts(base)).Ks, 1);
});

test("box load sharing: the output sleeve's give eases the direct path; the page shows the share and locks it", () => {
  const SLm = require("../lib/sleeve.js");
  const sl = {mat: SLm.resolveSleeve("Pebax 2533 (77A)"), t: 0.4, preload: 0, tol: 0.05, lip: 0};
  const p = o => withShafts(Object.assign({}, base, {box: true, loopError: 0}, o));
  const rigid = BV.analyse(p({})), sleeved = BV.analyse(p({sleeve: sl}));
  assert.ok(sleeved.Ks < rigid.Ks && sleeved.share.sleeveGive > 0, rigid.Ks + " > " + sleeved.Ks);
  const {ctx, els} = page();
  els.lay.value = "box"; els.lay.fire("change");
  const S = ctx.bevelPage.strength();
  assert.ok(near(parseFloat(els.ks.value), S.result.Ks, 1e-3), els.ks.value + " vs " + S.result.Ks);
  assert.match(els.kse.value, /^0\.05/);
  assert.equal(els.sizeerr.textContent, "");
  /* a typed loop error is kept, and the share follows it */
  const box0 = page(JSON.stringify({lay: "box", kse: "0", locks: {kse: true}}));
  assert.ok(near(box0.ctx.bevelPage.strength().result.Ks, 1.5, 1e-6));
});
