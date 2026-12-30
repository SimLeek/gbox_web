/* Joint only: the oval joint designer's page logic, wired to its own fields
 * (joint_markup.js). The math is joint_calc.js; the parts are joint_solids.js, built with
 * lib/kernel.js (manifold-3d, loaded on first use). Shared: lib/units.js, materials.js,
 * sleeve.js, screws.js, designer_kit.js, report.js, stl.js.
 * mount(page) wires it to the markup already in page (a shadow root, or a stand-in in the
 * node tests) and returns its API (the same object as window.jointPage). mountIn(host) puts
 * the markup in host's shadow root and mounts it there. Needs three.js (OrbitControls,
 * STLExporter, STLLoader), fflate and the lib/ and joint/ scripts loaded first. */
(function (root) {
function mount(page) {
const G = window.gbox, UN = G.units, MA = G.materials, SL = G.sleeve, SC = G.screws, J = G.joint, JD = G.jointCad, CAD = G.cad, K = G.designerKit;
const $ = id => page.getElementById(id);
const showPageError = text => { const bar = $("pageerr"); bar.hidden = false; bar.textContent = "Page error: " + text + ". The numbers below may be stale."; };
if (typeof window.addEventListener === "function") window.addEventListener("error", e => showPageError(e.message || String(e.error)));
/* sizing and the 3D parts run in workers with the green bar (lib/jobs.js); any change cancels them */
const JOBS = G.jobs.forPage($("busy"), showPageError);
const fx = v => String(+(+v).toFixed(2));
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/* ---------- fields: units, locks ---------- */
const KIND = {wd: "length", dp: "length", dm: "length", t: "length", rim: "length", gap: "length", tool: "length", rf: "angle", rs: "angle", capt: "length", mu: "plain", tsf: "plain",
              ld: "length", lb: "force", cd: "length", st: "percent", tmod: "pressure", tbrk: "pressure",
              lpush: "force", lpull: "force", end: "percent", bev: "length", tfu: "torque", tfd: "torque", tsu: "torque", tsd: "torque", vfu: "speed", vfd: "speed", vsu: "speed", vsd: "speed", twm: "plain", tw: "torque", slt: "length", srl: "length", sru: "length", ssp: "length", sst: "percent"};
const COLS = {angle: "angle", distance: "length", pull: "force", speed: "velocity", span: "length"};
const UNIT = {};
const INPUTS = ["wd", "dp", "dm", "t", "rim", "gap", "mat", "make", "tool", "rf", "rs", "cap", "capt", "mu", "oil", "tsf", "ld", "lb", "tmat", "cd", "st", "tmod", "tbrk", "cover", "lpush", "lpull", "twm", "tw", "hold", "slt", "srl", "sru", "ssp", "sst", "end", "bev", "tfu", "tfd", "tsu", "tsd", "vfu", "vfd", "vsu", "vsd"];
/* the four ways at centre: each its torque and speed box */
const WAY_IDS = {flexUp: ["tfu", "vfu"], flexDown: ["tfd", "vfd"], sideUp: ["tsu", "vsu"], sideDown: ["tsd", "vsd"]};
/* boxes from before, now one per way */
const RENAMED = {ltq: ["tfu", "tfd", "tsu", "tsd"], spf: ["vfu", "vfd"], sps: ["vsu", "vsd"]};
/* every input has a lock. Locked: your value, kept. Unlocked: auto (the design's, shown in its
 * box) or its default, and not kept. Setting a value locks it */
const LOCK = {};
for (const i of INPUTS) LOCK[i] = false;
/* the ones the design fills in when unlocked; the rest go back to their default */
const AUTO = new Set(["dm", "t", "rim", "tmod", "tbrk", "tw", "ssp", "sst", "cd", "slt", "ld", "end", "bev", "lpush", "lpull", "tfu", "tfd", "tsu", "tsd", "srl", "sru", "lb", "mu", "tmat"]);
const DEFAULT_VAL = {};
/* each hold's own default material: Pebax cord, or the softest silicone for a sleeve */
const HOLD_MAT = {cords: "Pebax 2533 (77A)", sleeve: "Silicone 30A (cast, Elastosil LR 3003/30)"};
const lockLook = (b, on) => { if (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); b.setAttribute("aria-label", on ? "Locked" : "Auto"); b.title = on ? "Locked" : "Auto"; b.textContent = on ? "\u{1F512}" : "\u{1F513}"; } };
function setLock(f, on) {
  LOCK[f] = on;
  lockLook(page.querySelector('button.lock[data-f="' + f + '"]'), on);
}
/* an unlocked input back to its default (an auto one is filled in by the design) */
function applyDefaults() {
  for (const i of INPUTS) {
    if (LOCK[i] || !(i in DEFAULT_VAL)) continue;
    if (i === "mu") $("mu").value = String(J.frictionOf($("cap").value, $("oil").checked));
    else if (i === "tmat") $("tmat").value = HOLD_MAT[$("hold").value === "sleeve" ? "sleeve" : "cords"];
    else if (AUTO.has(i)) continue;
    else if ($(i).type === "checkbox") $(i).checked = DEFAULT_VAL[i];
    else $(i).value = DEFAULT_VAL[i];
  }
}
/* (a number at least 0: null, from a box that doesn't read, is not) */
const ge0 = v => typeof v === "number" && v >= 0;
/* a text's value in base units; undefined if empty, null if it does not read */
function parseText(txt, kind, unitKey) {
  txt = String(txt || "").trim();
  if (!txt) return undefined;
  try {
    const r = UN.parse(txt, kind);
    if (!isFinite(r.value)) return null;
    if (r.unit) UNIT[unitKey] = UN.displayName(kind, r.unit);
    return r.value;
  } catch (e) { return null; }
}
function val(id, need) {
  const el = $(id), v = parseText(el.value, KIND[id] || "plain", id);
  el.classList.remove("badin");
  if (v === null || (v === undefined && need)) el.classList.add("badin");
  return v;
}
const show = (id, v) => { $(id).value = UN.format(v, KIND[id], UNIT[id], 4); $(id).classList.remove("badin"); };
const bar = (id, texts) => { const e = $(id), t = texts.filter(Boolean); e.hidden = !t.length; e.textContent = t.join(" "); };

/* ---------- the two lists: each row's raw texts, the source of truth ---------- */
/* direct drive by default: lines front, back and to each side; ties at the corners */
/* a row's fields each have a lock too. Unlocked: angle and anchor are the row's own default
 * (where it was added, a tie-in), distance, pull, speed and span the design's */
/* an anchor is a tie-in, sized by its loop's diameter, or a screw, by its size; each with a lock */
const LINE_F = ["angle", "distance", "pull", "speed", "anchor", "loop", "screw"], TIE_F = ["angle", "anchor", "loop", "screw", "span"];
const newLine = a => ({angle: a + " deg", distance: "", pull: "", speed: "", anchor: "tie", loop: "", screw: "", angle0: a + " deg",
  locks: {angle: false, distance: false, pull: false, speed: false, anchor: false, loop: false, screw: false}});
const newTie = a => ({angle: a + " deg", anchor: "tie", loop: "", screw: "", span: "", angle0: a + " deg", locks: {angle: false, anchor: false, loop: false, screw: false, span: false}});
/* (a size in the anchor box, from just before: a screw of that size) */
const sizeInAnchor = r => {
  if (!SC.screwNamed(r.anchor)) return r;
  return Object.assign({}, r, {anchor: "screw", screw: r.anchor, locks: Object.assign({}, r.locks, {screw: !!(r.locks && r.locks.anchor)})});
};
const DEFAULT_LINES = () => [0, 90, 180, 270].map(newLine);
const DEFAULT_TIES = () => [45, 135, 225, 315].map(newTie);
/* a row from outside (a save without locks, or the page's API): what's filled in is set */
const withLocks = (r0, fields, make) => {
  const r = sizeInAnchor(r0);
  if (r.locks) return Object.assign(make(parseFloat(r.angle0 || r.angle) || 0), r);
  const out = Object.assign(make(parseFloat(r.angle) || 0), r, {locks: {}});
  for (const f of fields) out.locks[f] = f === "anchor" ? r.anchor === "screw" : String(r[f] || "").trim() !== "";
  return out;
};
let LINES = DEFAULT_LINES(), TIES = DEFAULT_TIES();
const opt = (v, t, sel) => '<option value="' + esc(v) + '"' + (sel ? " selected" : "") + ">" + esc(t) + "</option>";
const anchorSelect = (id, v) => '<select id="' + id + '" aria-label="Anchor">' + opt("tie", "Tie-in", v !== "screw") + opt("screw", "Screw", v === "screw") + "</select>";
const screwSelect = (id, v) => '<select id="' + id + '" aria-label="Screw">' + SC.SCREWS.map(sz => opt(sz.name, sz.name, v === sz.name)).join("") + "</select>";
/* a row's anchor is a screw: set so; a sleeve's clamp unless set to a tie-in (a strap of the
 * sleeve printed in place through a U) */
const isScrew = (row, clamp) => {
  const set = row.locks && row.locks.anchor;
  return clamp ? !(set && row.anchor === "tie") : !!(set && row.anchor === "screw");
};
/* a row's anchor for the design: unlocked, a tie-in with its loop auto; a screw's size and a
 * loop's diameter each auto (the smallest that holds at your SF) unless locked */
const anchorOf = (row, clamp) => {
  const k = row.locks || {}, screw = isScrew(row, clamp), out = {anchor: screw ? "screw" : clamp ? "strap" : "tie"};
  if (screw && k.screw && SC.screwNamed(row.screw)) out.screw = row.screw;
  if (!screw && k.loop) out.loop = parseText(row.loop, "length", "ln.loop");
  return out;
};
const rowLock = (id, on) => '<button type="button" class="lock" id="' + id + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + (on ? "Locked" : "Auto") + '" title="' + (on ? "Locked" : "Auto") + '">' + (on ? "&#x1F512;" : "&#x1F513;") + "</button>";
const cell = (id, v, label, on, cls) => '<span class="lk' + (cls ? " " + cls : "") + '"><input id="' + id + '" type="text" value="' + esc(v) + '" aria-label="' + label + '" inputmode="decimal">' + rowLock(id + "L", on) + "</span>";
const anchorCell = (id, v, on, cls) => '<span class="lk' + (cls ? " " + cls : "") + '">' + anchorSelect(id, v) + rowLock(id + "L", on) + "</span>";
/* the anchor's size: a screw's, or a tie-in's loop across */
const sizeCell = (id, row, clamp) => isScrew(row, clamp) ? '<span class="lk">' + screwSelect(id, row.screw) + rowLock(id + "L", row.locks.screw) + "</span>"
  : cell(id, row.loop, "Loop", row.locks.loop);
function drawLists() {
  const sleeveMode = $("hold").value === "sleeve";
  $("lines").innerHTML = LINES.map((l, i) => '<div class="lrow">' + cell("ln" + i + "a", l.angle, "Angle", l.locks.angle) + cell("ln" + i + "y", l.distance, "Distance", l.locks.distance) +
    cell("ln" + i + "f", l.pull, "Pull", l.locks.pull) + cell("ln" + i + "v", l.speed, "Speed", l.locks.speed) + anchorCell("ln" + i + "k", l.anchor, l.locks.anchor) + sizeCell("ln" + i + "z", l, false) +
    '<button type="button" id="ln' + i + 'del" aria-label="Remove line ' + (i + 1) + '" title="Remove">&times;</button></div><div class="lout" id="ln' + i + 'out"></div>').join("");
  $("ties").innerHTML = TIES.map((t, j) => '<div class="lrow tie">' + cell("ti" + j + "a", t.angle, "Angle", t.locks.angle) + anchorCell("ti" + j + "k", isScrew(t, sleeveMode) ? "screw" : "tie", t.locks.anchor) + sizeCell("ti" + j + "z", t, sleeveMode) + cell("ti" + j + "s", t.span, "Span", t.locks.span, "spancell") +
    '<button type="button" id="ti' + j + 'del" aria-label="Remove tie ' + (j + 1) + '" title="Remove">&times;</button></div><div class="lout" id="ti' + j + 'out"></div>').join("");
  /* a value set locks its field; its lock toggles it (unlocked: back to auto or the row's default) */
  const wire = (row, id, f) => {
    const e = $(id), b = $(id + "L");
    if (e) e.addEventListener("change", () => { row[f] = e.value; row.locks[f] = true; lockLook(b, true); if (f === "anchor") drawLists(); refresh(); });
    if (b) b.addEventListener("click", () => { row.locks[f] = !row.locks[f]; lockLook(b, row.locks[f]); if (!row.locks[f]) row[f] = f === "angle" ? row.angle0 : f === "anchor" ? "tie" : ""; drawLists(); refresh(); });
  };
  LINES.forEach((l, i) => {
    for (const [k, f] of [["a", "angle"], ["y", "distance"], ["f", "pull"], ["v", "speed"], ["k", "anchor"], ["z", isScrew(l) ? "screw" : "loop"]]) wire(l, "ln" + i + k, f);
    $("ln" + i + "del").addEventListener("click", () => { LINES.splice(i, 1); drawLists(); refresh(); });
  });
  TIES.forEach((t, j) => {
    for (const [k, f] of [["a", "angle"], ["k", "anchor"], ["z", isScrew(t, sleeveMode) ? "screw" : "loop"], ["s", "span"]]) wire(t, "ti" + j + k, f);
    $("ti" + j + "del").addEventListener("click", () => { TIES.splice(j, 1); drawLists(); refresh(); });
  });
}
/* a new row at the widest gap round the limb, like the rest */
function addAt(list) {
  const angles = list.map(r => parseText(r.angle, "angle", "lnangle")).filter(a => Number.isFinite(a)).map(a => ((a % 360) + 360) % 360).sort((u, w) => u - w);
  if (!angles.length) return 0;
  let best = angles[0] + 180, gap = -1;
  for (let i = 0; i < angles.length; i++) {
    const a0 = angles[i], a1 = i + 1 < angles.length ? angles[i + 1] : angles[0] + 360;
    if (a1 - a0 > gap) { gap = a1 - a0; best = (a0 + a1) / 2; }
  }
  return +(best % 360).toFixed(1);
}

/* ---------- selects ---------- */
function fillSelects() {
  $("mat").innerHTML = Object.keys(MA.MATERIALS).map(n => opt(n, n, n === "Nylon (Ultimaker)")).join("");
  $("mat").value = "Nylon (Ultimaker)";
  $("cap").innerHTML = opt("none", "None", true) + J.CAP_NAMES().map(n => opt(n, n)).join("");
  $("cap").value = "none";
  $("tmat").innerHTML = Object.keys(SL.SLEEVE_MATERIALS).map(n => opt(n, n + (SL.SLEEVE_MATERIALS[n].est.length ? " (est.)" : ""))).join("");
  $("tmat").value = SL.DEFAULT_SLEEVE;
  if (!$("make").value) $("make").value = "print";
}

/* ---------- read the page ---------- */
let S = null;
function inputs() {
  const shape = [], motion = [], lnErr = [], tieErr = [];
  const width = val("wd", true), depth = val("dp", true), gap = val("gap");
  if (!(width > 0) || !(depth > 0)) shape.push("Width and depth: over 0 mm.");
  else if (depth > width) shape.push("Depth is the short axis: no more than the width.");
  if (!(ge0(gap))) shape.push("Gap: 0 mm or more.");
  const dome = LOCK.dm ? val("dm") : 0, wall = LOCK.t ? val("t") : 0, rim = LOCK.rim ? val("rim") : 0;
  if (LOCK.dm && !(dome > 0)) shape.push("Dome: over 0 mm, or unlock it.");
  if (LOCK.t && !(wall > 0)) shape.push("Wall: over 0 mm, or unlock it.");
  if (LOCK.rim && !(rim > 0)) shape.push("Rim: over 0 mm, or unlock it.");
  const flexRange = val("rf", true), sideRange = val("rs", true), target = val("tsf") || 1.5;
  if (!(flexRange > 0 && flexRange < 90) || !(sideRange > 0 && sideRange < 90)) motion.push("Flex and side: over 0, under 90 deg.");
  const capName = $("cap").value, capT = val("capt");
  if (capName !== "none" && !(capT > 0)) motion.push("Cap: over 0 mm thick.");
  const mu = val("mu");
  if (!(ge0(mu))) motion.push("Friction: 0 or more.");
  const lineDia = LOCK.ld ? val("ld", true) : null, lineBreak = LOCK.lb ? val("lb") : 0;
  if (LOCK.ld && !(lineDia > 0)) lnErr.push("Line: over 0 mm, or unlock it.");
  const lines = [];
  LINES.forEach((l, i) => {
    const k = l.locks || {};
    const r = Object.assign({row: i}, anchorOf(l));
    for (const f of ["angle", "distance", "pull", "speed"]) r[f] = f === "angle" ? parseText(k.angle ? l.angle : l.angle0 || l.angle, COLS[f], "ln." + f) : k[f] ? parseText(l[f], COLS[f], "ln." + f) : undefined;
    if (r.distance === undefined) r.distance = 0;
    /* pull and speed left empty: auto */
    const autoF = {pull: r.pull === undefined, speed: r.speed === undefined};
    const bad = ["angle", "distance", "pull", "speed"].filter(f => (autoF[f] ? false : !Number.isFinite(r[f]) || (f !== "angle" && f !== "distance" && !(r[f] > 0)) || (f === "distance" && r[f] < 0)));
    if ("loop" in r && !(r.loop > 0)) bad.push("loop");
    { const e = $("ln" + i + "z"); if (e) e.classList.toggle("badin", bad.includes("loop")); }
    if (autoF.pull) r.pull = null;
    if (autoF.speed) r.speed = null;
    for (const [k, f] of [["a", "angle"], ["y", "distance"], ["f", "pull"], ["v", "speed"]]) { const e = $("ln" + i + k); if (e) e.classList.toggle("badin", bad.includes(f)); }
    if (bad.length) lnErr.push("Line " + (i + 1) + ": " + bad.join(", ") + " must be numbers over 0 (distance, pull or speed empty for auto).");
    else lines.push(r);
  });
  const cordDia = LOCK.cd ? val("cd", true) : null, stretch = val("st");
  if (LOCK.cd && !(cordDia > 0)) tieErr.push("Cord: over 0 mm, or unlock it.");
  if (!(ge0(stretch))) tieErr.push("Stretch: 0% or more.");
  const tieE = LOCK.tmod ? val("tmod") : 0, tieUts = LOCK.tbrk ? val("tbrk") : 0;
  const push = LOCK.lpush ? val("lpush") : null, pull = LOCK.lpull ? val("lpull") : null, twistMult = val("twm"), twist = LOCK.tw ? val("tw") : 0;
  const end = LOCK.end ? val("end") : null, bev = LOCK.bev ? val("bev") : null;
  if (LOCK.bev && !(ge0(bev))) shape.push("Bevel: 0 mm or more, or unlock it.");
  const loadErr = [], torques = {}, speeds = {};
  for (const w in WAY_IDS) {
    const [ti, vi] = WAY_IDS[w];
    torques[w] = LOCK[ti] ? val(ti) : null; speeds[w] = val(vi);
    if (LOCK[ti] && !(ge0(torques[w]))) loadErr.push("Torques: 0 N m or more, or unlock them.");
    if (!(speeds[w] > 0)) loadErr.push("Speeds: over 0.");
  }
  if ((LOCK.lpush && !(ge0(push))) || (LOCK.lpull && !(ge0(pull)))) loadErr.push("Push and pull: 0 N or more, or unlock them.");
  if (LOCK.end && !(end > 0)) shape.push("End: over 0 %, or unlock it.");
  if (!(ge0(twistMult))) loadErr.push("Twist x pull: 0 or more.");
  if (LOCK.tw && !(ge0(twist))) loadErr.push("Twist: 0 N m or more, or unlock it.");
  const hold = $("hold").value === "sleeve" ? "sleeve" : "cords";
  const slt = LOCK.slt ? val("slt") : null, srl = LOCK.srl ? val("srl") : null, sru = LOCK.sru ? val("sru") : null, ssp = LOCK.ssp ? val("ssp") : 0, sst = LOCK.sst ? val("sst") : null;
  if (hold === "sleeve") {
    if (LOCK.slt && !(slt > 0)) tieErr.push("Sleeve: over 0 mm thick, or unlock it.");
    if ((LOCK.srl && !(ge0(srl))) || (LOCK.sru && !(ge0(sru)))) tieErr.push("Sleeve radii: 0 mm or more, or unlock them.");
    if (LOCK.ssp && !(ssp > 0)) tieErr.push("Sleeve span: over 0 mm, or unlock it.");
    if (LOCK.sst && !(ge0(sst))) tieErr.push("Sleeve stretch: 0% or more, or unlock it.");
  }
  const ties = [];
  TIES.forEach((t, j) => {
    const k = t.locks || {};
    const angle = parseText(k.angle ? t.angle : t.angle0 || t.angle, "angle", "ti.angle"), span = k.span ? parseText(t.span, "length", "ti.span") : undefined;
    const an = anchorOf(t, $("hold").value === "sleeve");
    const bad = !Number.isFinite(angle) || span === null || (span !== undefined && !(span > 0)) || ("loop" in an && !(an.loop > 0));
    for (const k of ["a", "s", "z"]) { const e = $("ti" + j + k); if (e) e.classList.toggle("badin", bad); }
    if (bad) tieErr.push("Tie " + (j + 1) + ": angle a number, span and loop over 0 mm or empty.");
    else ties.push(Object.assign({row: j, angle, span: span > 0 ? span : 0}, an));
  });
  if (!ties.length) tieErr.push("At least one tie holds the head in.");
  bar("shapeerr", shape); bar("motionerr", motion); bar("lnerr", lnErr); bar("tieerr", tieErr); bar("loaderr", loadErr);
  const tool = val("tool");
  const p = {width, depth, dome: dome > 0 ? dome : 0, wall: wall > 0 ? wall : 0, rim: rim > 0 ? rim : 0, gap: ge0(gap) ? gap : 0.2, cap: capName !== "none" ? {name: capName, t: capT} : null,
             mat: $("mat").value, make: {method: $("make").value, tool: tool > 0 ? tool : 0.4}, target, flexRange, sideRange, mu: ge0(mu) ? mu : 0.04,
             lines, lineDia, lineBreak: lineBreak > 0 ? lineBreak : 0, ties, tieMat: $("tmat").value, tieE: tieE > 0 ? tieE : 0, tieUts: tieUts > 0 ? tieUts : 0,
             cordDia, stretch: (ge0(stretch) ? stretch : 10) / 100, cover: !!$("cover").checked,
             hold, sleeve: hold === "sleeve" ? {t: slt, rLow: srl, rUp: sru, span: ssp > 0 ? ssp : 0, stretch: LOCK.sst && ge0(sst) ? sst / 100 : null} : null,
             end: end > 0 ? end / 100 : null, bevel: ge0(bev) ? bev : null, loads: {push: ge0(push) ? push : null, pull: ge0(pull) ? pull : null, twist: twist > 0 ? twist : 0, twistMult: ge0(twistMult) ? twistMult : 1,
               torques: Object.fromEntries(Object.keys(torques).map(w => [w, ge0(torques[w]) ? torques[w] : null])),
               speeds: Object.fromEntries(Object.keys(speeds).map(w => [w, speeds[w] > 0 ? speeds[w] * 2 * Math.PI / 60 : 0]))}};
  return {p, ok: !shape.length && !motion.length && !lnErr.length && !tieErr.length && !loadErr.length};
}

/* ---------- design ---------- */
/* the inputs, or null when they don't make a design */
function sizeInputs() {
  const {p, ok} = inputs();
  /* (with no lines or no ties, Fix adds them) */
  $("lnfix").hidden = LINES.length > 0; $("tiefix").hidden = TIES.length > 0;
  return ok ? p : null;
}
/* a sized design (from the worker: without its view paths, so they're made again here) */
function sizeDesign(design) {
  S = design;
  if (!S.geo || !S.geo.t) { bar("shapeerr", S.problems.shape); S = null; return; }
  if (!S.lineRoute) Object.assign(S, J.viewRoutes(S));
  const g = S.geo;
  if (!LOCK.dm) show("dm", g.c);
  if (!LOCK.t) show("t", g.t);
  if (!LOCK.rim) show("rim", g.hs);
  if (!LOCK.tmod) show("tmod", S.tie.E);
  if (!LOCK.tbrk) show("tbrk", S.tie.uts);
  if (!LOCK.tw) show("tw", S.twist.load);
  if (S.sleeve && !LOCK.ssp) show("ssp", S.ties.length ? S.ties[0].L0 : 0);
  if (S.sleeve && !LOCK.sst) show("sst", S.sleeve.stretch * 100);
  if (!LOCK.end && S.end) show("end", S.end.k * 100);
  if (!LOCK.bev && S.geo.bevelW > 0) show("bev", Math.max(0, S.geo.hs - S.geo.zEndBot, S.geo.zEndTop - S.geo.c));
  if (!LOCK.ld) show("ld", S.p.lineDia);
  /* each unlocked row field shows what the design used */
  const fill = (id, text) => { const e = $(id); if (e) { e.value = text; e.classList.remove("badin"); } };
  for (const l of S.lines) {
    const row = LINES[l.row], k = (row && row.locks) || {};
    if (!row) continue;
    if (!k.angle) fill("ln" + l.row + "a", row.angle0 || row.angle);
    if (!k.distance) fill("ln" + l.row + "y", UN.format(l.distance, "length", "mm", 3));
    if (!k.pull) fill("ln" + l.row + "f", UN.format(l.pull, "force", "N", 4));
    if (!k.speed) fill("ln" + l.row + "v", UN.format(l.speed, "velocity", "mm/s", 3));
    if (!k.anchor) fill("ln" + l.row + "k", "tie");
    /* the anchor's size, auto: the screw, or the loop across (hole centre to hole centre) */
    if (l.ear.screw && !k.screw) fill("ln" + l.row + "z", l.ear.screw.name);
    if (!l.ear.screw && !k.loop && l.ear.arcRadius) fill("ln" + l.row + "z", UN.format(2 * l.ear.arcRadius, "length", "mm", 3));
  }
  for (const t of S.ties) {
    const row = TIES[t.j], k = (row && row.locks) || {};
    if (!row) continue;
    if (!k.angle) fill("ti" + t.j + "a", row.angle0 || row.angle);
    if (!k.anchor) fill("ti" + t.j + "k", S.sleeve ? "screw" : "tie");
    if (t.head.screw && !k.screw) fill("ti" + t.j + "z", t.head.screw.name);
    if (!t.head.screw && !k.loop && t.head.arcRadius) fill("ti" + t.j + "z", UN.format(2 * t.head.arcRadius, "length", "mm", 3));
    if (!k.span && !S.sleeve) fill("ti" + t.j + "s", UN.format(t.L0, "length", "mm", 3));
  }
  if (S.sleeve && !LOCK.srl) show("srl", S.sleeve.rLow);
  if (S.sleeve && !LOCK.sru) show("sru", S.sleeve.rUp);
  if (!LOCK.lb) $("lb").value = S.p.lineBreak > 0 ? UN.format(S.p.lineBreak, "force", "N", 4) : "";
  for (const w in WAY_IDS) if (!LOCK[WAY_IDS[w][0]]) show(WAY_IDS[w][0], S.loads.torques[w]);
  /* the Fix buttons: shown where the lines can't turn it or the ties don't bring it back */
  $("lnfix").hidden = S.lines.length > 0 && !S.problems.lines.some(t => /can't turn it/.test(t));
  $("tiefix").hidden = !S.problems.ties.some(t => /pull it back/.test(t));
  if (!LOCK.lpush) show("lpush", S.loads.push);
  if (!LOCK.lpull) show("lpull", S.loads.pull);
  if (S.sleeve && !LOCK.slt) show("slt", S.sleeve.t);
  if (!S.sleeve && !LOCK.cd) show("cd", S.p.cordDia);
  bar("shapeerr", S.problems.shape); bar("lnerr", S.problems.lines); bar("tieerr", S.problems.ties);
}

/* ---------- lists' outputs, motion and strength ---------- */
const cls = sf => ({red: "bad", yellow: "mid", ok: "good"})[MA.rate(sf)];
const Nm = v => UN.format(v, "torque", UNIT.torque, 3);
const N = v => UN.fmt(v, 3) + " N";
function renderLists() {
  LINES.forEach((l, i) => { const o = $("ln" + i + "out"); if (o) o.textContent = ""; });
  TIES.forEach((t, j) => { const o = $("ti" + j + "out"); if (o) o.textContent = ""; });
  if (!S) return;
  for (const r of S.lines) {
    const o = $("ln" + r.row + "out");
    if (o) o.textContent = "at " + fx(r.distance) + " mm" + (r.auto ? " (auto)" : "") + ", arm " + fx(r.offset) + " mm: " + Nm(r.torque) + ", " + UN.fmt(r.rpm, 3) + " rpm at centre" + (r.ear && r.ear.screw ? ", " + r.ear.screw.name + " screw" : "");
  }
  for (const t of S.ties) {
    const o = $("ti" + t.j + "out");
    if (!o) continue;
    if (S.sleeve) o.textContent = "clamp " + fx(t.e) + " mm past the rim and the dome, " + (t.head.band ? "strap " + fx(t.head.band.w) + " x " + fx(t.head.band.t) + " mm" : t.head.screw.name + (t.base.screw !== t.head.screw ? " / " + t.base.screw.name : ""));
    else o.textContent = "span " + fx(t.L0) + " mm" + (t.span > 0 ? "" : " (auto)") + ", cut " + fx(t.Lf) + " mm free; " + N(t.k * (t.L0 - t.Lf)) + " at rest";
  }
}
function renderChecks() {
  const ul = $("checks");
  if (!S) { ul.innerHTML = "<li><span>Needs a valid oval, range, lines and ties.</span><span></span></li>"; $("bigt").textContent = "-"; return; }
  const m = S.motion, g = S.geo, mm = v => fx(v) + " mm";
  $("bigt").textContent = Nm(Math.min(m.flexUp.torque, m.flexDown.torque));
  const ok = (good, text) => '<span class="' + (good ? "good" : "bad") + '">' + text + "</span>";
  const rows = [
    ['<span class="tip" title="Most torque the lines give at centre, each way, and the turn speed with every line at its speed">Flex: torque, speed</span>', Nm(Math.min(m.flexUp.torque, m.flexDown.torque)) + ", " + UN.fmt(Math.min(m.flexUp.rpm, m.flexDown.rpm), 3) + " rpm"],
    ["Side: torque, speed", Nm(Math.min(m.sideUp.torque, m.sideDown.torque)) + ", " + UN.fmt(Math.min(m.sideUp.rpm, m.sideDown.rpm), 3) + " rpm"],
    ['<span class="tip" title="Every angle in the range, every way: the lines\' torque over what the ties and friction take">Lines turn it everywhere</span>', S.lines.length ? ok(S.worstDrive >= 1, S.worstDrive >= 1 ? "yes, " + UN.fmt(S.worstDrive, 3) + "x" : "no") : ok(false, "no lines")],
    ['<span class="tip" title="With the lines slack, the ties beat friction from the edge in to this angle; nearer centre it stays put">Ties pull back to centre</span>', ok(!S.problems.ties.some(t => /pull it back/.test(t)), S.deadband > 0 ? "to " + fx(S.deadband / J.DEG) + "&deg;" : "all the way")],
    ['<span class="tip" title="Head pulled straight out: the ties hold it seated to the first, and to the second before a cord reaches its limit">Holds, seated / at limit</span>', N(S.hold.seated) + " / " + N(S.hold.beforeBreak)],
    ['<span class="tip" title="Twisted about the limb, the oval rides up its socket against the ties and your push. Past this torque it climbs out">Twist out of socket</span>', Nm(S.twist.peak) + " at " + fx(S.twist.peakAt / J.DEG) + "&deg;"],
    ['<span class="tip" title="Your twist load, and how far it turns the joint">Your twist</span>', Nm(S.twist.load) + (S.twist.turn !== null ? ", turns " + fx(S.twist.turn / J.DEG) + "&deg;" : S.twist.load > 0 ? ", " + ok(false, "climbs out") : "")],
    ['<span class="tip" title="Let go when twisted: the ties and your push turn it back while they beat friction; nearer centre it stays put">Twist back to centre</span>', ok(S.twist.returns, !S.twist.returns ? "no" : S.twist.sticksFrom > 0 ? "to " + fx(S.twist.sticksFrom / J.DEG) + "&deg;" : "all the way")],
    ['<span class="tip" title="All lines pulling, the ties at rest and your push">Socket load</span>', N(S.Nmax)],
    ['<span class="tip" title="The head rides up as the oval turns; the ties\' stretch from it centres the joint">Most lift</span>', mm(S.maxLift)],
    ["Rim, floor", mm(g.hs) + " (" + Math.round(100 * g.cover) + "% of dome), " + mm(g.floor)],
    ["Holes: line, cord", mm(S.holes.line) + ", " + mm(S.holes.cord)]
  ];
  if (S.sleeve) rows.push(['<span class="tip" title="Free side of the sleeve at the range\'s edge, against a smooth curve between its clamps: a slack side folds out">Most bulge</span>', ok(S.sleeve.bulge.mm < 2, mm(S.sleeve.bulge.mm))]);
  if (S.screw) rows.push(["Screws", S.screws.map(nm => { const sz = SC.screwNamed(nm); return nm + ", tapped " + fx(sz.tap) + " mm"; }).join("; ")]);
  if (S.cap) rows.push(["Cap", esc(S.cap.name) + ", " + S.cap.made + (S.cap.est.length ? ' <span class="mid">est.: ' + S.cap.est.join(", ") + "</span>" : "")]);
  if (S.tie.est.length) rows.push(["Cord estimates", '<span class="mid">' + S.tie.est.join(", ") + "</span>"]);
  ul.innerHTML = rows.map(([l, v]) => "<li><span>" + l + "</span><span>" + v + "</span></li>").join("") +
    S.flags.map(f => '<li><span class="bad">' + esc(f) + "</span><span></span></li>").join("");
}
function renderStrength() {
  const ul = $("strength");
  if (!S) { ul.innerHTML = "<li><span>Needs a valid design.</span><span></span></li>"; return; }
  const tgt = S.p.target;
  const barHtml = sf => { const used = isFinite(sf) && sf > 0 ? 1 / sf : 0; return '<span class="bar"><i class="' + cls(sf) + '" style="width:' + Math.min(100, 100 * used).toFixed(1) + '%"></i><b style="left:' + Math.min(99, 100 / tgt).toFixed(1) + '%"></b></span>'; };
  ul.innerHTML = S.checks.map(c => "<li><span>" + esc(c.name) + barHtml(c.sf) + '</span><span class="' + cls(c.sf) + '">SF ' + (isFinite(c.sf) ? UN.fmt(c.sf, 3) : "&infin;") + "</span></li>").join("");
}

/* ---------- 3D model ---------- */
const SLEEVE_COLS = 48;
let renderer = null, scene = null, camera = null, controls = null, mats = {}, parts = {}, playing = false, last = 0, swing = 0, buildNo = 0, built = Promise.resolve(null), lastBuild = null;
const GROUPS = [["head", "Head"], ["socket", "Socket"], ["cap", "Cap"], ["lines", "Pull lines"], ["ties", "Flex ties"]];
/* pull lines blue, flex ties green, on the model and their show boxes alike */
const COLOR = {head: 0xe2a400, socket: 0x5b6b7c, cap: 0xe06aa0, lines: 0x2563eb, ties: 0x16a34a};
const SHOW = {};
function initModel() {
  scene = new THREE.Scene();
  const mk = (c, extra) => new THREE.MeshStandardMaterial(Object.assign({color: c, metalness: 0.2, roughness: 0.6}, extra || {}));
  mats = {head: mk(COLOR.head), socket: mk(COLOR.socket, {transparent: true}), cap: mk(COLOR.cap, {transparent: true}), line: mk(COLOR.lines), tie: mk(COLOR.ties),
          sleeve: mk(COLOR.ties, {transparent: true, side: THREE.DoubleSide})};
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
const geometryOf = mesh => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  geo.setIndex(new THREE.BufferAttribute(mesh.triangles, 1));
  geo.computeVertexNormals();
  return geo;
};
/* builds the parts in CAD (joint_cad.js, fast: straps beside the sleeve; async: it loads on
 * first use); the newest call wins. With workers, in one (the CAD loads there too) with the green bar */
function build() {
  if (!S || !THREE_OK) return built;
  const mine = ++buildNo, design = S;
  const got = P => {
    if (mine !== buildNo) return null;
    lastBuild = {S: design, P};
    if (scene) place(design, P);
    bar("stlerr", []);
    return lastBuild;
  };
  const failed = e => { if (mine === buildNo) bar("stlerr", ["3D parts did not build: " + ((e && e.message) || e) + "."]); return null; };
  if (JOBS.workers()) {
    built = new Promise(resolve => JOBS.run("parts", "3D model", {path: "jointCad.buildLoaded", args: [design, {mode: "fast"}]}, P => resolve(got(P)), e => resolve(failed(e))));
    return built;
  }
  /* (after the load: a newer call since skips this one's build) */
  built = CAD.load().then(cad => (mine === buildNo ? got(JD.build(cad, design, {mode: "fast"})) : null)).catch(failed);
  return built;
}
function place(design, P) {
  for (const k in parts) { const o = parts[k]; if (o && o.removeFromParent) o.removeFromParent(); }
  parts = {};
  parts.head = new THREE.Group();
  parts.head.add(new THREE.Mesh(geometryOf(P.head), mats.head));
  parts.head.matrixAutoUpdate = false;
  parts.socket = new THREE.Mesh(geometryOf(P.socket), mats.socket);
  parts.cap = P.cap ? new THREE.Mesh(geometryOf(P.cap), mats.cap) : new THREE.Group();
  parts.lines = new THREE.Group(); parts.ties = new THREE.Group();
  const rod = (d, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, 1, 10), mat); m.matrixAutoUpdate = false; return m; };
  /* each line or cord: up to three straight runs (wrapped over the head's edge and the rim);
   * over a sleeve, a line in short runs that ride over it */
  const rods = (n, d, mat, group) => Array.from({length: n}, () => [0, 1, 2].map(() => { const m = rod(d, mat); group.add(m); return m; }));
  parts.lineRods = design.sleeve ? Array.from({length: design.lines.length}, () => Array.from({length: 64}, () => { const m = rod(Math.max(0.5, design.p.lineDia), mats.line); parts.lines.add(m); return m; }))
    : rods(design.lines.length, Math.max(0.5, design.p.lineDia), mats.line, parts.lines);
  parts.tieRods = design.sleeve ? [] : rods(design.ties.length, design.p.cordDia, mats.tie, parts.ties);
  /* a sleeve: the CAD sleeve at rest (its straps beside it), its points moved each frame as
   * the joint turns (joint_calc.js sleeveBender), not rebuilt */
  parts.sleeve = null; parts.bender = null;
  if (design.sleeve && P.sleeve) {
    const geo = geometryOf({positions: Float32Array.from(P.sleeve.positions), triangles: P.sleeve.triangles});
    parts.sleeve = new THREE.Mesh(geo, mats.sleeve);
    parts.bender = J.sleeveBender(design, P.sleeve.positions, SLEEVE_COLS);
    parts.ties.add(parts.sleeve);
  }
  for (const [k] of GROUPS) scene.add(parts[k]);
  const span = Math.max(design.geo.zTop - design.geo.zBot, 2 * design.geo.Ao);
  if (camera && !camera.userData.placed) { camera.position.set(1.2 * span, -1.6 * span, 0.8 * span); controls.target.set(0, 0, design.geo.c); camera.userData.placed = true; }
  applyShow(); update();
}
function applyShow() { for (const [k] of GROUPS) if (parts[k]) parts[k].visible = SHOW[k] !== false; }
function showBoxes() {
  const swatch = k => '<i class="sw" style="background:#' + COLOR[k].toString(16).padStart(6, "0") + '"></i>';
  $("showparts").innerHTML = GROUPS.map(([k, n]) => '<label><input type="checkbox" data-show="' + k + '"' + (SHOW[k] === false ? "" : " checked") + "> " + swatch(k) + n + "</label>").join("");
  for (const c of $("showparts").querySelectorAll("input")) c.addEventListener("change", () => { SHOW[c.dataset.show] = c.checked; applyShow(); });
}
const matrixOf = (R, t) => new THREE.Matrix4().set(R[0][0], R[0][1], R[0][2], t[0], R[1][0], R[1][1], R[1][2], t[1], R[2][0], R[2][1], R[2][2], t[2], 0, 0, 0, 1);
/* a rod from a to b */
function stretchRod(m, a, b) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.matrix.compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, Math.max(L, 1e-6), 1));
}
/* the head at the view's flex and side angles, lifted out of the socket as it rides up */
function currentPose() {
  if (!lastBuild) return null;
  return J.viewPose(lastBuild.S, +$("vflex").value || 0, +$("vside").value || 0);
}
function update() {
  if (!lastBuild || !parts.head) return;
  const D = lastBuild.S, T = currentPose(), g = D.geo, ex = +($("expl").value || 0) * (g.zTop - g.zBot) * 0.6, fade = 1 - +($("fade").value || 0);
  const Tl = {R: T.R, t: [T.t[0], T.t[1], T.t[2] + ex]};
  parts.head.matrix.copy(matrixOf(Tl.R, Tl.t)); parts.head.matrixWorldNeedsUpdate = true;
  mats.socket.opacity = fade; mats.cap.opacity = Math.min(1, fade + 0.3); mats.sleeve.opacity = fade;
  parts.cap.position.z = ex / 2;
  const lay = (set, path) => set.forEach((m, k) => { m.visible = k + 1 < path.length; if (m.visible) stretchRod(m, path[k], path[k + 1]); });
  D.lines.forEach((l, i) => lay(parts.lineRods[i], D.lineRoute(Tl, l)));
  if (!D.sleeve) D.ties.forEach((t, j) => lay(parts.tieRods[j], D.tieRoute(Tl, t)));
  else if (parts.bender) {
    const at = parts.sleeve.geometry.attributes.position;
    parts.bender.move(Tl, at.array); at.needsUpdate = true; parts.sleeve.geometry.computeVertexNormals();
  }
  const fl = +$("vflex").value || 0, sd = +$("vside").value || 0, al = Math.atan2(sd, fl), out = Math.hypot(fl, sd) * J.DEG > J.rangeAt(D.p, al) + 1e-9;
  $("hud").textContent = "Flex " + fx(fl) + " deg, side " + fx(sd) + " deg, lift " + fx(T.lift || 0) + " mm" + (out ? ", past the range" : "");
}
function loop(t) {
  if (!renderer) return;
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  if (playing && lastBuild) {
    /* round the range's edge, slightly inside it */
    swing += dt * 0.6;
    const p = lastBuild.S.p, edge = 0.95 * J.rangeAt(p, swing) / J.DEG;
    $("vflex").value = String(+(edge * Math.cos(swing)).toFixed(1)); $("vside").value = String(+(edge * Math.sin(swing)).toFixed(1));
    update();
  }
  controls.update(); renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

/* ---------- STL and STEP zip ----------
 * Every part built again in CAD, slow (the straps joined into the sleeve: one solid for a
 * slicer), at rest, meshed within the files' tolerance, each with its STEP. A pose other than
 * rest isn't exported: a bent sleeve is a mesh only (docs/cad.md) */
function exportCheck() {
  if (!S) throw new Error("STL and STEP files need a valid design.");
  if (JOBS.busy("size")) throw new Error("The design is still sizing. Try again when the green bar is done.");
  if (!THREE_OK) throw new Error("The 3D library did not load, so the files can't be written.");
}
/* the parts to export from a slow build P, each with its mesh (three.js, for its STL exporter) and STEP text */
function exportList(design, P) {
  const made = MA.MATERIALS[design.p.mat] && MA.MATERIALS[design.p.mat].cnc ? "metal" : design.p.make.method === "cnc" ? "milled_plastic" : "printed";
  const one = (file, folder, material) => ({file, folder, material, step: P.step[file], meshes: [new THREE.Mesh(geometryOf(P[file]))]});
  const list = [one("head", made, design.p.mat), one("socket", made, design.p.mat)];
  if (design.cap && P.cap) list.push(one("cap", design.cap.made, design.cap.name));
  if (design.sleeve && P.sleeve) list.push(one("sleeve", SL.resolveSleeve(design.p.tieMat).cast ? "cast" : "printed", design.p.tieMat));
  return list;
}
function stlParts() {
  exportCheck();
  if (!lastExport || lastExport.S !== S) throw new Error("Export the files first: stlParts gives the last export's parts.");
  return lastExport.list;
}
let lastExport = null;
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
  const errors = ["pageerr", "shapeerr", "motionerr", "lnerr", "tieerr"].filter(i => !$(i).hidden).map(i => $(i).textContent.trim());
  return {kind: "Joint", title: S ? "oval " + fx(S.p.width) + " x " + fx(S.p.depth) + " mm" : "", exported: new Date().toISOString(),
          ratio: $("bigt").textContent, fields, checks: $("checks").innerHTML, strength: $("strength").innerHTML, errors, saved: savedState()};
}
/* joint only: its own part order */
function assemblyHtml() {
  const steps = [];
  const tieKinds = new Set(S.ties.map(t => t.anchor)), lineKinds = new Set(S.lines.map(l => l.anchor));
  /* each anchor has its own screw: the sizes a group uses, "M2" or "M2 or M3" */
  const sizes = ans => [...new Set(ans.filter(an => an && an.screw).map(an => an.screw.name))].join(" or ");
  const tieScrews = sizes(S.ties.flatMap(t => [t.head, t.base])), lineScrews = sizes(S.lines.map(l => l.ear));
  if (S.cap) steps.push("Press the cap into the socket, its rim level with the socket's rim.");
  steps.push("Oil the socket" + (S.cap ? " (the cap's inside)" : "") + " and set the head in it, dome down.");
  if (S.sleeve) {
    const straps = S.ties.filter(t => t.head.band), screwed = S.ties.filter(t => !t.head.band);
    if (straps.length) steps.push("Make the sleeve in place over the seated head and socket, printed or cast, each of its straps through its slot in the socket's and the head's side" + (screwed.length ? " (clamps " + straps.map(t => t.j + 1).join(", ") + ")" : "") + ".");
    if (screwed.length) {
      steps.push((straps.length ? "At clamps " + screwed.map(t => t.j + 1).join(", ") + ", screw" : "Slide the sleeve over the socket, its lower holes on the socket's tapped holes, and screw") + " each down with a " + tieScrews + " screw and a washer.");
      if (!straps.length) steps.push("Stretch the sleeve up over the head, its upper holes on the head's tapped holes, and screw each down the same way.");
    }
    steps.push("Its free span, clamp to clamp, is " + fx(S.ties.length ? S.ties[0].L0 : 0) + " mm with the head seated.");
  }
  if (!S.sleeve && tieKinds.has("tie")) steps.push("Tie-in ties: push each cord in one end of the U in the socket's side, just below the rim, out the other, and tie it off.");
  if (!S.sleeve && tieKinds.has("screw")) steps.push("Screw ties: lay each cord's end in the counterbore in the socket's side, just below the rim, and clamp it under a " + tieScrews + " screw.");
  if (!S.sleeve) steps.push("Run each cord straight up to its anchor in the head's side at the same angle and fix it there the same way. Its free span, socket anchor to head anchor, is cut " + S.ties.map(t => fx(t.Lf)).join(", ") + " mm (ties 1 on), so it stretches to " + S.ties.map(t => fx(t.L0)).join(", ") + " mm with the head seated.");
  if (S.p.cover) steps.push("Fit the cover over the ties.");
  steps.push("Fix each line in its anchor in the head's side, above the ties" + (lineKinds.has("tie") ? ": tie-in, in one end of the U and out the other, then tied" : "") + (lineKinds.has("screw") ? (lineKinds.has("tie") ? "; screw, wrapped under a " : ": wrapped under a ") + lineScrews + " screw head" : "") + ".");
  steps.push("Lead the lines straight down the socket's side to their motors (mount: later)" + (S.sleeve ? "." : ", each through its notches in the head's edge and the rim's edge."));
  steps.push("Turn the head by hand through its range: it should run smoothly and come back toward centre.");
  return "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Joint assembly</title></head><body><h1>Oval joint assembly</h1><ol>" +
    steps.map(s => "<li>" + s + "</li>").join("") + "</ol></body></html>\n";
}
/* the zip: the slow build in a worker (or here, without workers), then a step per part (the
 * green bar moves and the page stays live between them). Returns a promise of {list, files},
 * or of null when it failed (the red bar says why) */
