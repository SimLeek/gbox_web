/* node --test tests/ : the planetary gearbox (planetary/): ratio, search, checks, sizing,
 * housing, and its page mounted without a browser */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const PL = require("../planetary/planetary_calc.js");
const PH = require("../planetary/planetary_housing.js");
const MA = require("../lib/materials.js");
const GS = require("../lib/gear_strength.js");
const {load} = require("./page_shim.js");
const {loadCad} = require("./cad_shim.js");

const petg = MA.resolve("PETG (Ultimaker)");
const base = Object.assign({S: 12, P: 12, N: 3, m: 1.5, b: 8, t: 3, drive: PL.HOUSED_DRIVE, Tout: 2, rpm: 200, mu: 0.04, gearMat: petg, target: 1.5,
                            ambient: 25, heatLimit: petg.heat, housingH: 10, shift: {s: 0.4, p: 0.5}});

test("sun in, ring held, carrier out is 1 + R/S; every drive follows the speed equations", () => {
  for (const [S, P] of [[12, 12], [12, 18], [9, 30]]) {
    const R = PL.ringOf(S, P), k = PL.kOf(S, P);
    assert.ok(Math.abs(PL.inOverOut(k, PL.HOUSED_DRIVE) - (1 + R / S)) < 1e-12);
    assert.ok(Math.abs(PL.inOverOut(k, {inp: "s", fix: "c", out: "r"}) + R / S) < 1e-12, "star: -R/S");
    assert.ok(Math.abs(PL.inOverOut(k, {inp: "r", fix: "s", out: "c"}) - (1 + S / R)) < 1e-12, "ring in, sun held: 1 + S/R");
  }
  assert.equal(PL.DRIVES.length, 6);
});

test("search lists only planets that assemble and clear, closest first", () => {
  const out = PL.search({target: 5, N: 3, lo: 8, hi: 40, count: 20});
  assert.ok(out.length > 5);
  for (const r of out) {
    assert.ok(PL.assembles(r.S, r.P, 3) && PL.tipsClear(r.S, r.P, 3), r.S + "-" + r.P);
    assert.equal(r.R, r.S + 2 * r.P);
  }
  assert.equal(out[0].off, 0, "an exact 5:1 exists (12-18-48)");
  const fixed = PL.search({target: 5, N: 3, lo: 8, hi: 40, sun: 12, count: 5});
  assert.ok(fixed.every(r => r.S === 12));
});

test("checks use the shared formulas: the ring mesh's Hertz term is (1 - P/R), not (1 + R/S)", () => {
  const r = PL.analyse(base), c = r.checks.find(x => x.name === "Planet / ring mesh: surface");
  const R = PL.ringOf(base.S, base.P), Ft = r.Ft.r * r.Kv.r;
  const expect = GS.contactStress(Ft, base.b * 1e-3, base.m * 1e-3, base.P, R, true, petg, petg);
  assert.ok(Math.abs(c.stress - expect) / expect < 1e-12);
  const u = R / base.P, hertzU = (u - 1) / u;
  assert.ok(Math.abs(hertzU - (1 - base.P / R)) < 1e-12);
});

test("losses: efficiency under 1, the output torque is what was asked, the input pays the losses", () => {
  const r = PL.analyse(base);
  assert.ok(r.eff.forward > 0.9 && r.eff.forward < 1, "eff " + r.eff.forward);
  assert.ok(Math.abs(r.torqueOut - 2) < 1e-9);
  assert.ok(r.torqueIn > 2 / 4 && r.torqueIn < 2 / 4 / 0.9);
  const lossless = PL.analyse(Object.assign({}, base, {mu: 0}));
  assert.ok(Math.abs(lossless.torqueIn - 0.5) < 1e-6, "ideal: out / 4, plus only air drag");
});

test("sizing reaches the target on every check it can size, and only just", () => {
  const s = PL.size(base, {}, 1.5);
  assert.ok(s.ok, "sized design passes");
  const worst = PL.minSf(s.result);
  assert.ok(worst >= 1.5 - 1e-6 && worst < 1.5 * 1.01, "worst " + worst);
  const smaller = PL.analyse(Object.assign({}, s.params, {m: s.params.m * 0.97}));
  assert.ok(PL.minSf(smaller) < 1.5, "3% smaller fails");
});

