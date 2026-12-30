/* Planetary only: the planetary designer's page logic, wired to its own fields
 * (planetary_markup.js). Everything it computes or draws with is shared: lib/units.js,
 * materials.js, input_shaft.js, solids.js, designer_kit.js, report.js, stl.js; the
 * gearbox itself is planetary_calc.js and planetary_housing.js.
 * mount(page) wires it to the markup already in page (a shadow root, or a stand-in in the
 * node tests) and returns its API (the same object as window.planetaryPage).
 * mountIn(host) puts the markup in host's shadow root and mounts it there. Needs three.js
 * (OrbitControls, STLExporter, STLLoader), fflate, clipper-lib and the lib/ and
 * planetary/ scripts loaded first. */
(function (root) {
function mount(page) {
const TAU = Math.PI * 2, BL = 0.1;
const G = window.gbox, UN = G.units, MA = G.materials, PL = G.planetary, PH = G.planetaryHousing, SO = G.solids, K = G.designerKit, IS = G.inputShaft, SC = G.screws, MT = G.makeTools;
const $ = id => page.getElementById(id);
const showPageError = text => { const bar = $("pageerr"); bar.hidden = false; bar.textContent = "Page error: " + text + ". The numbers below may be stale."; };
/* long work (STL files) runs with the green bar (lib/jobs.js); any change cancels it */
const JOBS = G.jobs.forPage($("busy"), showPageError);
if (typeof window.addEventListener === "function") window.addEventListener("error", e => showPageError(e.message || String(e.error)));
const NAMES = {s: "sun", r: "ring", c: "carrier"}, SHORT = {s: "sun", r: "ring", c: "carrier"};
const fx = v => String(+v.toFixed(2));

/* ---------- fields: units, locks ---------- */
const KIND = {dmax: "length", tin: "torque", tout: "torque", m: "length", h: "length", t: "length", tsf: "plain", ks: "plain", tool: "length", rpm: "speed", mu: "plain",
              ol: "percent", ov: "viscosity", amb: "temp", hcool: "plain", xs: "plain", xp: "plain", pin: "length", life: "hours", shs: "length"};
const UNIT = {};
const LOCK = {tin: false, tout: true, m: false, h: true, t: false, pin: false, shp: false, shs: false};
const PAIRS = {tin: "tout", tout: "tin"};
function setLock(f, on) {
  LOCK[f] = on;
  const b = page.querySelector('button.lock[data-f="' + f + '"]');
  if (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); b.setAttribute("aria-label", on ? "Locked" : "Auto"); b.title = on ? "Locked" : "Auto: sized to target"; b.textContent = on ? "\u{1F512}" : "\u{1F513}"; }
  if (on && PAIRS[f]) setLock(PAIRS[f], false);
  if (!on && PAIRS[f] && !LOCK[PAIRS[f]]) setLock(PAIRS[f], true);
}
/* a field's value in base units; undefined if empty, null if it does not read (marked) */
function val(id, need) {
  const el = $(id), txt = String(el.value || "").trim();
  el.classList.remove("badin"); el.title = "";
  if (!txt) { if (need) el.classList.add("badin"); return undefined; }
  try {
    const r = UN.parse(txt, KIND[id] || "plain");
    if (!isFinite(r.value)) throw new Error("not a number");
    if (r.unit) UNIT[id] = UN.displayName(KIND[id], r.unit);
    return r.value;
  } catch (e) { el.classList.add("badin"); el.title = String(e.message || e); return null; }
}
const show = (id, v) => { $(id).value = UN.format(v, KIND[id], UNIT[id], 4); $(id).classList.remove("badin"); };
const intOf = id => { const v = parseInt($(id).value, 10); return Number.isFinite(v) ? v : NaN; };
const bar = (id, texts) => { const e = $(id), t = texts.filter(Boolean); e.hidden = !t.length; e.textContent = t.join(" "); };

/* ---------- selects ---------- */
function fillSelects() {
  const opt = (v, t, sel) => '<option value="' + v + '"' + (sel ? " selected" : "") + ">" + t + "</option>";
  for (const id of ["min", "mfix", "mout"]) $(id).innerHTML = PL.MEMBERS.map(m => opt(m, NAMES[m].charAt(0).toUpperCase() + NAMES[m].slice(1))).join("");
  $("min").value = "s"; $("mfix").value = "r"; $("mout").value = "c";
  $("gmat").innerHTML = Object.keys(MA.MATERIALS).map(n => opt(n, n, n === "PETG (Ultimaker)")).join("");
  $("pmat").innerHTML = Object.keys(MA.PIN_MATERIALS).map(n => opt(n, n, n === MA.DEFAULT_METAL)).join("");
  const screws = '<option value="">auto</option>' + SC.SCREWS.map(s => opt(s.name, s.name)).join("");
  $("escr").innerHTML = screws; $("oscr").innerHTML = screws;
  $("shp").innerHTML = Object.keys(IS.PROFILES).map(k => opt(k, IS.PROFILES[k].name)).join("");
}
const drive = () => ({inp: $("min").value, fix: $("mfix").value, out: $("mout").value});
function driveErr(d) {
  if (d.inp === d.fix || d.inp === d.out || d.fix === d.out) return "Input, fixed and output must be three different parts.";
  return "";
}

/* ---------- read the page into the calc's inputs ---------- */
let S = null, D = null;   /* S: sized design (params, result, housing, shaft); D: what is drawn */
function inputs() {
  const errs = [], S0 = intOf("s"), P0 = intOf("p"), N = intOf("n"), d = drive();
  if (!(S0 >= 3) || !(P0 >= 3)) errs.push("Sun and planet need 3 teeth or more.");
  if (!(N >= 2)) errs.push("Two planets or more.");
  $("r").value = S0 >= 3 && P0 >= 3 ? String(PL.ringOf(S0, P0)) : "";
  if (S0 >= 3 && P0 >= 3 && N >= 2) {
    if (!PL.assembles(S0, P0, N)) errs.push("Planets do not fit evenly: (sun + ring) / planets = " + fx((S0 + PL.ringOf(S0, P0)) / N) + ", not whole. Search, or change the teeth.");
    if (!PL.tipsClear(S0, P0, N)) errs.push(N + " planets of " + P0 + " teeth hit each other: fewer planets or a bigger sun.");
  }
  bar("designerr", errs);
  bar("driveerr", [driveErr(d)]);
  const gearMat = MA.resolve($("gmat").value), pinMat = MA.resolvePin($("pmat").value);
  const rpm = val("rpm"), mu = $("oil").checked && !String($("mu").value).trim() ? 0.04 : val("mu");
  const tool = val("tool"), method = $("make").value;
  const p = {S: S0, P: P0, N, m: val("m") || 1, b: val("h") || 8, t: val("t") || 3, drive: d, target: val("tsf") || 1.5, loadShare: val("ks") || 1,
             nearTip: $("tip").checked, gearMat, pinMat, pin: LOCK.pin ? val("pin") || 0 : 0, bearing: $("brg").value, lifeH: val("life") || 2000,
             rpm: rpm > 0 ? rpm : 0, mu: mu > 0 ? mu : 0, oiled: $("oil").checked, ambient: Number.isFinite(val("amb")) ? val("amb") : 25, heatLimit: gearMat.heat,
             housingH: val("hcool") > 0 ? val("hcool") : 0, oilLevel: val("ol") > 0 ? val("ol") / 100 : 0, oilCst: val("ov") > 0 ? val("ov") : 32,
             make: {method, tool: tool > 0 ? tool : 0}, smallestWall: 0};
  if (LOCK.tout) p.Tout = val("tout", true); else p.Tin = val("tin", true);
  const dmax = val("dmax");
  p.maxDiameter = dmax > 0 ? dmax : 0;
  p.sunRootMin = sunRootMin(method, tool);
  return {p, ok: !errs.length && !driveErr(d) && (p.Tout > 0 || p.Tin > 0)};
}

/* the sun's smallest root diameter round the motor shaft (mm), as the split ring's sun 1:
 * the shaft at its widest (locked size, else the smallest the tool forms; locked
 * profile, else the narrowest printable one), and 2 smallest walls each side */
function sunRootMin(method, tool) {
  const kinds = LOCK.shp ? [$("shp").value] : Object.keys(IS.PROFILES).filter(k => method !== "print" || IS.printable(k));
  const sizeOf = k => (LOCK.shs && val("shs") > 0 ? val("shs") : IS.smallestSize(k, tool));
  const across = kinds.length ? Math.min(...kinds.map(k => IS.acrossOf(k, sizeOf(k), tool))) : IS.SIZE_FLOOR;
  return across + 4 * MT.smallestWallOf({make: {method, tool}});
}

/* ---------- size, shift, housing, shaft ---------- */
function sizeDesign() {
  const {p, ok} = inputs();
  if (!ok) { S = null; return; }
  /* unlocked module, wall, face and (with Best shift) shifts settle to the most efficient
   * design that passes, within 0.5%, then the smallest (planetary_calc.js autoDesign) */
  p.autoShift = $("xbest").checked;
  p.shift = p.autoShift ? {s: 0, p: 0} : {s: val("xs") || 0, p: val("xp") || 0};
  /* an auto face must also hold the input shaft in the sun (its depth is the face) */
  if (p.drive.inp === "s") p.faceOk = c => !shaftDesign(c).problems.length;
  const s = PL.autoDesign(p, {m: LOCK.m, t: LOCK.t, b: LOCK.h}, p.target);
  const q = s.params, a = s.result;
  show("xs", q.shift.s); show("xp", q.shift.p);
  if (!LOCK.h) show("h", q.b);
  if (!LOCK.m) show("m", q.m);
  if (!LOCK.t) show("t", q.t);
  if (!LOCK.pin && a.carrier && a.carrier.d > 0) show("pin", a.carrier.d);
  if (LOCK.tout) show("tin", a.torqueIn); else show("tout", a.torqueOut);
  s.shaft = q.drive.inp === "s" ? shaftOf(s) : null;
  s.housing = PL.isHousedDrive(q.drive) ? housingOf(s) : null;
  S = s;
}
function sunRootOf(q, sh) { return Math.min(...SO.gearOutlinePts(q.S, q.m, false, sh.x.s, sh.ha.s, q.make, BL * q.m).map(([x, y]) => Math.hypot(x, y))); }
/* the input shaft in the sun of sized design s (no fields touched) */
function shaftDesign(s) {
  const q = s.params, a = s.result, sh = a.shift;
  return IS.design({Tin: a.torqueIn, target: q.target, yield: q.gearMat.bendAllow / MA.BEND_OF_YIELD, ratio: Math.abs(PL.inOverOut(PL.kOf(q.S, q.P), q.drive)),
                    rpm: q.rpm, hubRoot: sunRootOf(q, sh), wall: 0.8, depth: q.b - 1, tool: q.make.tool, kind: LOCK.shp ? $("shp").value : null,
                    size: LOCK.shs ? val("shs") : null, fit: 0, hubName: "the sun"});
}
function shaftOf(s) {
  const r = shaftDesign(s);
  if (!LOCK.shp) $("shp").value = r.kind;
  if (!LOCK.shs) $("shs").value = fx(r.size);
  return r;
}
function housingOf(s) {
  const q = s.params, a = s.result, sh = a.shift, plate = PL.carrierPlate(q.S, q.P, q.m, sh, a.carrier.d);
  const T = PH.stallTorques(q.S, q.P, a.torqueIn);
  return PH.design({S: q.S, P: q.P, N: q.N, m: q.m, x: sh.x, b: q.b, t: q.t, pin: a.carrier.d, plate, shaftR: s.shaft ? s.shaft.rOut : 0,
                    screws: {ear: $("escr").value || null, out: $("oscr").value || null},
                    holes: {ear: {insert: $("eins").checked}, out: {insert: $("oins").checked}}},
                   T, q.target, q.gearMat.bendAllow / MA.BEND_OF_YIELD);
}

/* ---------- checks and strength lists ---------- */
const cls = sf => ({red: "bad", yellow: "mid", ok: "good"})[MA.rate(sf)];
function renderChecks() {
  const ul = $("checks");
  if (!S) { ul.innerHTML = "<li><span>Needs a valid design, drive and torque.</span><span></span></li>"; $("bigratio").textContent = "none"; return; }
  const q = S.params, a = S.result, k = PL.kOf(q.S, q.P), r = PL.inOverOut(k, q.drive);
  $("bigratio").textContent = K.fmtRatio(1 / r, 6);
  const ok = (good, text) => '<span class="' + (good ? "good" : "bad") + '">' + text + "</span>";
  const rows = [
    ["Ratio, " + NAMES[q.drive.inp] + " in, " + NAMES[q.drive.fix] + " held", K.fmtRatio(1 / r, 7)],
    ["Assembly: (sun + ring) / planets", ok(PL.assembles(q.S, q.P, q.N), fx((q.S + PL.ringOf(q.S, q.P)) / q.N) + (PL.assembles(q.S, q.P, q.N) ? ", whole" : ", not whole"))],
    ["Planet tips clear each other", ok(a.shift.problems.every(x => x.kind !== "fit"), a.shift.problems.some(x => x.kind === "fit") ? "no" : "yes")],
    ["Shifts sun / planet / ring", fx(a.shift.x.s) + " / " + fx(a.shift.x.p) + " / " + fx(a.shift.x.r) + " modules"],
    ['<span class="tip" title="Driven / back-driven, every loss counted">Efficiency</span>', UN.fmt(100 * a.eff.forward, 3) + "% / " + (a.eff.back > 0 ? UN.fmt(100 * a.eff.back, 3) + "%" : '<span class="bad">self-locks</span>')]
  ];
  for (const h of a.heat) rows.push([h.gear + " tooth root", UN.fmt(h.temp, 3) + " &deg;C"]);
  ul.innerHTML = rows.map(([l, v]) => "<li><span>" + l + "</span><span>" + v + "</span></li>").join("") +
    a.flags.map(f => '<li><span class="bad">' + f.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</span><span></span></li>").join("");
}
function renderStrength() {
  const ul = $("strength");
  const sizeErrs = [], holeErrs = [];
  if (S) {
    const tg = S.params.target, bad = S.result.checks.filter(c => c.sf < tg * (1 - 1e-9)).sort((u, w) => u.sf - w.sf);
    const e = S.result.eff;
    if (e.lockFw) sizeErrs.push("Locks when driven: friction and drag take the whole input.");
    else if (e.forward < 0.05) sizeErrs.push("Nearly locks: " + UN.fmt(100 * e.forward, 3) + "% driven efficiency, drag takes the rest of the input.");
    const dmax = S.params.maxDiameter;
    if (dmax > 0 && S.result.outerDiameter > dmax + 1e-3)
      sizeErrs.push("Body " + fx(S.result.outerDiameter) + " mm across, over the " + fx(dmax) + " mm max: pick a result searched with it, lock a wider face, a stronger material or a lower torque.");
    if (bad.length) sizeErrs.push("Fails at this size: " + bad[0].name + ", SF " + UN.fmt(bad[0].sf, 3) + " (target " + UN.fmt(tg, 3) + ")" + (bad.length > 1 ? ", and " + (bad.length - 1) + " more under target." : "."));
    if (S.housing) holeErrs.push(...S.housing.problems);
    if (S.shaft) holeErrs.push(...S.shaft.problems);
  }
  bar("sizeerr", sizeErrs); bar("holeerr", holeErrs);
  const notes = S && S.housing ? S.housing.notes || [] : [];
  $("holenote").hidden = !notes.length; $("holenote").textContent = notes.join(" ");
  $("housemsg").textContent = S && !S.housing ? "Housing and STL files: sun in, ring held, carrier out only for now. This drive shows its numbers." : "Housing: sun in, ring held, carrier out.";
  if (!S) { ul.innerHTML = "<li><span>Needs a valid design, drive and torque.</span><span></span></li>"; return; }
  const a = S.result, q = S.params, tgt = q.target, Nm = v => UN.format(Math.abs(v), "torque", UNIT.tout || UNIT.tin, 4), mm = v => UN.format(v, "length", UNIT.m, 4);
  const barHtml = sf => { const used = 1 / sf; return '<span class="bar"><i class="' + cls(sf) + '" style="width:' + Math.min(100, 100 * used).toFixed(1) + '%"></i><b style="left:' + Math.min(99, 100 / tgt).toFixed(1) + '%"></b></span>'; };
  const rows = [
    ["Torque in / out", Nm(a.torqueIn) + " / " + Nm(a.torqueOut)],
    ["Housing holds (" + NAMES[q.drive.fix] + ")", Nm(a.housingTorque)],
    ["Module, face, wall", mm(q.m) + ", " + mm(q.b) + ", " + mm(q.t)],
    ["Outer diameter", mm(a.outerDiameter) + (S.housing ? ", " + mm(2 * S.housing.layout.earTip) + " over the ears" : "")],
    ["Pin", mm(a.carrier.d) + (a.carrier.auto ? " (auto)" : "") + (a.carrier.needle ? ", " + a.carrier.needle.name + " needle cup" : ", bore " + mm(2 * a.carrier.rb))]
  ];
  if (S.shaft) rows.push(["Shaft", S.shaft.name + " " + mm(S.shaft.size) + ", SF " + UN.fmt(S.shaft.sf, 3)]);
  if (S.housing && S.housing.screws.ear) {
    const H = S.housing.screws;
    rows.push(["Ear screws", H.ear.n + " x " + H.ear.s.name + (H.ear.length ? " x " + H.ear.length + " mm" : "") + ", SF " + UN.fmt(H.ear.sf, 3)]);
    rows.push(["Output screws", H.out.n + " x " + H.out.s.name + ", SF " + UN.fmt(H.out.sf, 3)]);
  }
  ul.innerHTML = rows.map(([l, v]) => "<li><span>" + l + "</span><span>" + v + "</span></li>").join("") +
    a.checks.map(c => '<li><span>' + c.name + barHtml(c.sf) + "</span><span class=\"" + cls(c.sf) + '">SF ' + UN.fmt(c.sf, 3) + "</span></li>").join("");
}

/* ---------- 3D model ---------- */
let renderer = null, scene = null, camera = null, controls = null, mats = {}, parts = {}, theta = 0, playing = false, last = 0;
const GROUPS = [["sun", "Sun"], ["planets", "Planets"], ["ring", "Ring"], ["carrier", "Carrier"], ["base", "Base"], ["screws", "Screws"]];
const SHOW = {};
function initModel() {
  scene = new THREE.Scene();
  const mk = (c, extra) => new THREE.MeshStandardMaterial(Object.assign({color: c, metalness: 0.25, roughness: 0.55}, extra || {}));
  mats = {sun: mk(0xe2a400), planet: mk(0xf4f6f8), ring: mk(0x8c97a3, {transparent: true}), base: mk(0x5b6b7c, {transparent: true}),
          carrier: mk(0xc9a227), axle: mk(0x9aa3ab), screw: mk(0x30353b, {metalness: 0.6, roughness: 0.4}), shaft: mk(0x6f7a85, {metalness: 0.6, roughness: 0.4})};
}
function initScene() {
  const view = $("view");
  renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  view.prepend(renderer.domElement);
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 5000);
  camera.up.set(0, 0, 1);
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.75));
  const light = new THREE.DirectionalLight(0xffffff, 0.8); light.position.set(1, -1.4, 2.2); scene.add(light);
  new ResizeObserver(resize).observe(view);
  const l = $("loading"); if (l) l.remove();
}
function resize() {
  const v = $("view"), w = v.clientWidth, h = v.clientHeight;
  if (!renderer || !w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
/* an outline (points, or SO.circle) less holes, pushed along z from z0 to z1: a CAD piece
 * (lib/solids.js, lib/cad_view.js) */
const prism = (outer, holes, z0, z1, mat) => SO.piece({kind: "prism", outer, holes, z0, z1}, mat);
const circle = (r, x, y) => SO.circle(r, x, y);
function gear(z, m, x, ha, z0, z1, mat, bore) {
  const holes = Array.isArray(bore) ? [bore] : bore > 0 ? [circle(bore)] : [];
  return prism(SO.gearOutlinePts(z, m, false, x, ha, S.params.make, BL * m), holes, z0, z1, mat);
}
/* ring: teeth band, plate pockets, top lip and bottom ears (planetary_housing.js layout) */
const turned = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
function ringPart(H, q, sh, ring0) {
  const P = H.layout, grp = new THREE.Group(), e = 0.01;
  grp.add(prism(circle(P.Ro), [turned(SO.gearOutlinePts(P.R, q.m, true, sh.x.r, 1, q.make, BL * q.m), ring0)], 0, q.b, mats.ring));
  grp.add(SO.tube(P.pocket, P.Ro, P.zRing0, e, mats.ring));
  grp.add(SO.tube(P.pocket, P.Ro, q.b - e, P.zLip0, mats.ring));
  grp.add(SO.tube(P.lipBore, P.Ro, P.zLip0 - e, P.zLip1, mats.ring));
  for (let i = 0; i < PH.L.ears; i++) {
    const t = TAU * (i + 0.5) / PH.L.ears;
    grp.add(SO.holedBlock(t, P.Ro - 0.5, P.earTip, P.earWidth, P.zRing0, P.zRing0 + P.earT, mats.ring, P.earScrewR, P.earHole.d / 2));
  }
  return grp;
}
function basePart(H) {
  const P = H.layout, grp = new THREE.Group(), clr = H.screws.ear ? H.screws.ear.s.clr / 2 : 1;
  grp.add(prism(circle(P.Ro), [circle(P.shaftBore)], P.zRing0 - P.baseT, P.zRing0, mats.base));
  for (let i = 0; i < PH.L.ears; i++) {
    const t = TAU * (i + 0.5) / PH.L.ears;
    grp.add(SO.holedBlock(t, P.Ro - 0.5, P.earTip, P.earWidth, P.zRing0 - P.baseT, P.zRing0, mats.base, P.earScrewR, clr));
  }
  return grp;
}
function carrierPart(q, a, sh, H) {
  const pl = PL.carrierPlate(q.S, q.P, q.m, sh, a.carrier.d), cd = pl.centerDistance, grp = new THREE.Group(), pins = [];
  const plate = (z0, z1, rIn, holes) => {
    const cut = rIn > 0 ? [circle(rIn)] : [];
    for (let i = 0; i < q.N; i++) { const t = TAU * i / q.N; cut.push(circle(pl.pin, cd * Math.cos(t), cd * Math.sin(t))); }
    for (const h of holes || []) cut.push(circle(h.r, h.x, h.y));
    return prism(circle(pl.rOut), cut, z0, z1, mats.carrier);
  };
  const zb0 = -(pl.z + pl.t), zt0 = q.b + pl.z, zt1 = zt0 + pl.t;
  const bottom = plate(zb0, -pl.z, pl.rIn), top = plate(zt0, zt1, 0);
  const hub = new THREE.Group();
  if (H) {
    const P = H.layout, hr = P.outHole.d / 2, cut = [];
    for (let i = 0; i < P.outN; i++) { const t = TAU * (i + 0.5) / P.outN; cut.push(circle(hr, P.outR * Math.cos(t), P.outR * Math.sin(t))); }
    hub.add(prism(circle(P.hubR), cut, zt1 - 0.01, P.hubTop, mats.carrier));
  }
  for (let i = 0; i < q.N; i++) {
    const t = TAU * i / q.N, g = SO.piece({kind: "rod", r: pl.pin, z0: zb0, z1: zt1}, mats.axle);
    g.position.set(cd * Math.cos(t), cd * Math.sin(t), 0); pins.push(g);
  }
  grp.add(bottom, top, hub, ...pins);
  return {grp, bottom, top, hub, pins, cd};
}
/* tooth phases at angle 0, as the split ring page meshes its gears (same outlines): a
 * planet at carrier angle f turned by beta meets the sun's teeth, and the ring turned by
 * the result for planet 0 meets them all when (sun + ring) / planets is whole */
function planetPhase(Sz, Pz, f) { return f + Math.PI - TAU / Pz * (0.5 - Sz * f / TAU); }
function ringPhase(Pz, Rz, beta0) { return beta0 * Pz / Rz; }
function build() {
  if (!scene || !S) return;
  /* the carrier is {grp, ...}: its group leaves too, or each rebuild left a still copy */
  for (const k in parts) { const o = parts[k] && (parts[k].removeFromParent ? parts[k] : parts[k].grp); if (o && o.removeFromParent) o.removeFromParent(); }
  parts = {};
  /* (pieces made for an older build and never drawn are dropped) */
  G.cadView.drop();
  const q = S.params, a = S.result, sh = a.shift, H = S.housing;
  const shaftHole = S.shaft ? IS.hole(S.shaft, 0) : 0;
  parts.sun = gear(q.S, q.m, sh.x.s, sh.ha.s, 0, q.b, mats.sun, shaftHole);
  /* the input shaft in the sun's hole, out past the base (exported too: printed when the
   * gears are, the profiles a print allows, else turned) */
  if (S.shaft) parts.sun.add(SO.piece({kind: "prism", outer: S.shaft.outline, holes: [], z0: (H ? H.layout.zRing0 - H.layout.baseT : 0) - Math.max(10, q.b), z1: S.shaft.depth}, mats.shaft));
  parts.planets = new THREE.Group(); parts.planetList = [];
  const pl = PL.carrierPlate(q.S, q.P, q.m, sh, a.carrier.d);
  for (let i = 0; i < q.N; i++) {
    const g = gear(q.P, q.m, sh.x.p, sh.ha.p, 0, q.b, mats.planet, a.carrier.rbo);
    const angle = TAU * i / q.N;
    const holder = new THREE.Group(); holder.add(g); parts.planets.add(holder); parts.planetList.push({holder, g, angle, beta: planetPhase(q.S, q.P, angle)});
  }
  parts.carrier = carrierPart(q, a, sh, H && H.screws.out ? H : null);
  const ring0 = ringPhase(q.P, PL.ringOf(q.S, q.P), parts.planetList[0].beta);
  const housed = H && H.screws.ear;
  parts.ring = housed ? ringPart(H, q, sh, ring0) : (() => { const P = PH.base({S: q.S, P: q.P, N: q.N, m: q.m, x: sh.x, b: q.b, t: q.t, plate: pl}); const g = new THREE.Group(); g.add(prism(circle(P.Ro), [turned(SO.gearOutlinePts(P.R, q.m, true, sh.x.r, 1, q.make, BL * q.m), ring0)], 0, q.b, mats.ring)); return g; })();
  parts.base = housed ? basePart(H) : new THREE.Group();
  parts.screws = new THREE.Group();
  if (H && H.screws.ear) {
    const P = H.layout, sc = H.screws.ear.s, len = H.screws.ear.length || P.baseT + P.earHole.depth;
    for (let i = 0; i < PH.L.ears; i++) {
      const t = TAU * (i + 0.5) / PH.L.ears, x = P.earScrewR * Math.cos(t), y = P.earScrewR * Math.sin(t);
      /* (CAD pieces like the parts, so they show with them; bought, so never exported) */
      const z0 = P.zRing0 - P.baseT, shank = SO.piece({kind: "rod", r: sc.d / 2, z0, z1: z0 + len}, mats.screw), head = SO.piece({kind: "rod", r: sc.dk / 2, z0: z0 - sc.k, z1: z0}, mats.screw);
      shank.position.set(x, y, 0); head.position.set(x, y, 0);
      parts.screws.add(shank, head);
    }
  }
  for (const k of ["sun", "planets", "ring", "base", "screws"]) scene.add(parts[k]);
  scene.add(parts.carrier.grp);
  /* the CAD pieces, fast, in a worker: each mesh gets its shape when they're built */
  if (renderer) G.cadView.flush(JOBS, "3D model").catch(e => showPageError("3D parts did not build: " + ((e && e.message) || e)));
  D = {q, a, H};
  const span = a.outerDiameter;
  if (camera && !camera.userData.placed) { camera.position.set(0.9 * span, -1.3 * span, 1.1 * span); controls.target.set(0, 0, q.b / 2); camera.userData.placed = true; }
  applyShow(); update();
}
function groupObjs(k) { return k === "carrier" ? [parts.carrier && parts.carrier.grp] : [parts[k]]; }
function applyShow() { for (const [k] of GROUPS) for (const o of groupObjs(k)) if (o) o.visible = SHOW[k] !== false; }
function showBoxes() {
  $("showparts").innerHTML = GROUPS.map(([k, n]) => '<label><input type="checkbox" data-show="' + k + '"' + (SHOW[k] === false ? "" : " checked") + "> " + n + "</label>").join("");
  for (const c of $("showparts").querySelectorAll("input")) c.addEventListener("change", () => { SHOW[c.dataset.show] = c.checked; applyShow(); });
}
/* every part's turn at input angle th (rad), and the pull apart */
function update() {
  if (!D || !parts.sun) return;
  const q = D.q, k = PL.kOf(q.S, q.P), d = q.drive, qq = theta / (k[d.inp] - k[d.fix]), wc = -k[d.fix] * qq;
  const ang = m => wc + k[m] * qq, ex = +($("expl").value || 0) * q.b * 2.5, fade = 1 - +($("fade").value || 0);
  parts.sun.rotation.z = ang("s");
  parts.ring.rotation.z = ang("r");
  parts.carrier.grp.rotation.z = ang("c");
  const cd = parts.carrier.cd;
  for (const pl of parts.planetList) {
    const t = pl.angle + wc;
    pl.holder.position.set(cd * Math.cos(t), cd * Math.sin(t), 0);
    /* planet spin: its own angle in the carrier frame is -q (S / P sign kept by k) plus the carrier's */
    pl.holder.rotation.z = pl.beta + wc + qq;   /* the planet turns q in the carrier frame */
  }
  parts.ring.position.z = ex * 0.6; parts.base.position.z = -ex; parts.screws.position.z = -ex * 1.2;
  parts.carrier.top.position.z = ex * 0.3; parts.carrier.hub.position.z = ex * 0.3;
  mats.ring.opacity = fade; mats.base.opacity = fade;
  $("hud").textContent = "Input " + fx(theta * 180 / Math.PI) + " deg, output " + fx(ang(d.out) * 180 / Math.PI) + " deg";
}
function loop(t) {
  if (!renderer) return;
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  if (playing) {
    const sp = val("spd") || 0.5; theta += TAU * sp * dt;
    $("ang").value = String(Math.round((theta * 180 / Math.PI) % 3600)); update();
  }
  controls.update(); renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

/* ---------- search ---------- */
let LAST = [];
function search(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  const tgt = val("tgt"), N = +$("sn").value, held = ["s", "r", "c"].filter(m => $("h" + m).checked);
  if (!(tgt !== null && tgt !== undefined && tgt !== 0)) { bar("searcherr", ["Type a target ratio, like 4."]); return []; }
  if (!held.length) { bar("searcherr", ["Tick a part the housing can hold."]); return []; }
  bar("searcherr", []);
  const drives = PL.DRIVES.filter(d => held.includes(d.fix));
  const method = $("make").value, tool = val("tool") > 0 ? val("tool") : 0, dmax = val("dmax");
  if (!(dmax > 0) && $("dmax").value.trim()) { bar("searcherr", ["Max diameter must be above 0 mm, or empty for no limit."]); return []; }
  /* the ring's wall: at least the smallest wall the tool makes (sizing may thicken it) */
  const build = MT.smallestWallOf({make: {method, tool}});
  /* in a worker with the green bar (in node, at once): the first search of a tool works out
   * each tooth count's smallest module, about a third of a second */
  const q = {target: tgt, N, lo: intOf("lo"), hi: intOf("hi"), sun: intOf("fs") || 0, drives, negatives: $("neg").checked, w: +$("wt").value, mu: val("mu") || 0.04, count: intOf("cnt") || 10,
             make: {method, tool}, maxDiameter: dmax > 0 ? dmax : 0, build, sunRootMin: sunRootMin(method, tool)};
  return JOBS.run("search", "Searching", {path: "planetary.search", args: [q]}, list => showResults(list, method, tool, dmax));
}
function showResults(list, method, tool, dmax) {
  LAST = list;
  $("res").innerHTML = '<option value="">' + (LAST.length ? "Pick 1 of " + LAST.length : "None") + "</option>" +
    LAST.map((b, i) => '<option value="' + i + '">' + K.fmtRatio(1 / b.ratio, 7) + ", " + UN.fmt(100 * b.off, 3) + "% off, " + b.S + "-" + b.P + "-" + b.R + ", " +
      SHORT[b.d.inp] + "/" + SHORT[b.d.fix] + "/" + SHORT[b.d.out] + ", " + (100 * b.eff).toFixed(1) + "% eff" + (b.diameter > 0 ? ", &ge;" + fx(b.diameter) + " mm" : "") + "</option>").join("");
  const sm = LAST.smallest, toolName = fx(tool) + " mm " + (method === "print" ? "nozzle" : "end mill");
  $("msg").textContent = LAST.length ? "" : dmax > 0 && sm ? "None fit in " + fx(dmax) + " mm with a " + toolName + ". Smallest: " + sm.S + "-" + sm.P + "-" + sm.R + " at " + fx(sm.diameter) + " mm. Raise the max diameter or use a smaller tool." :
    dmax > 0 && (LAST.tooBig || LAST.sunShort) ? "None fit in " + fx(dmax) + " mm. Raise the max diameter, use a smaller tool, or change the target." : "Nothing found: widen the teeth range or change the planets.";
  return LAST;
}
function loadResult(i) {
  const b = LAST[i]; if (!b) return;
  $("s").value = String(b.S); $("p").value = String(b.P); $("n").value = String(b.N);
  $("min").value = b.d.inp; $("mfix").value = b.d.fix; $("mout").value = b.d.out;
  refresh();
}

/* ---------- STL zip ---------- */
/* the parts to export, each with its meshes (still in the scene) */
function stlList(built) {
  if (!S || !S.housing) throw new Error("STL files are for sun in, ring held, carrier out with a valid design.");
  if (!scene) throw new Error("The 3D library did not load, so there are no part shapes to export.");
  if (!built && !parts.sun) build();
  const gearName = $("gmat").value, pinName = $("pmat").value, folder = MA.MATERIALS[gearName] && MA.MATERIALS[gearName].cnc ? "metal" : $("make").value === "cnc" ? "milled_plastic" : "printed";
  const list = [], meshes = (objs, keep) => { const out = []; for (const o of objs) if (o) o.traverse(c => { if (c.isMesh && c.material !== mats.screw && (!keep || keep(c))) out.push(c); }); return out; };
  const add = (file, material, objs, f, keep) => { const m = meshes(objs, keep); if (m.length) list.push({file, folder: f || folder, material, meshes: m}); };
  const shaft = c => c.material === mats.shaft, printed = $("make").value === "print";
  add("sun", gearName, [parts.sun], null, c => !shaft(c));
  add("input_shaft", printed ? gearName : "Steel", [parts.sun], printed ? folder : "metal", shaft);
  parts.planetList.forEach((p, i) => add("planet_" + (i + 1), gearName, [p.g]));
  add("ring", gearName, [parts.ring]);
  add("base", gearName, [parts.base]);
  add("carrier_plate_bottom", gearName, [parts.carrier.bottom]);
  add("carrier_plate_top", gearName, [parts.carrier.top, parts.carrier.hub]);
  parts.carrier.pins.forEach((pm, i) => add("carrier_pin_" + (i + 1), pinName, [pm], "metal"));
  return list;
}
/* fn with the view at rest (angle 0, not pulled apart), as the STL files are made */
function atRest(fn) {
  const keep = {theta, expl: $("expl").value};
  theta = 0; $("expl").value = "0"; update(); scene.updateMatrixWorld(true);
  try { return fn(); } finally { theta = keep.theta; $("expl").value = keep.expl; update(); }
}
/* the parts to export at rest, each with its meshes (no files: exportStl makes those) */
function stlParts() { stlList(); return atRest(() => stlList(true)); }
function designData() {
  const fields = [];
  for (const fs of page.querySelectorAll ? Array.from(page.querySelectorAll("fieldset")) : []) {
    const legend = fs.querySelector("legend");
    for (const el of fs.querySelectorAll("input, select")) {
      if (!el.id || el.type === "range") continue;
      const lab = el.closest("label"), label = lab ? lab.textContent : el.getAttribute("aria-label") || el.id;
      const value = el.type === "checkbox" ? (el.checked ? "yes" : "no") : el.tagName === "SELECT" && el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].textContent : el.value;
      fields.push({group: legend ? legend.textContent.trim() : "", label: String(label).replace(/\s+/g, " ").trim(), value: String(value), auto: el.id in LOCK && !LOCK[el.id]});
    }
  }
  const errors = ["pageerr", "driveerr", "designerr", "sizeerr", "holeerr"].filter(i => !$(i).hidden).map(i => $(i).textContent.trim());
  return {kind: "Planetary", title: S ? [S.params.S, S.params.P, PL.ringOf(S.params.S, S.params.P)].join("-") : "", exported: new Date().toISOString(),
          ratio: $("bigratio").textContent, fields, checks: $("checks").innerHTML, strength: $("strength").innerHTML, errors, saved: savedState()};
}
/* planetary only: its own part order */
function assemblyHtml() {
  const steps = ["Press a pin into each hole of the top carrier plate.", "Slide a planet onto each pin.", "Press the bottom carrier plate onto the pins.",
    "Push the carrier and planets into the ring from below, hub first, until the hub comes out of the top lip.", "Push the sun onto the motor shaft and into the planets from below.",
    "Put the base under the ring and screw it on through the ears.", "Oil the teeth, then bolt the load to the hub's face."];
  return "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Planetary assembly</title></head><body><h1>Planetary assembly</h1><ol>" +
    steps.map(s => "<li>" + s + "</li>").join("") + "</ol></body></html>\n";
}
/* the zip: every part built in CAD, slow (its pieces joined into one solid, with its STEP),
 * in a worker, then in steps with the green bar (lib/jobs.js), the page live between parts.
 * Returns a promise of {list, files}, or of null when it failed (the red bar says why) */
function exportStl() {
  const err = $("stlerr"), msg = $("stlmsg"), CV = G.cadView;
  err.hidden = true; msg.textContent = "";
  const failed = e => { err.hidden = false; err.textContent = "STL export failed: " + ((e && e.message) || e); return null; };
  /* (what would stop it, at once, before the bar shows) */
  let atRestParts;
  try {
    stlList();
    if (!root.fflate) throw new Error("The zip library (fflate) did not load. Reload the page.");
    if (!(THREE.STLExporter && THREE.STLLoader)) throw new Error("three.js's STL exporter did not load. Reload the page.");
    atRestParts = atRest(() => { const list = stlList(true); return {list, pieces: CV.exportPieces(list)}; });
  } catch (e) { return Promise.resolve(failed(e)); }
  const title = [S.params.S, S.params.P, PL.ringOf(S.params.S, S.params.P)].join("-");
  return new Promise(resolve => {
    const fail = e => resolve(failed(e));
    CV.exportBuild(JOBS, atRestParts.pieces).then(built => JOBS.run("export", "STL and STEP files", () => K.zipSteps(CV.exportList(atRestParts.list, built), G.stl.check, fn => fn(), (text, list) => {
      const design = G.report.report(designData());
      return Object.assign(CV.stepFiles(list, text), {"assembly.html": text(assemblyHtml()), "design/design.json": text(design.json), "design/design.html": text(design.html)});
    }), ({list, files, zip}) => {
      K.download(zip, "planetary_" + title + ".zip");
      const bad = list.filter(p => !p.check.closed || p.check.volume <= 0 || p.solids !== 1);
      msg.textContent = list.length + " parts, " + (bad.length ? bad.length + " not one closed solid" : "all closed") + ", STL and STEP";
      if (bad.length) { err.hidden = false; err.textContent = "Not one closed solid: " + bad.map(p => p.file + " (" + p.solids + " solids)").join(", ") + ". A slicer may repair them; check before printing."; }
      resolve({list, files});
    }, fail), fail);
  });
}

/* ---------- save, restore, refresh ---------- */
const INPUTS = ["tgt", "sn", "dmax", "lo", "hi", "fs", "cnt", "neg", "hs", "hr", "hc", "wt", "tin", "tout", "m", "h", "t", "tsf", "ks", "make", "tool", "rpm", "mu", "oil", "ol", "ov", "amb", "hcool",
                "gmat", "tip", "pmat", "s", "p", "n", "xs", "xp", "xbest", "pin", "brg", "life", "min", "mfix", "mout", "escr", "oscr", "eins", "oins", "shp", "shs", "spd"];
function savedState() { const o = {}; for (const i of INPUTS) o[i] = $(i).type === "checkbox" ? $(i).checked : $(i).value; o.locks = LOCK; o.units = UNIT; return o; }
function save() { try { localStorage.setItem("planetary", JSON.stringify(savedState())); } catch (e) { /* storage off */ } }
function restore() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem("planetary") || "null"); } catch (e) { o = null; }
  if (!o) return;
  for (const i of INPUTS) if (i in o) { if ($(i).type === "checkbox") $(i).checked = !!o[i]; else $(i).value = o[i]; }
  if (o.locks) for (const f in LOCK) if (f in o.locks) setLock(f, !!o.locks[f]);
  if (o.units) Object.assign(UNIT, o.units);
}
function refresh() {
  JOBS.cancelAll();
  try { sizeDesign(); } catch (e) { S = null; showPageError(String(e.message || e)); }
  renderChecks(); renderStrength();
  if (scene) build();
  save();
}