function exportStl() {
  const err = $("stlerr"), msg = $("stlmsg");
  err.hidden = true; msg.textContent = "";
  const failed = e => { err.hidden = false; err.textContent = "Export failed: " + ((e && e.message) || e); return null; };
  /* (what would stop it, at once, before the bar shows) */
  try { exportCheck(); } catch (e) { return Promise.resolve(failed(e)); }
  const design = S;
  return new Promise(resolve => {
    const fail = e => resolve(failed(e));
    const zip = P => JOBS.run("export", "STL and STEP files", () => K.zipSteps(exportList(design, P), G.stl.check, fn => fn(), text => {
      const report = G.report.report(designData()), files = {"assembly.html": text(assemblyHtml()), "design/design.json": text(report.json), "design/design.html": text(report.html)};
      for (const part of exportList(design, P)) files[part.folder + "/" + part.file + ".step"] = text(part.step);
      return files;
    }), ({list, files, zip: bytes}) => {
      const bad = list.filter(p => !p.check.closed || p.check.volume <= 0);
      K.download(bytes, "joint_oval_" + fx(design.p.width) + "x" + fx(design.p.depth) + ".zip");
      msg.textContent = list.length + " parts, " + (bad.length ? bad.length + " open" : "all closed") + ", STL and STEP";
      if (bad.length) { err.hidden = false; err.textContent = "Not closed solids: " + bad.map(p => p.file).join(", ") + ". A slicer may repair them; check before printing."; }
      lastExport = {S: design, list};
      resolve({list, files});
    }, fail);
    const opts = {mode: "slow", step: true};
    if (JOBS.workers()) JOBS.run("export", "Joining parts for export", {path: "jointCad.buildLoaded", args: [design, opts]}, zip, fail);
    else JD.buildLoaded(design, opts).then(zip, fail);
  });
}

