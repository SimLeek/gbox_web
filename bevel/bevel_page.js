/* Bevel only: the bevel designer's page logic, wired to its own fields (bevel_markup.js).
 * Everything it computes or draws with is shared (lib/units.js, materials.js,
 * input_shaft.js, screws.js, designer_kit.js, report.js, stl.js) or bevel/: the gears
 * (bevel_calc.js), the box (bevel_housing.js) and their solids (bevel_solids.js).
 * mount(page) wires it to the markup already in page (a shadow root, or a stand-in in the
 * node tests) and returns its API (the same object as window.bevelPage). mountIn(host)
 * puts the markup in host's shadow root and mounts it there. Needs three.js
 * (OrbitControls, STLExporter, STLLoader), fflate, clipper-lib and the lib/ and bevel/
 * scripts loaded first. */
(function (root) {
function mount(page) {
const TAU = Math.PI * 2, BL = 0.1;
const G = window.gbox, UN = G.units, MA = G.materials, BV = G.bevel, BH = G.bevelHousing, BS = G.bevelSolids, K = G.designerKit, IS = G.inputShaft, SC = G.screws, SL = G.sleeve;
const $ = id => page.getElementById(id);
const showPageError = text => { const bar = $("pageerr"); bar.hidden = false; bar.textContent = "Page error: " + text + ". The numbers below may be stale."; };
if (typeof window.addEventListener === "function") window.addEventListener("error", e => showPageError(e.message || String(e.error)));
const NAMES = BV.NAMES;
const fx = v => String(+v.toFixed(2));

/* ---------- fields: units, locks ---------- */
const KIND = {dmi: "length", dmo: "length", tin: "torque", tout: "torque", m: "length", h: "length", t: "length", tsf: "plain", ks: "plain", kse: "length", tool: "length", rpm: "speed", mu: "plain",
              amb: "temp", hcool: "plain", xs: "plain", sa: "angle", shsi: "length", shso: "length", shli: "length", shlo: "length", tgt: "plain", drv: "length", pwd: "length", slvt: "length", slvp: "length", slvtol: "length", slvlip: "length"};
const UNIT = {};
const LOCK = {tin: false, tout: true, m: false, h: false, t: false, dmi: false, dmo: false, shpi: false, shsi: false, shpo: false, shso: false, drv: false, slvp: false, ks: false, kse: false};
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
  $("gmat").innerHTML = Object.keys(MA.MATERIALS).map(n => opt(n, n, n === "PETG (Ultimaker)")).join("");
  $("gmat").value = "PETG (Ultimaker)";
  $("scr").innerHTML = '<option value="">auto</option>' + SC.SCREWS.map(s => opt(s.name, s.name)).join("");
  const sleeves = Object.keys(SL.SLEEVE_MATERIALS), cur = $("slvmat").value;
  $("slvmat").innerHTML = sleeves.map(n => opt(n, n + (SL.SLEEVE_MATERIALS[n].est.length ? " (est.)" : ""))).join("");
  $("slvmat").value = sleeves.includes(cur) ? cur : SL.DEFAULT_SLEEVE;
  for (const id of ["shpi", "shpo"]) $(id).innerHTML = Object.keys(IS.PROFILES).map(k => opt(k, IS.PROFILES[k].name)).join("");
  if (!$("lay").value) $("lay").value = "pair";
  if (!$("make").value) $("make").value = "print";
}
const isBox = () => $("lay").value === "box";
/* max gear diameters: each field locked keeps its own; one locked, the other follows it;
 * none locked, no limit */
function maxDiameters() {
  const vi = LOCK.dmi ? val("dmi") : undefined, vo = LOCK.dmo ? val("dmo") : undefined;
  if (!LOCK.dmi) $("dmi").value = LOCK.dmo && vo > 0 ? UN.format(vo, "length", UNIT.dmo, 4) : "";
  if (!LOCK.dmo) $("dmo").value = LOCK.dmi && vi > 0 ? UN.format(vi, "length", UNIT.dmi, 4) : "";
  const a = vi > 0 ? vi : 0, b = vo > 0 ? vo : 0;
  return {maxIn: a || b, maxOut: b || a};
}

/* ---------- read the page into the calc's inputs ---------- */
let S = null;   /* S: sized design (params, result, housing, shafts) */
function inputs() {
  const errs = [], layErrs = [], zIn = intOf("zi"), zOut = intOf("zo"), angle = val("sa"), box = isBox();
  if (!(zIn >= 5) || !(zOut >= 5)) errs.push("Each gear needs 5 teeth or more.");
  if (!(angle >= BV.ANGLE_MIN && angle <= BV.ANGLE_MAX)) layErrs.push("Shaft angle: " + BV.ANGLE_MIN + " to " + BV.ANGLE_MAX + " deg.");
  else if (zIn >= 5 && zOut >= 5) {
    const [d1, d2] = BV.coneAngles(zIn, zOut, angle);
    if (d2 / BV.DEG > BV.DELTA_MAX) layErrs.push("Output cone angle " + fx(d2 / BV.DEG) + " deg, over " + BV.DELTA_MAX + ": a crown gear (later). A smaller angle or ratio.");
    if (d1 / BV.DEG > BV.DELTA_MAX) layErrs.push("Input cone angle " + fx(d1 / BV.DEG) + " deg, over " + BV.DELTA_MAX + ": a smaller angle.");
  }
  if (box && !BV.isBoxAngle(angle)) layErrs.push("Box needs 90 deg: its four cones only close the loop at 90.");
  const pul = $("pul").checked, wire = pul ? val("pwd") : 1;
  if (pul && !(wire > 0)) layErrs.push("Wire: over 0 mm.");
  /* output sleeve */
  const slv = $("slv").checked, slvErrs = [];
  $("slvrow").hidden = !slv;
  let sleeve = null;
  if (slv) {
    const st = val("slvt"), sp = LOCK.slvp ? val("slvp") : 0, stol = val("slvtol"), lip = val("slvlip");
    if (!(st > 0)) slvErrs.push("Sleeve: over 0 mm.");
    if (!(sp >= 0) || !(stol >= 0) || !(lip >= 0 || lip === undefined)) slvErrs.push("Preload, print error and lip: 0 mm or more.");
    if (!slvErrs.length) sleeve = {mat: SL.resolveSleeve($("slvmat").value), t: st, preload: sp > 0 ? sp : 0, tol: stol, lip: lip > 0 ? lip : 0};
  }
  bar("slverr", slvErrs);
  bar("designerr", errs); bar("layerr", layErrs);
  $("ksbox").hidden = !box;
  $("pulrow").hidden = !pul; $("pulf").hidden = !pul; $("pofl").hidden = box;
  const gearMat = MA.resolve($("gmat").value), rpm = val("rpm"), mu = $("oil").checked && !String($("mu").value).trim() ? 0.04 : val("mu");
  const tool = val("tool"), method = $("make").value, md = maxDiameters();
  const p = {zIn, zOut, angle, box, m: val("m") || 1, b: val("h") || 6, t: val("t") || 2, target: val("tsf") || 1.5, loadShare: LOCK.ks ? val("ks") : null, loopError: LOCK.kse ? val("kse") : null,
             nearTip: $("tip").checked, gearMat, rpm: rpm > 0 ? rpm : 0, mu: mu > 0 ? mu : 0, ambient: Number.isFinite(val("amb")) ? val("amb") : 25, heatLimit: gearMat.heat,
             housingH: val("hcool") > 0 ? val("hcool") : 0, make: {method, tool: tool > 0 ? tool : 0}, smallestWall: 0, maxIn: md.maxIn, maxOut: md.maxOut,
             shaftIn: {kind: LOCK.shpi ? $("shpi").value : null, size: LOCK.shsi ? val("shsi") : null},
             shaftOut: {kind: LOCK.shpo ? $("shpo").value : null, size: LOCK.shso ? val("shso") : null},
             sleeve,
             pulley: pul ? {top: $("pot").checked, bottom: $("pob").checked, front: !box && $("pof").checked, bearing: $("pfar").checked, wire: wire > 0 ? wire : 1, tie: $("ptie").checked} : null};
  if (LOCK.tout) p.Tout = val("tout", true); else p.Tin = val("tin", true);
  return {p, ok: !errs.length && !layErrs.length && !slvErrs.length && (p.Tout > 0 || p.Tin > 0)};
}

/* ---------- size, shift, box ---------- */
function sizeDesign() {
  const {p, ok} = inputs();
  if (!ok) { S = null; return; }
  const yieldPa = p.gearMat.bendAllow / MA.BEND_OF_YIELD;
  p.shafts = BV.shaftsFor(p, yieldPa);
  /* unlocked module, face, wall and (with Best shift) shift settle to the most efficient
   * design that passes, within 0.5%, then the smallest box (bevel_calc.js autoDesign) */
  p.autoShift = $("xbest").checked;
  p.x1 = p.autoShift ? 0 : val("xs") || 0;
  const choice = {screw: $("scr").value || null, insert: $("ins").checked, driver: LOCK.drv ? val("drv") : null};
  let q = null, a = null, H = null, wall = null;
  for (let i = 0; i < 4; i++) {
    let moved = false;
    /* first pass: the shafts sized with the gears (a bigger shaft can beat bigger gears);
     * later passes keep those shafts as minimums */
    const pi = wall ? Object.assign({}, p, {t: wall}) : p, lock = {m: LOCK.m, b: LOCK.h, t: LOCK.t || !!wall};
    const s = i === 0 ? BV.designWithShafts(pi, lock, p.target, yieldPa) : BV.autoDesign(pi, lock, p.target);
    q = s.params; a = s.result;
    if (i === 0) { p.shaftIn = q.shaftIn; p.shaftOut = q.shaftOut; p.shafts = q.shafts; }
    /* shafts again for the torques the sized design really takes */
    const shafts = BV.shaftsFor(Object.assign({}, q, {Tin: a.torqueIn, Tout: a.torqueOut}), yieldPa);
    if (shafts.a.size !== q.shafts.a.size || shafts.b.size !== q.shafts.b.size || shafts.a.kind !== q.shafts.a.kind || shafts.b.kind !== q.shafts.b.kind) {
      q = Object.assign({}, q, {shafts}); p.shafts = shafts; a = BV.analyse(q); moved = true;
    }
    /* at this wall and module, any unlocked shaft whose own checks (hub bearing, the
     * wire's bend) still fail grows to the smallest that passes, and stays at least that */
    const grow = BV.growShafts(q, yieldPa);
    if (grow.a || grow.b) {
      if (grow.a) p.shaftIn = Object.assign({}, p.shaftIn, {min: grow.a});
      if (grow.b) p.shaftOut = Object.assign({}, p.shaftOut, {min: grow.b});
      q = Object.assign({}, q, {shaftIn: p.shaftIn, shaftOut: p.shaftOut});
      q.shafts = BV.shaftsFor(Object.assign({}, q, {Tin: a.torqueIn, Tout: a.torqueOut}), yieldPa); p.shafts = q.shafts; a = BV.analyse(q); moved = true;
    }
    /* the box screws; the walls thicken to hold them and their driver holes, and the
     * gears are sized again at that wall (it moves the bearings a little) */
    H = BH.design(a.layout, a.Fsep, q.target, yieldPa, choice);
    /* new shafts can tip a check under the target: size the gears again round them */
    const settled = !moved || BV.minSf(a, BV.sizeGate) >= q.target - 1e-9;
    if ((LOCK.t || H.screws.wallNeeded <= q.t + 1e-9) && settled) break;
    if (!LOCK.t && H.screws.wallNeeded > q.t + 1e-9) wall = Math.ceil(100 * H.screws.wallNeeded - 1e-9) / 100;
  }
  if (!LOCK.drv) show("drv", H.screws.driver);
  show("xs", q.x1); $("xo").value = fx(-q.x1);
  if (!LOCK.h) show("h", q.b);
  if (!LOCK.m) show("m", q.m);
  if (!LOCK.t) show("t", q.t);
  if (q.box && !LOCK.ks) show("ks", a.Ks);
  if (q.box && !LOCK.kse) show("kse", a.share.loopError);
  if (a.sleeve && !LOCK.slvp) show("slvp", a.sleeve.preload);
  if (LOCK.tout) show("tin", a.torqueIn); else show("tout", a.torqueOut);
  for (const [k, sh] of [["i", q.shafts.a], ["o", q.shafts.b]]) {
    if (!LOCK["shp" + k]) $("shp" + k).value = sh.kind;
    if (!LOCK["shs" + k]) $("shs" + k).value = fx(sh.size);
  }
  S = {params: q, result: a, housing: H, shafts: q.shafts};
}

/* ---------- checks and strength lists ---------- */
const cls = sf => ({red: "bad", yellow: "mid", ok: "good"})[MA.rate(sf)];
const deg = r => fx(r / BV.DEG) + "&deg;";
function renderChecks() {
  const ul = $("checks");
  if (!S) { ul.innerHTML = "<li><span>Needs valid teeth, angle and torque.</span><span></span></li>"; $("bigratio").textContent = "none"; return; }
  const q = S.params, a = S.result, gA = a.gears.a, gB = a.gears.b, mm = v => UN.format(v, "length", UNIT.m, 4);
  $("bigratio").textContent = K.fmtRatio(1 / a.ratio, 6);
  const ok = (good, text) => '<span class="' + (good ? "good" : "bad") + '">' + text + "</span>";
  const rows = [
    ["Ratio, input turns : output turns", K.fmtRatio(1 / a.ratio, 7)],
    ["Cone angles in / out", deg(gA.delta) + " / " + deg(gB.delta)],
    ["Cone distance, face max", mm(gA.R) + ", " + mm(gA.R * BV.FACE_MAX)],
    ['<span class="tip" title="z / cos(cone angle): the spur gears the teeth are rated as">Virtual teeth in / out</span>', fx(gA.zv) + " / " + fx(gB.zv)],
    ["Shifts in / out", fx(gA.x) + " / " + fx(gB.x) + " modules"],
    ['<span class="tip" title="Every loss counted: teeth, hub bearings, thrust faces, air">Efficiency</span>', UN.fmt(100 * a.eff.forward, 3) + "%"],
    ["Teeth alone", UN.fmt(100 * a.meshEff, 4) + "%"]
  ];
  if (q.box) rows.push(["Box: four meshes line up", ok(a.phases.ok, a.phases.ok ? "yes" : "no")]);
  for (const h of a.heat) rows.push([h.gear + " tooth root", UN.fmt(h.temp, 3) + " &deg;C"]);
  ul.innerHTML = rows.map(([l, v]) => "<li><span>" + l + "</span><span>" + v + "</span></li>").join("") +
    a.flags.map(f => '<li><span class="bad">' + f.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</span><span></span></li>").join("");
}
function renderStrength() {
  const ul = $("strength"), sizeErrs = [], holeErrs = [];
  if (S) {
    const tg = S.params.target, bad = S.result.checks.filter(c => c.sf < tg * (1 - 1e-9)).sort((u, w) => u.sf - w.sf), q = S.params, a = S.result;
    if (q.maxIn > 0 && a.diameterIn > q.maxIn + 1e-3) sizeErrs.push("Input gear " + fx(a.diameterIn) + " mm across, over the " + fx(q.maxIn) + " mm max.");
    if (q.maxOut > 0 && a.diameterOut > q.maxOut + 1e-3) sizeErrs.push("Output gear " + fx(a.diameterOut) + " mm across, over the " + fx(q.maxOut) + " mm max.");
    if (q.b > BV.FACE_MAX * a.gears.a.R * (1 + 1e-9)) sizeErrs.push("Face " + fx(q.b) + " mm is over cone distance / 3 (" + fx(BV.FACE_MAX * a.gears.a.R) + " mm): unlock it or lock a bigger module.");
    if (bad.length) sizeErrs.push("Fails at this size: " + bad[0].name + ", SF " + UN.fmt(bad[0].sf, 3) + " (target " + UN.fmt(tg, 3) + ")" + (bad.length > 1 ? ", and " + (bad.length - 1) + " more under target." : "."));
    holeErrs.push(...S.housing.problems);
    for (const k of ["a", "b"]) if (S.shafts[k]) holeErrs.push(...S.shafts[k].problems);
    /* the tie hole is the shaft's: its red bar too */
    holeErrs.push(...a.flags.filter(f => /^Tie hole/.test(f)));
  }
  bar("sizeerr", sizeErrs); bar("holeerr", holeErrs);
  if (S) bar("slverr", S.result.sleeve ? S.result.sleeve.problems : []);
  const notes = S ? S.housing.notes : [];
  $("holenote").hidden = !notes.length; $("holenote").textContent = notes.join(" ");
  if (!S) { ul.innerHTML = "<li><span>Needs valid teeth, angle and torque.</span><span></span></li>"; return; }
  const a = S.result, q = S.params, tgt = q.target, H = S.housing, Nm = v => UN.format(Math.abs(v), "torque", UNIT.tout || UNIT.tin, 4), mm = v => UN.format(v, "length", UNIT.m, 4);
  const barHtml = sf => { const used = 1 / sf; return '<span class="bar"><i class="' + cls(sf) + '" style="width:' + Math.min(100, 100 * used).toFixed(1) + '%"></i><b style="left:' + Math.min(99, 100 / tgt).toFixed(1) + '%"></b></span>'; };
  const sz = a.size, sc = H.screws;
  const rows = [
    ["Torque in / out", Nm(a.torqueIn) + " / " + Nm(a.torqueOut)],
    ["Module, face, wall", mm(q.m) + ", " + mm(q.b) + ", " + mm(q.t)],
    ["Gear &#x2300; in / out", mm(a.diameterIn) + " / " + mm(a.diameterOut)],
    ["Box size", fx(sz.width) + " x " + fx(sz.depth) + " x " + fx(sz.height) + " mm"],
    ["Shafts in / out", S.shafts.a.name + " " + mm(S.shafts.a.size) + " / " + S.shafts.b.name + " " + mm(S.shafts.b.size)],
    ["Box screws", sc.n + " x " + sc.s.name + (sc.length ? " x " + sc.length + " mm" : "") + ", driver &#x2300; " + fx(sc.driver) + " mm, SF " + UN.fmt(sc.sf, 3)]
  ];
  const sv = a.sleeve;
  if (sv) {
    const est = sv.mat.est.filter(k => k !== "K" && k !== "strainLim");
    rows.push(['<span class="tip" title="Elastomer shell on the output\'s teeth, squeezed on both flanks: no play there until one flank lifts off. Hysteresis: (1 - rebound) of each squeeze turns to heat">Output sleeve</span>',
      sv.mat.name + ", " + mm(sv.t) + ", preload " + UN.fmt(sv.preload, 2) + " mm" + (sv.auto ? " (auto)" : "") + (sv.lip ? ", lip " + mm(sv.lip) : ", no lip") +
      "<br><small>core bends x" + UN.fmt(sv.core.factor, 3) + "; hysteresis " + UN.fmt(sv.hysW, 3) + " W, rubbing " + UN.fmt(sv.dragW, 3) + " W" +
      (est.length ? '<br><span class="mid">estimated: ' + est.join(", ") + "</span>" : "") + "</small>"]);
  }
  const pu = a.pulley;
  if (pu && pu.wire) {
    rows.push(['<span class="tip" title="Shaft length free for the wire, between the guard walls">Pulley room</span>', mm(pu.room.length) + " long, " + (pu.far.bearing ? "far end in " + (pu.far.kind === "idler" ? "idler d" : "a far boss") : "far end free")]);
    rows.push(["Wire pull", UN.fmt(pu.wire.F, 4) + " N"]);
    /* the pull and this speed are what a joint's line takes in (the joint page's lines; the
     * link between the pages is a TODO) */
    rows.push(['<span class="tip" title="At the motor speed: output turns x 2 pi x (shaft radius + wire / 2). With the pull, a joint line\'s pull and speed">Wire speed</span>',
      UN.format(q.rpm / a.ratio / 60 * 2 * Math.PI * pu.wire.r, "velocity", undefined, 4)]);
    rows.push(['<span class="tip" title="Across the shaft, from its outer end. Cut: in the STL. Not cut: drill it">Tie hole</span>', "&#x2300; " + fx(pu.tie) + " mm at " + mm(tieFromEnd()) + ", " + (pu.cut ? "cut" : "drill")]);
  }
  ul.innerHTML = rows.map(([l, v]) => "<li><span>" + l + "</span><span>" + v + "</span></li>").join("") +
    a.checks.map(c => '<li><span>' + c.name + barHtml(c.sf) + "</span><span class=\"" + cls(c.sf) + '">SF ' + UN.fmt(c.sf, 3) + "</span></li>").join("");
}

/* ---------- 3D model ---------- */
let renderer = null, scene = null, camera = null, controls = null, mats = {}, parts = {}, theta = 0, playing = false, last = 0, D = null;
const GROUPS = [["gears", "Gears"], ["shafts", "Shafts"], ["wire", "Wire"], ["top", "Top half"], ["bottom", "Bottom half"], ["screws", "Screws"]];
const SHOW = {};
function initModel() {
  scene = new THREE.Scene();
  const mk = (c, extra) => new THREE.MeshStandardMaterial(Object.assign({color: c, metalness: 0.25, roughness: 0.55}, extra || {}));
  mats = {a: mk(0xe2a400), b: mk(0xf4f6f8), c: mk(0xc9a227), d: mk(0xdfe3e7), top: mk(0x8c97a3, {transparent: true}), bottom: mk(0x5b6b7c, {transparent: true}),
          shell: mk(0xe06aa0, {transparent: true, opacity: 0.7, roughness: 0.8, metalness: 0}), shaft: mk(0x9aa3ab, {metalness: 0.6}), screw: mk(0x30353b, {metalness: 0.6, roughness: 0.4}), wire: mk(0x7c3aed)};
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
/* the bore of gear k: the shaft's hole, or for an idler a round hole the size of its
 * mate's shaft (a pin, if one is wanted) */
function boreOf(k) {
  const sh = S.shafts[k === "c" ? "a" : k === "d" ? "b" : k], pu = S.result.pulley;
  if (k === "d" && pu && pu.far.kind === "idler") return pu.far.bore;
  return k === "a" || k === "b" ? IS.hole(sh, 0) : sh.rOut;
}
/* the output shaft: from its far end (pulley) or the output gear's front face, to its
 * length past the hub; and where the tie hole sits, from the shaft's outer end */
function outShaftSpan() {
  const g = S.result.gears.b, B = S.result.layout.bosses[NAMES.b], len = val("shlo"), pu = S.result.pulley;
  return [pu && pu.room.ok ? pu.room.shaftEnd : g.hFront, B.hubEnd + (len > 0 ? len : 10)];
}
const tieFromEnd = () => outShaftSpan()[1] - S.result.pulley.wire.sw;
function build() {
  if (!scene || !S) return;
  for (const k in parts) { const o = parts[k]; if (o && o.removeFromParent) o.removeFromParent(); }
  parts = {gearList: {}};
  const q = S.params, a = S.result, H = S.housing, P = a.layout;
  parts.gears = new THREE.Group(); parts.shafts = new THREE.Group();
  for (const k of Object.keys(a.gears)) {
    const g = a.gears[k], B = P.bosses[NAMES[k]], F = BH.frameOf(g.u);
    const holder = new THREE.Group(), spin = new THREE.Group(), shaftHolder = new THREE.Group(), shaftSpin = new THREE.Group();
    holder.quaternion.setFromRotationMatrix(BS.basisOf(F)); shaftHolder.quaternion.copy(holder.quaternion);
    let gearM, shellM = null;
    if (k === "b" && a.sleeve) {
      /* the shell as printed, free: grown by its squeeze on each flank */
      const R = BS.sleevedRings(g, q.make, BL * q.m - 2 * a.sleeve.preload / Math.cos(20 * Math.PI / 180), a.sleeve, boreOf(k), B.rh, B.hubEnd);
      gearM = BS.ringsMesh(R.core, mats[k]); shellM = BS.ringsMesh(R.shell, mats.shell);
      spin.add(shellM);
    } else gearM = BS.gearMesh(g, q.make, BL * q.m, boreOf(k), B.rh, B.hubEnd, mats[k]);
    spin.add(gearM); holder.add(spin); parts.gears.add(holder);
    let shaftM = null;
    if (k === "a" || k === "b") {
      const sh = S.shafts[k], len = val("shli"), [h0, h1] = k === "b" ? outShaftSpan() : [g.hFront, B.hubEnd + (len > 0 ? len : 10)];
      const tied = k === "b" && a.pulley && a.pulley.wire && a.pulley.cut ? a.pulley : null;
      shaftM = BS.shaftMesh(sh.outline, h0, h1, mats.shaft, tied ? {at: tied.wire.sw, d: tied.tie} : null);
      shaftSpin.add(shaftM); shaftHolder.add(shaftSpin); parts.shafts.add(shaftHolder);
    }
    parts.gearList[k] = {spin, shaftSpin, gear: gearM, shell: shellM, shaft: shaftM};
  }
  /* the wire: from the pulley out through each opening (not exported) */
  parts.wire = new THREE.Group();
  const pu = a.pulley;
  if (pu && pu.wire) {
    const ub = a.gears.b.u, sw = pu.wire.sw, r = pu.wire.r, reach = Math.max(a.size.width, a.size.depth, a.size.height);
    for (const o of pu.room.openings) {
      const d = new THREE.Vector3(...o.dir), across = new THREE.Vector3(...ub).cross(d).normalize();
      const start = new THREE.Vector3(...ub).multiplyScalar(sw).addScaledVector(across, r), len = reach;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(pu.wire.d / 2, pu.wire.d / 2, len, 8), mats.wire);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); m.position.copy(start).addScaledVector(d, len / 2);
      parts.wire.add(m);
    }
  }
  parts.top = BS.housingHalf(H, 1, mats.top);
  parts.bottom = BS.housingHalf(H, -1, mats.bottom);
  parts.screws = BS.screwMeshes(H, mats.screw);
  for (const k of ["gears", "shafts", "wire", "top", "bottom", "screws"]) scene.add(parts[k]);
  D = {q, a};
  const span = Math.max(a.size.width, a.size.depth, a.size.height);
  if (camera && !camera.userData.placed) { camera.position.set(0.9 * span, -1.6 * span, 1.0 * span); controls.target.set(0, 0, 0); camera.userData.placed = true; }
  applyShow(); update();
}
function applyShow() { for (const [k] of GROUPS) if (parts[k]) parts[k].visible = SHOW[k] !== false; }
function showBoxes() {
  $("showparts").innerHTML = GROUPS.map(([k, n]) => '<label><input type="checkbox" data-show="' + k + '"' + (SHOW[k] === false ? "" : " checked") + "> " + n + "</label>").join("");
  for (const c of $("showparts").querySelectorAll("input")) c.addEventListener("change", () => { SHOW[c.dataset.show] = c.checked; applyShow(); });
}
/* each gear's turn at input angle theta (rad): its tooth phase plus its speed x theta
 * (bevel_calc.js phases), and the pull apart */
function update() {
  if (!D || !parts.gearList) return;
  const ph = D.a.phases, ex = +($("expl").value || 0) * D.a.size.height * 0.8, fade = 1 - +($("fade").value || 0);
  for (const k of Object.keys(parts.gearList)) {
    const t = ph.psi[k] + ph.spin[k] * theta, e = parts.gearList[k];
    e.spin.rotation.z = t; e.shaftSpin.rotation.z = t;
  }
  parts.top.position.y = ex; parts.bottom.position.y = -ex; parts.screws.position.y = 1.4 * ex;
  mats.top.opacity = fade; mats.bottom.opacity = fade;
  $("hud").textContent = "Input " + fx(theta * 180 / Math.PI) + " deg, output " + fx(ph.spin.b * theta * 180 / Math.PI) + " deg";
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
  const tgt = val("tgt");
  if (!(tgt > 0)) { bar("searcherr", ["Type a target ratio above 0, like 2."]); return []; }
  bar("searcherr", []);
  const method = $("make").value, tool = val("tool") > 0 ? val("tool") : 0, md = maxDiameters(), angle = val("sa") || 90;
  LAST = BV.search({target: tgt, angle, box: isBox(), lo: intOf("lo"), hi: intOf("hi"), zIn: intOf("fs") || 0, w: +$("wt").value, mu: val("mu") || 0.04, count: intOf("cnt") || 10,
                    make: {method, tool}, maxIn: md.maxIn, maxOut: md.maxOut});
  $("res").innerHTML = '<option value="">' + (LAST.length ? "Pick 1 of " + LAST.length : "None") + "</option>" +
    LAST.map((b, i) => '<option value="' + i + '">' + K.fmtRatio(1 / b.ratio, 7) + ", " + UN.fmt(100 * b.off, 3) + "% off, " + b.zIn + "-" + b.zOut + ", " + (100 * b.eff).toFixed(1) + "% eff" +
      (b.dOut > 0 ? ", &ge;" + fx(b.dIn) + " / " + fx(b.dOut) + " mm" : "") + "</option>").join("");
  const toolName = fx(tool) + " mm " + (method === "print" ? "nozzle" : "end mill");
  $("msg").textContent = LAST.length ? "" : isBox() && !BV.isBoxAngle(angle) ? "Box needs 90 deg." :
    LAST.tooBig ? "None fit the max diameters with a " + toolName + ". Raise them or use a smaller tool." : "Nothing found: widen the teeth range.";
  return LAST;
}
function loadResult(i) {
  const b = LAST[i]; if (!b) return;
  $("zi").value = String(b.zIn); $("zo").value = String(b.zOut);
  refresh();
}

/* ---------- STL zip ---------- */
function stlParts() {
  if (!S) throw new Error("STL files need a valid design.");
  if (!scene) throw new Error("The 3D library did not load, so there are no part shapes to export.");
  if (!parts.gearList) build();
  const keep = {theta, expl: $("expl").value};
  theta = 0; $("expl").value = "0"; update(); scene.updateMatrixWorld(true);
  const gearName = $("gmat").value, folder = MA.MATERIALS[gearName] && MA.MATERIALS[gearName].cnc ? "metal" : $("make").value === "cnc" ? "milled_plastic" : "printed";
  const list = [], meshes = objs => { const out = []; for (const o of objs) if (o) o.traverse(c => { if (c.isMesh && c.material !== mats.screw) out.push(c); }); return out; };
  const add = (file, material, objs, f) => { const m = meshes(objs); if (m.length) list.push({file, folder: f || folder, material, meshes: m}); };
  const files = {a: "input_gear", b: "output_gear", c: "idler_c", d: "idler_d"};
  for (const k of Object.keys(parts.gearList)) add(files[k], gearName, [parts.gearList[k].gear]);
  if (parts.gearList.b.shell) { const sm = S.result.sleeve.mat; add("output_sleeve", sm.name, [parts.gearList.b.shell], sm.cast ? "cast" : "printed"); }
  add("box_top", gearName, [parts.top]);
  add("box_bottom", gearName, [parts.bottom]);
  if (parts.gearList.a.shaft) add("shaft_in", "Steel", [parts.gearList.a.shaft], "metal");
  if (parts.gearList.b.shaft) add("shaft_out", "Steel", [parts.gearList.b.shaft], "metal");
  K.partsToStl(list, G.stl.check);
  theta = keep.theta; $("expl").value = keep.expl; update();
  return list;
}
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
  const errors = ["pageerr", "layerr", "designerr", "sizeerr", "holeerr"].filter(i => !$(i).hidden).map(i => $(i).textContent.trim());
  return {kind: "Bevel", title: S ? S.params.zIn + "-" + S.params.zOut + (S.params.box ? " box" : "") + " at " + fx(S.params.angle) + " deg" : "", exported: new Date().toISOString(),
          ratio: $("bigratio").textContent, fields, checks: $("checks").innerHTML, strength: $("strength").innerHTML, errors, saved: savedState()};
}
/* bevel only: its own part order */
function assemblyHtml() {
  const box = S && S.params.box, pu = S && S.result.pulley && S.result.pulley.wire ? S.result.pulley : null;
  const steps = ["Press the input shaft into the input gear's hub and the output shaft into the output gear's hub, flat or flats lined up with the hole."];
  if (pu) {
    steps[0] = "Press the input shaft into the input gear's hub. Push the output shaft through the output gear's hub from the back, flats lined up, until " + fx(outShaftSpan()[1] - S.result.layout.bosses[NAMES.b].hubEnd) + " mm stands out past the hub.";
    if (!pu.cut) steps.unshift("Drill the output shaft across: a " + fx(pu.tie) + " mm hole, " + fx(tieFromEnd()) + " mm from its outer end, for the wire.");
  }
  if (box && !pu) steps.push("Put a pin through each idler's hole if you want one; each idler turns on its own hub in its boss either way.");
  if (box && pu) steps.push("Idler c may take a pin in its hole. Idler d's hole takes the output shaft's far end.");
  const sv = S && S.result.sleeve;
  if (sv) steps.push("Stretch the sleeve over the output gear's teeth" + (sv.lip ? ", its lip into the recess on the back face" : ", glued or printed on (no lip)") + ".");
  steps.push("Lay the bottom half on its outer face and set each gear's hub in its half bore, teeth meshed, back faces on the boss ends" + (pu ? ", the output shaft through the guard walls" + (pu.far.kind === "boss" ? " and into the far boss" : "") : "") + ".");
  if (pu) steps.push("Tie the wire through the tie hole, wrap it on the shaft and lead it out through the " + pu.room.openings.map(o => o.side).join(" or ") + " opening.");
  steps.push("Oil the teeth and the hubs.");
  steps.push("Close the top half over them. Put a screw down each corner's driver hole and screw the halves together; set any heat-set inserts in the bottom half's holes first.");
  steps.push("Turn the input shaft by hand: it should turn smoothly all the way round.");
  return "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Bevel assembly</title></head><body><h1>Bevel " + (box ? "box" : "pair") + " assembly</h1><ol>" +
    steps.map(s => "<li>" + s + "</li>").join("") + "</ol></body></html>\n";
}
function exportStl() {
  const err = $("stlerr"), msg = $("stlmsg");
  err.hidden = true; msg.textContent = "";
  try {
    if (!window.fflate) throw new Error("The zip library (fflate) did not load. Reload the page.");
    const list = stlParts(), text = fflate.strToU8, files = K.partFiles(list, text), title = S.params.zIn + "-" + S.params.zOut + (S.params.box ? "_box" : "");
    files["assembly.html"] = text(assemblyHtml());
    const design = G.report.report(designData());
    files["design/design.json"] = text(design.json); files["design/design.html"] = text(design.html);
    const bad = list.filter(p => !p.check.closed || p.check.volume <= 0);
    if (typeof document !== "undefined" && document.createElement && typeof Blob !== "undefined") {
      const blob = new Blob([fflate.zipSync(files)], {type: "application/zip"}), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "bevel_" + title + ".zip";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    msg.textContent = list.length + " parts, " + (bad.length ? bad.length + " open" : "all closed");
    if (bad.length) { err.hidden = false; err.textContent = "Not closed solids: " + bad.map(p => p.file).join(", ") + ". A slicer may repair them; check before printing."; }
    return {list, files};
  } catch (e) { err.hidden = false; err.textContent = "STL export failed: " + e.message; return null; }
}

/* ---------- save, restore, refresh ---------- */
const INPUTS = ["tgt", "dmi", "dmo", "lo", "hi", "fs", "cnt", "wt", "sa", "lay", "tin", "tout", "m", "h", "t", "tsf", "ks", "make", "tool", "rpm", "mu", "oil", "amb", "hcool",
                "gmat", "tip", "zi", "zo", "xs", "xbest", "scr", "drv", "ins", "shpi", "shsi", "shli", "shpo", "shso", "shlo", "pul", "pfar", "pwd", "pot", "pob", "pof", "ptie", "slv", "slvmat", "slvt", "slvp", "slvtol", "slvlip", "kse", "spd"];
function savedState() { const o = {}; for (const i of INPUTS) o[i] = $(i).type === "checkbox" ? $(i).checked : $(i).value; o.locks = LOCK; o.units = UNIT; return o; }
function save() { try { localStorage.setItem("bevel", JSON.stringify(savedState())); } catch (e) { /* storage off */ } }
function restore() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem("bevel") || "null"); } catch (e) { o = null; }
  if (!o) return;
  for (const i of INPUTS) if (i in o) { if ($(i).type === "checkbox") $(i).checked = !!o[i]; else $(i).value = o[i]; }
  if (o.locks) for (const f in LOCK) if (f in o.locks) setLock(f, !!o.locks[f]);
  if (o.units) Object.assign(UNIT, o.units);
}
function refresh() {
  try { sizeDesign(); } catch (e) { S = null; showPageError(String(e.message || e)); }
  renderChecks(); renderStrength();
  if (scene) build();
  save();
}