/* ---------- wiring ---------- */
fillSelects(); restore(); showBoxes();
for (const b of page.querySelectorAll ? Array.from(page.querySelectorAll("button.lock")) : []) b.addEventListener("click", () => { setLock(b.dataset.f, !LOCK[b.dataset.f]); refresh(); });
for (const id of INPUTS) if ($(id) && !["tgt", "sn", "lo", "hi", "fs", "cnt", "neg", "hs", "hr", "hc", "wt", "spd"].includes(id)) $(id).addEventListener("change", () => {
  if (id in LOCK && !LOCK[id] && id !== "pin") setLock(id, true);
  if (id === "pin" && String($("pin").value).trim()) setLock("pin", true);
  if (id === "oil") $("mu").value = $("oil").checked ? "0.04" : "0.3";
  if (id === "xs" || id === "xp") $("xbest").checked = false;
  refresh();
});
$("dmax").addEventListener("change", () => search());
$("sform").addEventListener("submit", search);
$("res").addEventListener("change", () => { if ($("res").value !== "") loadResult(+$("res").value); });
$("play").addEventListener("click", () => { playing = !playing; $("play").textContent = playing ? "Pause" : "Play"; });
$("reset").addEventListener("click", () => { theta = 0; $("ang").value = "0"; update(); });
$("ang").addEventListener("input", () => { theta = +$("ang").value * Math.PI / 180; update(); });
$("expl").addEventListener("input", update); $("fade").addEventListener("input", update);
$("stl").addEventListener("click", exportStl);
refresh();
/* for tests: the 3D parts' turns at an input angle (degrees), and how many carriers the
 * scene holds */