test("pins: auto picks a pin that keeps the pin and its bore at the target", () => {
  const r = PL.analyse(base), pin = r.checks.find(c => c.kind === "pin"), bore = r.checks.find(c => c.name === "Planet on pin: bearing pressure");
  assert.ok(r.carrier.auto && r.carrier.d > 0);
  assert.ok(pin.sf >= 1.5 && bore.sf >= 1.5);
});

test("housing: screws sized for the output stuck, holes fit, no problems for a sized design", () => {
  const s = PL.size(base, {}, 1.5), q = s.params, a = s.result, sh = a.shift;
  const plate = PL.carrierPlate(q.S, q.P, q.m, sh, a.carrier.d);
  const T = PH.stallTorques(q.S, q.P, a.torqueIn);
  assert.ok(Math.abs(T.carrier - a.torqueIn * 4) < 1e-9 && Math.abs(T.ring - a.torqueIn * 3) < 1e-9);
  const H = PH.design({S: q.S, P: q.P, N: q.N, m: q.m, x: sh.x, b: q.b, t: q.t, pin: a.carrier.d, plate, shaftR: 1}, T, 1.5);
  assert.deepEqual(H.problems, []);
  assert.ok(H.screws.ear.sf >= 1.5 && H.screws.out.sf >= 1.5);
  const P = H.layout;
  assert.ok(P.lipBore < plate.rOut && P.pocket < P.Ro && P.outR > 0 && P.earScrewR > P.Ro);
});

test("the stage interface for chaining: ratio, speeds, torques, size", () => {
  const r = PL.analyse(base), st = r.stage;
  assert.equal(st.type, "planetary");
  assert.ok(Math.abs(st.ratio - 4) < 1e-12 && Math.abs(st.outputRpm - 50) < 1e-9);
  assert.ok(st.outerDiameter > 0 && st.length > base.b && st.torqueOut === r.torqueOut);
});

test("the page mounts from the landing page's planetary script list and sizes the default design", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "index.html"), null, null, {markup: "planetaryMarkup", page: "planetaryPage"});
  const api = ctx.planetaryPage, S = api.strength();
  assert.ok(S && S.result, "sized");
  assert.equal(S.params.S, 12); assert.equal(S.params.P, 12);
  assert.ok(PL.minSf(S.result) >= 1.5 - 1e-6);
  assert.match(els.bigratio.textContent.replace(/ /g, ""), /^4:1$/);
  assert.match(els.strength.innerHTML, /Ring wall/);
  assert.ok(S.housing && S.housing.screws.ear, "housed drive has its screws");
  els.tgt.value = "5"; els.sn.value = "3"; els.lo.value = "9"; els.hi.value = "30"; els.hr.checked = true; els.wt.value = "0";
  const res = api.search();
  assert.ok(res.length && res[0].off === 0);
  api.loadResult(0);
  assert.equal(api.strength().params.S + "-" + api.strength().params.P, res[0].S + "-" + res[0].P);
});

test("STL and STEP files: every part one closed solid, planets three-fold alike, bought screws left out", async () => {
  const cad = await loadCad();
  const {ctx} = load(path.join(__dirname, "..", "index.html"), null, null, {markup: "planetaryMarkup", page: "planetaryPage", libraries: true, cad});
  const files = ctx.planetaryPage.stlParts().map(p => p.file);
  for (const f of ["sun", "input_shaft", "planet_1", "planet_2", "planet_3", "ring", "base", "carrier_plate_bottom", "carrier_plate_top", "carrier_pin_1"]) assert.ok(files.includes(f), f);
  assert.ok(!files.some(f => /screw/.test(f)));
  const out = await ctx.planetaryPage.exportStl(), list = out.list;
  for (const p of list) {
    assert.ok(p.check.closed && p.check.volume > 0 && p.solids === 1, p.file);
    assert.match(Buffer.from(out.files[p.folder + "/" + p.file + ".step"].subarray(0, 64)).toString(), /^ISO-10303-21;/, p.file);
  }
  const vol = f => list.find(p => p.file === f).check.volume;
  assert.ok(Math.abs(vol("planet_1") - vol("planet_3")) < 1e-6 * vol("planet_1"));
  assert.ok(out.files["parts.csv"] && out.files["assembly.html"] && out.files["design/design.json"]);
  const design = JSON.parse(Buffer.from(out.files["design/design.json"]).toString());
  assert.equal(design.format, "gbox_web planetary design");
});