/* ---------- wiring ---------- */
fillSelects(); restore(); showBoxes();
for (const b of page.querySelectorAll ? Array.from(page.querySelectorAll("button.lock")) : []) b.addEventListener("click", () => { setLock(b.dataset.f, !LOCK[b.dataset.f]); refresh(); });
const SEARCH_ONLY = ["tgt", "lo", "hi", "fs", "cnt", "wt", "spd"];
for (const id of INPUTS) if ($(id) && !SEARCH_ONLY.includes(id)) $(id).addEventListener("change", () => {
  if (id === "dmi" || id === "dmo") setLock(id, !!String($(id).value).trim());
  else if (id in LOCK && !LOCK[id]) setLock(id, true);
  if (id === "oil") $("mu").value = $("oil").checked ? "0.04" : "0.3";
  if (id === "xs") $("xbest").checked = false;
  /* the box only closes at 90 deg, so picking it sets 90 */
  if (id === "lay" && isBox() && !BV.isBoxAngle(val("sa"))) $("sa").value = "90";
  refresh();
  if (id === "dmi" || id === "dmo") search();
});
$("sform").addEventListener("submit", search);
$("res").addEventListener("change", () => { if ($("res").value !== "") loadResult(+$("res").value); });
$("play").addEventListener("click", () => { playing = !playing; $("play").textContent = playing ? "Pause" : "Play"; });
$("reset").addEventListener("click", () => { theta = 0; $("ang").value = "0"; update(); });
$("ang").addEventListener("input", () => { theta = +$("ang").value * Math.PI / 180; update(); });
$("expl").addEventListener("input", update); $("fade").addEventListener("input", update);
$("stl").addEventListener("click", exportStl);
refresh();
/* for tests: each gear's turn (rad) at an input angle (degrees) */
function pose(degIn) {
  theta = degIn * Math.PI / 180; update();
  const out = {};
  for (const k of Object.keys(parts.gearList || {})) out[k] = parts.gearList[k].spin.rotation.z;
  return out;
}
const api = window.bevelPage = {refresh, search, loadResult, strength: () => S, stlParts, exportStl, designData, setLock, pose, maxDiameters};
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
  const markup = root.gbox.bevelMarkup;
  shadow.innerHTML = "<style>" + markup.css + "</style>" + markup.html;
  return mount(shadow);
}

root.gbox = root.gbox || {};
root.gbox.bevelPage = {mount, mountIn};
if (typeof module !== "undefined") module.exports = root.gbox.bevelPage;
})(typeof window !== "undefined" ? window : globalThis);