function pose(deg) {
  theta = deg * Math.PI / 180; update();
  const h = parts.planetList[0].holder.position;
  return {carrier: parts.carrier.grp.rotation.z, planet: Math.atan2(h.y, h.x), sun: parts.sun.rotation.z,
          carriers: scene.children.filter(o => o === parts.carrier.grp || (o.children && o.children.length === parts.carrier.grp.children.length && o.type === "Group" && o.children[0] && o.children[0].material === mats.carrier)).length};
}
const api = window.planetaryPage = {refresh, search, loadResult, strength: () => S, stlParts, exportStl, designData, drive, setLock, pose};
try {
  if (!(window.THREE && THREE.OrbitControls)) throw new Error("no library");
  initModel(); initScene(); build(); resize(); requestAnimationFrame(t => { last = t; loop(t); });
} catch (e) {
  renderer = null;
  const l = $("loading");
  if (l) l.textContent = "The 3D view could not start in this browser. The checks and search below still work.";
}
return api;
}

function mountIn(host) {
  const shadow = host.shadowRoot || host.attachShadow({mode: "open"});
  const markup = root.gbox.planetaryMarkup;
  shadow.innerHTML = "<style>" + markup.css + "</style>" + markup.html;
  return mount(shadow);
}

root.gbox = root.gbox || {};
root.gbox.planetaryPage = {mount, mountIn};
if (typeof module !== "undefined") module.exports = root.gbox.planetaryPage;
})(typeof window !== "undefined" ? window : globalThis);