/* ---------- save, restore, refresh ---------- */
/* only what's locked is kept; the rest comes back as auto or its default */
const SAVE_VERSION = 2;
function savedState() {
  const o = {version: SAVE_VERSION, locks: Object.assign({}, LOCK), units: UNIT, lines: LINES, ties: TIES};
  for (const i of INPUTS) if (LOCK[i]) o[i] = $(i).type === "checkbox" ? $(i).checked : $(i).value;
  return o;
}
function save() { try { localStorage.setItem("joint", JSON.stringify(savedState())); } catch (e) { /* storage off */ } }
function restore() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem("joint") || "null"); } catch (e) { o = null; }
  if (!o) return;
  const set = (i, v) => { if ($(i).type === "checkbox") $(i).checked = !!v; else $(i).value = v; };
  for (const old in RENAMED) {
    if (!(old in o)) continue;
    for (const i of RENAMED[old]) { o[i] = o[old]; if (o.locks && old in o.locks) o.locks[i] = o.locks[old]; }
    delete o[old];
  }
  if (o.version === SAVE_VERSION) {
    for (const i of INPUTS) if (o.locks && o.locks[i] && i in o) { set(i, o[i]); setLock(i, true); }
    if (Array.isArray(o.lines)) LINES = o.lines.map(l => withLocks(l, LINE_F, newLine));
    if (Array.isArray(o.ties)) TIES = o.ties.map(t => withLocks(t, TIE_F, newTie));
  } else {
    /* a save from before every input had a lock: a value that differs from today's default
     * was yours, so it's kept and locked; one that was locked stays so. Old rows' pull of
     * 100 N and speed of 50 mm/s were the defaults then */
    for (const i of INPUTS) {
      if (!(i in o)) continue;
      const wasLocked = o.locks && o.locks[i] === true, differs = String(o[i]) !== String(DEFAULT_VAL[i]);
      if (wasLocked || (!(o.locks && i in o.locks) && differs && !AUTO.has(i))) { set(i, o[i]); setLock(i, true); }
    }
    const old = {pull: "100 N", speed: "50 mm/s"};
    const strip = r => { const c = Object.assign({}, r); for (const f in old) if (String(c[f] || "").trim() === old[f]) c[f] = ""; return c; };
    if (Array.isArray(o.lines)) LINES = o.lines.map(l => withLocks(strip(l), LINE_F, newLine));
    if (Array.isArray(o.ties)) TIES = o.ties.map(t => withLocks(t, TIE_F, newTie));
  }
  /* the one Screws box from before: its size goes to each row anchored by a screw */
  const oldScr = typeof o.scr === "string" && SC.screwNamed(o.scr) && !(o.locks && o.locks.scr === false) ? o.scr : null;
  if (oldScr) for (const r of LINES.concat(TIES)) if (r.locks && r.locks.anchor && r.anchor === "screw" && !r.locks.screw) { r.screw = oldScr; r.locks.screw = true; }
  if (o.units) Object.assign(UNIT, o.units);
}
/* with the design sized: its boxes, lists, checks and parts */
function showDesign(design) {
  try { if (design) sizeDesign(design); else S = null; } catch (e) { S = null; showPageError(String(e.message || e)); }
  renderLists(); renderChecks(); renderStrength();
  /* (the parts only for a view that draws them: export builds its own; built() asks for them) */
  return renderer ? build() : built;
}
/* any change: what was still running is out of date, so it stops; the inputs save at once
 * and the sizing runs in a worker (in node, at once) */