test("the reported page state (18-18-54, input 0.04239 N*m locked, rest auto) settles to a small efficient design", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "index.html"), null, null, {markup: "planetaryMarkup", page: "planetaryPage"});
  const api = ctx.planetaryPage;
  els.s.value = "18"; els.p.value = "18"; els.n.value = "3"; els.tin.value = "0.04239 Nm"; els.make.value = "print"; els.tool.value = "0.4";
  els.gmat.value = "PETG (Ultimaker)"; els.xbest.checked = true;
  api.setLock("tin", true); api.setLock("h", false); api.setLock("m", false); api.setLock("t", false);
  api.refresh();
  const S = api.strength(), q = S.params, a = S.result;
  assert.ok(Math.abs(a.torqueIn - 0.04239) < 1e-6, "input stays as locked: " + a.torqueIn);
  assert.ok(a.eff.forward > 0.98, "efficient: " + a.eff.forward);
  assert.ok(Math.abs(a.torqueOut - 0.04239 * 4 * a.eff.forward) < 2e-3, "output = in x 4 x eff: " + a.torqueOut);
  assert.ok(q.m < 1.5, "module " + q.m + " mm (was 14.98 mm)");
  assert.ok(a.outerDiameter < 60, "OD " + a.outerDiameter + " mm");
  assert.ok(S.ok, "passes every check");
  assert.match(els.tout.value, /^0\.1[67]/);
});

test("auto design: big shifts that need a big module lose to smaller ones within 0.5% of the best efficiency", () => {
  const p = Object.assign({}, base, {S: 18, P: 18, Tout: undefined, Tin: 0.04239, rpm: 1000, make: {method: "print", tool: 0.4}, autoShift: true});
  const A = PL.autoDesign(p, {}, 1.5);
  assert.ok(A.ok && A.tried > 3);
  const big = PL.size(Object.assign({}, p, {shift: {s: 0.6, p: 0.5}, minModule: PL.toolFloor(p, {s: 0.6, p: 0.5})}), {}, 1.5);
  assert.ok(big.params.m > 2 * A.params.m, "the most efficient shift needs a much bigger module");
  assert.ok(A.result.eff.forward >= big.result.eff.forward - 0.005);
});

test("search with a max diameter: only sets the nozzle makes inside it, and a fraction of a percent of efficiency does not buy a bigger box", () => {
  const q = {target: 4, N: 3, lo: 9, hi: 40, drives: [PL.HOUSED_DRIVE], w: 1, mu: 0.04, count: 10, make: {method: "print", tool: 0.4}, build: 0.81, sunRootMin: 2 + 4 * 0.81};
  const open = PL.search(q);
  /* 38-40-118 (99.5%) beat 18-18-54 before; within 0.5% the smaller box wins now */
  assert.equal(open[0].S + "-" + open[0].P + "-" + open[0].R, "18-18-54");
  for (const b of open) assert.ok(b.off <= PL.WITHIN + 1e-12);
  const fit = PL.search(Object.assign({}, q, {maxDiameter: 30}));
  assert.ok(fit.length);
  for (const b of fit) assert.ok(b.diameter <= 30 + 1e-9 && b.module >= PL.teethFloor(b.S, b.P, 3, q.make) - 1e-9, b.S + "-" + b.P);
  const none = PL.search(Object.assign({}, q, {maxDiameter: 25}));
  assert.equal(none.length, 0);
  assert.ok(none.smallest && none.smallest.diameter > 25 && none.smallest.diameter < 27, "smallest " + JSON.stringify(none.smallest));
});

test("auto face width: no list; under 3 mm for a tiny motor, over 30 mm for a big torque, within 5 circular pitches", () => {
  const tiny = PL.autoDesign(Object.assign({}, base, {S: 18, P: 18, Tout: undefined, Tin: 0.0008, rpm: 10000, make: {method: "print", tool: 0.4}, autoShift: true, maxDiameter: 26.5}), {}, 1.5);
  assert.ok(tiny.ok && tiny.params.b < 3 && tiny.params.b >= PL.faceMin(tiny.params) - 1e-9, "face " + tiny.params.b);
  const big = PL.autoDesign(Object.assign({}, base, {Tout: 20, rpm: 100, make: {method: "print", tool: 0.4}, maxDiameter: 140, shift: {s: 0, p: 0}}), {}, 1.5);
  assert.ok(big.ok && big.params.b > 30 && big.result.outerDiameter <= 140, "face " + big.params.b + ", OD " + big.result.outerDiameter);
  assert.ok(big.params.b <= PL.FACE_PITCHES * Math.PI * big.params.m * (1 + 1e-9), "within 5 pitches");
  /* a locked face past 5 pitches is allowed, with a note */
  const long = PL.analyse(Object.assign({}, base, {b: 60, m: 1}));
  assert.ok(long.flags.some(t => /over 5 circular pitches/.test(t)));
});

test("auto design keeps the body inside the max diameter", () => {
  const p = Object.assign({}, base, {S: 18, P: 18, Tout: undefined, Tin: 0.0008, rpm: 10000, make: {method: "print", tool: 0.4}, autoShift: true, maxDiameter: 26.5});
  const A = PL.autoDesign(p, {}, 1.5);
  assert.ok(A.ok && A.result.outerDiameter <= 26.5 + 1e-6, "OD " + A.result.outerDiameter);
});

test("the reported 130 motor state: max diameter search, a turning carrier, output holes that fit the hub", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "index.html"), null, null, {markup: "planetaryMarkup", page: "planetaryPage", libraries: true});
  const api = ctx.planetaryPage;
  els.s.value = "38"; els.p.value = "40"; els.n.value = "3"; els.tin.value = "0.8 mNm"; els.make.value = "print"; els.tool.value = "0.4"; els.rpm.value = "10000 rpm";
  els.gmat.value = "PETG (Ultimaker)"; els.xbest.checked = true; els.oins.checked = true;
  api.setLock("tin", true); api.setLock("h", false); api.setLock("m", false); api.setLock("t", false);
  api.refresh(); api.refresh();
  /* each rebuild used to leave the last carrier in the scene, still */
  const a = api.pose(0), b = api.pose(90);
  assert.equal(b.carriers, 1);
  assert.ok(Math.abs(b.carrier - a.carrier - (b.planet - a.planet)) < 1e-9 && Math.abs(b.carrier - a.carrier) > 0.1, "carrier turns with the planets");
  els.dmax.value = "30"; els.tgt.value = "4"; els.wt.value = "1"; els.hr.checked = true; els.lo.value = "9"; els.hi.value = "40";
  const res = api.search();
  assert.equal(res[0].S + "-" + res[0].P, "18-18");
  api.loadResult(0);
  const S = api.strength();
  assert.ok(S.ok && S.result.outerDiameter <= 30, "OD " + S.result.outerDiameter);
  assert.equal(els.sizeerr.textContent || "", "");
  assert.ok(!S.housing.problems.some(t => /deeper|do not fit/.test(t)), S.housing.problems.join(" "));
  els.dmax.value = "25";
  assert.equal(api.search().length, 0);
  assert.match(els.msg.textContent, /Smallest: 18-18-54 at 26\.\d+ mm/);
});

test("the reported 0.2 mm nozzle state: a chosen M2 that overlaps on the hub steps down, auto inserts fall back to tapped holes", () => {
  const {ctx, els} = load(path.join(__dirname, "..", "index.html"), null, null, {markup: "planetaryMarkup", page: "planetaryPage"});
  const api = ctx.planetaryPage;
  els.s.value = "18"; els.p.value = "18"; els.n.value = "3"; els.tin.value = "0.8 mNm"; els.make.value = "print"; els.tool.value = "0.2"; els.rpm.value = "10000 rpm";
  els.gmat.value = "PETG (Ultimaker)"; els.xbest.checked = true; els.dmax.value = "25"; els.oscr.value = "M2";
  api.setLock("tin", true); api.setLock("h", false); api.setLock("m", false); api.setLock("t", false);
  api.refresh();
  let S = api.strength(), H = S.housing;
  assert.ok(S.ok && S.result.outerDiameter <= 25, "OD " + S.result.outerDiameter);
  assert.ok(H.layout.outFits && H.screws.out.s.d < 2, "stepped down to " + H.screws.out.s.name);
  assert.match(els.holenote.textContent, /^Output screws: M2 does not fit, so M1(\.\d)?\.$/);
  assert.equal(els.holeerr.textContent || "", "");
  els.oscr.value = ""; els.oins.checked = true; els.eins.checked = true;
  api.refresh();
  S = api.strength(); H = S.housing;
  assert.ok(H.layout.outFits && !H.problems.length, H.problems.join(" "));
  assert.match(els.holenote.textContent, /Output screws: no heat-set insert fits, so tapped M1(\.\d)? holes\./);
});