function refresh() {
  JOBS.cancelAll();
  applyDefaults();
  let p = null;
  try { p = sizeInputs(); } catch (e) { showPageError(String(e.message || e)); }
  save();
  if (!p) return showDesign(null);
  JOBS.run("size", "Sizing", {path: "joint.design", args: [p]}, showDesign);
  return built;
}

/* ---------- wiring ---------- */
const THREE_OK = !!(window.THREE && THREE.BufferGeometry);
const holdClass = () => { const f = $("holdset"); if (f && f.classList) f.classList.toggle("sleeve", $("hold").value === "sleeve"); };
fillSelects();
for (const i of INPUTS) DEFAULT_VAL[i] = $(i).type === "checkbox" ? $(i).checked : $(i).value;
restore(); drawLists(); showBoxes(); holdClass();
for (const b of page.querySelectorAll ? Array.from(page.querySelectorAll("button.lock")) : []) b.addEventListener("click", () => { setLock(b.dataset.f, !LOCK[b.dataset.f]); refresh(); });
for (const id of INPUTS) if ($(id)) $(id).addEventListener("change", () => {
  if (!LOCK[id]) setLock(id, true);
  if (id === "tmat") { setLock("tmod", false); setLock("tbrk", false); }
  if (id === "twm") setLock("tw", false);
  if (id === "hold") {
    const other = $("hold").value === "sleeve" ? "cords" : "sleeve";
    /* a material kept from the other hold, its own default, follows the hold */
    if ($("tmat").value === HOLD_MAT[other]) { setLock("tmat", false); setLock("tmod", false); setLock("tbrk", false); }
    holdClass(); drawLists();
  }
  refresh();
});
$("lnadd").addEventListener("click", () => {
  const base = LINES[LINES.length - 1] || DEFAULT_LINES()[0];
  const a = addAt(LINES);
  LINES.push(Object.assign(newLine(a), {distance: base.distance, pull: base.pull, speed: base.speed, anchor: base.anchor, loop: base.loop, screw: base.screw, locks: Object.assign({}, base.locks, {angle: false})})); drawLists(); refresh();
});
$("tieadd").addEventListener("click", () => { TIES.push(newTie(addAt(TIES))); drawLists(); refresh(); });
/* Fix: add lines (or ties) where a way has none; with none missing, unlock what sizes them */
const angleOf = r => parseText(r.locks && r.locks.angle ? r.angle : r.angle0 || r.angle, "angle", "fix");
function fixLines() {
  const add = J.missingAngles("line", LINES.map(angleOf).filter(Number.isFinite));
  if (add.length) for (const a of add) LINES.push(newLine(a));
  else {
    for (const l of LINES) { l.locks = Object.assign({}, l.locks, {pull: false, speed: false}); l.pull = ""; l.speed = ""; }
    for (const f of ["ld", "lb", "tfu", "tfd", "tsu", "tsd"]) setLock(f, false);
  }
  drawLists(); return refresh();
}
function fixTies() {
  const add = J.missingAngles("tie", TIES.map(angleOf).filter(Number.isFinite));
  if (add.length) for (const a of add) TIES.push(newTie(a));
  else {
    for (const t of TIES) { t.locks = Object.assign({}, t.locks, {span: false}); t.span = ""; }
    for (const f of ["cd", "slt", "ssp", "sst", "tmod", "tbrk"]) setLock(f, false);
  }
  drawLists(); return refresh();
}
$("lnfix").addEventListener("click", fixLines);
$("tiefix").addEventListener("click", fixTies);
$("play").addEventListener("click", () => { playing = !playing; $("play").textContent = playing ? "Pause" : "Play"; });
$("reset").addEventListener("click", () => { playing = false; $("play").textContent = "Play"; $("vflex").value = "0"; $("vside").value = "0"; update(); });
for (const id of ["vflex", "vside", "expl", "fade"]) $(id).addEventListener("input", update);
$("stl").addEventListener("click", exportStl);
try {
  if (!(THREE_OK && THREE.OrbitControls)) throw new Error("no library");
  initModel(); initScene(); resize(); requestAnimationFrame(t => { last = t; loop(t); });
} catch (e) {
  renderer = null;
  const l = $("loading");
  if (l) l.textContent = "The 3D view could not start in this browser. The checks below still work.";
}
if (THREE_OK && !scene) initModel();
refresh();
const api = window.jointPage = {refresh, fixLines, fixTies, strength: () => S, built: () => (lastBuild && lastBuild.S === S ? built : build()), stlParts, exportStl, designData, assemblyHtml, setLock,
  lists: () => ({lines: LINES, ties: TIES}), setLists: (lines, ties) => { if (lines) LINES = lines.map(l => withLocks(l, LINE_F, newLine)); if (ties) TIES = ties.map(t => withLocks(t, TIE_F, newTie)); drawLists(); return refresh(); }};
return api;
}

function mountIn(host) {
  const shadow = host.shadowRoot || host.attachShadow({mode: "open"});
  const markup = root.gbox.jointMarkup;
  shadow.innerHTML = "<style>" + markup.css + "</style>" + markup.html;
  return mount(shadow);
}

root.gbox = root.gbox || {};
root.gbox.jointPage = {mount, mountIn};
if (typeof module !== "undefined") module.exports = root.gbox.jointPage;
})(typeof window !== "undefined" ? window : globalThis);
