/* Split ring only for now: its pieces move to lib/ as the planetary page takes them.
 *
 * The split ring designer's page logic. mount(page) wires it to the designer's markup
 * (split_ring_markup.js) already in page: a shadow root, a document, or a stand-in with
 * getElementById and querySelector (the node tests). It returns the designer's API, the
 * same object as window.splitRing. mountIn(host) puts the markup in host's shadow root
 * and mounts it there: index.html's pop up and split_ring_viewer.html both use it.
 * Needs three.js (with OrbitControls, STLExporter), fflate, clipper-lib and the lib/ and
 * split_ring/ scripts loaded first. */
(function (root) {
function mount(page) {
const TAU = Math.PI * 2, BL = 0.1;
const G = window.gbox, UN = G.units, MA = G.materials, SL = G.sleeve, SR = G.splitRing, SH = G.splitHousing, MS = G.madeShape;
const $ = id => page.getElementById(id);
/* any error the page hits shows at the top with its details, not only in the console */
const showPageError = (function () {
  const seen = [];  /* the first error is often the cause: keep it, add up to 2 more */
  const show = (what, where) => {
    const bar = page.getElementById("pageerr");
    if (!bar) return;
    const line = what + (where ? " (" + where + ")" : "");
    if (seen.includes(line) || seen.length >= 3) return;
    seen.push(line);
    bar.hidden = false;
    bar.textContent = "Page error: " + seen.join("; then ") + ". The numbers below may be stale.";
  };
  if (typeof window.addEventListener === "function") {
    window.addEventListener("error", e => show(e.message || String(e.error), e.filename ? e.filename.split("/").pop() + ":" + e.lineno : ""));
    window.addEventListener("unhandledrejection", e => show(String(e.reason && e.reason.message || e.reason), ""));
  }
  return show;
})();
/* a browser that kept an old copy of a script file mixes versions: say so plainly */
{
  const need = {"split_ring/split_ring_calc.js": [SR, ["motion", "optimize", "analyse", "size", "isSun1InRing1HeldRing2OutPinCarrier"]],
                "split_ring/split_ring_housing.js": [SH, ["design", "stallTorques"]], "lib/sleeve.js": [SL, ["resolveSleeve", "mesh"]], "lib/stl.js": [G.stl, ["check"]]};
  const old = Object.keys(need).filter(f => { const [o, fs] = need[f]; return !o || fs.some(n => typeof o[n] !== "function"); });
  if (old.length) showPageError("this browser loaded an old copy of " + old.join(", ") + ". Reload with Ctrl+Shift+R (Cmd+Shift+R on a Mac)", "");
}
const NAMES = {s1: "sun 1", r1: "ring 1", s2: "sun 2", r2: "ring 2", c: "planet axles (carrier)"};

/* ---------- exact fractions ---------- */
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const fr = (n, d = 1n) => { n = BigInt(n); d = BigInt(d); if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d) || 1n; return {n: n / g, d: d / g}; };
const fsub = (a, b) => fr(a.n * b.d - b.n * a.d, a.d * b.d);
const fdiv = (a, b) => fr(a.n * b.d, a.d * b.n);

/* ---------- gear speed equations: w = wc + k*q ---------- */
function kExact(S1, P1, S2, P2) {
  return {s1: fr(-P1, S1), r1: fr(P1, 2 * P1 + S1), s2: fr(-P2, S2), r2: fr(P2, 2 * P2 + S2), c: fr(0)};
}
function kFloat(S1, P1, S2, P2) {
  return {s1: -P1 / S1, r1: P1 / (2 * P1 + S1), s2: -P2 / S2, r2: P2 / (2 * P2 + S2), c: 0};
}

/* shown as input turns : output turns; r is output speed / input speed */
function fmtRatio(r, sig) {
  if (!isFinite(r) || r === 0) return "none";
  const a = Math.abs(r), sg = r < 0 ? "-" : "", f = x => sig ? String(+x.toPrecision(sig)) : x.toFixed(2);
  return a < 1 ? sg + f(1 / a) + " : 1" : sg + "1 : " + f(a);
}

/* ---------- involute outlines (as drawn, the same as split_ring_model.py) ---------- */
/* x: profile shift, ha: addendum (both in modules). Ring: x moves its teeth outward.
 * Drawn as made (lib/made_shape.js): printed tips rounded, milled roots filled. */
let MAKE = {method: "print", tool: 0.4, nozzle: 0.4, mill: 0}, AUTO_M0 = null;
function outlinePts(z, m, internal, x, ha) {
  const g = MS.gear(z, m, internal, x || 0, ha === undefined ? 1 : ha, MAKE.method, MAKE.tool, BL * m);
  return MS.outline(g, g.trim ? 12 : 7);
}
function outline(z, m, internal, x, ha) { return outlinePts(z, m, internal, x, ha).map(([px, py]) => new THREE.Vector2(px, py)); }

/* ---------- tooth phases ---------- */
const ext = (rot, z, dir) => (dir - rot) * z / TAU;
const intl = (rot, z, dir) => ext(rot, z, dir) - 0.5;
const wrap = x => ((x + 0.5) % 1 + 1) % 1 - 0.5;
const sunErr = (sr, S, pr, P, f) => wrap(ext(sr, S, f) + ext(pr, P, f + Math.PI) - 0.5);
const ringErr = (rr, R, pr, P, f) => wrap(ext(pr, P, f) - intl(rr, R, f) - 0.5);

const fx = v => String(+v.toFixed(2));
/* profile shifts in use, and the best-shift search cached by what it depends on */
let SHIFT = {s1: 0, p1: 0, p2: 0}, SHKEY = "", SHBEST = null, SHNONE = false;
/* need (optional): x => the tool's module over what the max diameter allows; with it the
 * auto shift is the most efficient one the tool can make in that room */
function pickShift(S1, P1, S2, P2, N, d, mu, sun2, need) {
  const auto = $("xbest").checked;
  for (const i of ["xs1", "xp1", "xp2"]) $(i).disabled = auto;
  SHNONE = false;
  if (!auto) { const v = id => { const x = +$(id).value; return isFinite(x) ? x : 0; }; return SHIFT = {s1: v("xs1"), p1: v("xp1"), p2: v("xp2")}; }
  const key = [S1, P1, S2, P2, N, d.inp, d.fix, d.out, mu, sun2, need ? need.key : ""].join();
  if (key !== SHKEY) { SHKEY = key; SHBEST = SR.bestShifts(S1, P1, S2, P2, d, mu, sun2, N, need); }
  SHNONE = !SHBEST;
  SHIFT = SHBEST ? SHBEST.x : {s1: 0, p1: 0, p2: 0};
  $("xs1").value = fx(SHIFT.s1); $("xp1").value = fx(SHIFT.p1); $("xp2").value = fx(SHIFT.p2);
  return SHIFT;
}
const EPSN = {s1: "sun 1/P1", r1: "P1/ring 1", r2: "P2/ring 2", s2: "sun 2/P2"};
/* ---------- state ---------- */
let D = null, theta = 0, playing = false, last = 0;
const inputs = ["s1", "p1", "s2", "p2", "n", "sun2", "min", "mfix", "mout", "spd", "fade", "expl", "tgt", "dmax", "tool", "fine", "sshs", "sroot", "lo", "hi", "sn", "fs1", "cnt", "neg", "hs1", "hs2", "hr1", "hr2", "hcar", "wt",
  "tin", "tout", "m1", "od", "h", "t", "tsf", "ks", "make", "nozzle", "mill", "swall", "sedge", "rpm", "mu", "oil", "carrier", "pin", "amb", "hc", "mp", "mj", "lj", "ol", "ov", "tmin", "tmax", "mmin", "gmat", "gE", "gB", "gC", "gH", "gK", "tip", "pmat", "pY", "pK", "cmat", "cK", "lin", "lint", "brg", "life", "slv", "slvmat", "slvside", "slvt", "slvp", "slvtol", "exy", "oxy", "escr", "oscr", "ethru", "othru", "edep", "odep", "eins", "oins", "phole", "lhole", "bevel", "shp", "shs", "shd", "shz", "shf", "sha_round", "sha_d", "sha_dd", "sha_hex", "sha_square", "sha_trilobe", "sha_ptrilobe", "sha_spline", "sha_serrated", "sha_knurled", "shprint",
  "xs1", "xp1", "xp2", "xbest"];
const CL = 2.25; /* tip clearance rule, in modules: (S + P) sin(pi/N) > P + 2 + 0.25 */
function fits(S1, P1, S2, P2, N, sun2, sh) {
  const sn = Math.sin(Math.PI / N), why = [];
  const c = sh ? sh.cdRatio : 1, e1 = sh ? 2 * (sh.ha.p1 + sh.x.p1) : 2, e2 = sh ? 2 * (sh.ha.p2 + sh.x.p2) : 2;
  if ((2 * (S1 + P1)) % N) why.push("stage 1 does not assemble");
  if (sun2 && (2 * (S2 + P2)) % N) why.push("stage 2 does not assemble with sun 2");
  if ((S1 + P1) * c * sn <= P1 + e1 + CL - 2) why.push("stage 1 planets " + ((S1 + P1) * c * sn <= P1 + e1 ? "overlap" : "have under a quarter module between tips"));
  if ((S2 + P2) * c * sn <= P2 + e2 + CL - 2) why.push("stage 2 planets " + ((S2 + P2) * c * sn <= P2 + e2 ? "overlap" : "have under a quarter module between tips"));
  return why;
}

/* input is a stage 1 member, output a stage 2 member, fixed any member */
function choices(sun2) {
  return {min: ["s1", "r1"], mout: sun2 ? ["s2", "r2"] : ["r2"], mfix: ["s1", "r1"].concat(sun2 ? ["s2"] : [], ["r2", "c"])};
}
function allDrives(sun2) {
  const c = choices(sun2), out = [];
  for (const inp of c.min) for (const o of c.mout) for (const fix of c.mfix) if (fix !== inp && fix !== o) out.push({inp, fix, out: o});
  return out;
}
/* screw sizes, M1 up (split_ring/split_ring_housing.js) */
let SCREWS_FILLED = false;
function fillScrews() {
  if (SCREWS_FILLED) return;
  SCREWS_FILLED = true;
  for (const id of ["escr", "oscr"]) $(id).innerHTML = SH.SCREWS.map(sc => '<option value="' + sc.name + '">' + sc.name + "</option>").join("");
}
/* the tool typed in the search box (mm), 0 for none */
const coarseTool = () => (val("tool") > 0 ? val("tool") : 0);
/* the tool the search and sizing use: a fine size (SLA spot or EDM wire as the end mill
 * it acts as) when SLA/EDM is on, else the typed one */
const searchTool = () => (TEETH && TEETH.tool > 0 ? TEETH.tool : coarseTool());
/* set by a search that found nothing: 0 none, else only fine sizes under this (mm;
 * FINE_ANY for all of them). Auto SLA/EDM turns on with it. */
const FINE_ANY = 1e9;
let FINE_BELOW = 0;
/* auto teeth range for the search: SR.searchToolOf picks the tool (typed, or with
 * SLA/EDM on, the largest fine size that fits), with the room the body takes at the
 * smallest (or the locked) ear screw. Shows it in the open-lock fields. */
function teethAuto() {
  const method = $("make").value, dmax = val("dmax");
  const edge = SOFT.sedge && val("sedge") > 0 ? val("sedge") : null;
  const screw = (SOFT.escr && SH.screwNamed($("escr").value)) || SH.SCREWS[0];
  const buildOf = tool => SH.bodyBuild({smallestWall: SOFT.swall && val("swall") > 0 ? val("swall") : SR.smallestWallOf({make: {method, nozzle: method === "cnc" ? 0 : tool}}), screwEdge: edge}, screw);
  const pick = SR.searchToolOf({method, tool: coarseTool(), maxDiameter: dmax > 0 ? dmax : 0, buildOf, fine: SOFT.fine ? $("fine").checked : FINE_BELOW > 0 || "auto", below: FINE_BELOW});
  if (!SOFT.fine) $("fine").checked = pick.fine;
  const r = pick.range, nozzle = SR.toolKind(method) === "nozzle";
  Object.assign(r, {tool: pick.tool, fine: pick.fine, name: pick.name, build: buildOf(pick.tool)});
  $("finenote").textContent = !pick.fine ? "" : pick.name + (nozzle ? "" : " = " + fx(pick.tool) + " mm mill") + (SOFT.fine ? "" : ": no " + (nozzle ? "FDM nozzle" : "end mill") + " fits");
  soft("lo", String(r.lo)); soft("hi", String(Math.max(r.lo, r.hi)));
  TEETH = r;
  sunRootMin();
  return r;
}
let TEETH = null;
/* sun 1's smallest root diameter for the motor shaft (mm): the shaft at its widest, its fit,
 * and 2 smallest walls each side, as the shaft check needs. The search box's shaft is the
 * input shaft's size: auto, the smallest standard size of the allowed profiles */
let ROOT = {min: 0};
function sunRootMin() {
  const SS = G.splitShaft, method = $("make").value, tool = searchTool();
  if (!SS) return ROOT = {min: 0};
  setSoft("sshs", SOFT.shs);
  const size = SOFT.shs && val("shs") > 0 ? val("shs") : SS.SIZES[0];
  $("sshs").value = SOFT.shs ? $("shs").value : fx(size); $("sshs").classList.remove("badin");
  const kinds = SOFT.shp ? [$("shp").value] : SHAFT_KINDS.filter(k => $("sha_" + k).checked && !($("shprint").checked && !SS.printable(k)));
  const across = kinds.length ? Math.min(...kinds.map(k => SS.acrossOf(k, size, tool))) : size;
  const fitIn = softVal("shf"), fit = Number.isFinite(fitIn) ? fitIn : (method === "cnc" ? 0.01 : 0);
  const wall = 2 * (SOFT.swall && val("swall") > 0 ? val("swall") : SR.smallestWallOf({make: {method, nozzle: method === "cnc" ? 0 : tool}}));
  const auto = across + fit + 2 * wall;
  soft("sroot", fx(auto));
  const min = SOFT.sroot ? (val("sroot") > 0 ? val("sroot") : 0) : auto;
  $("srootnote").textContent = SOFT.sroot ? "" : "= " + fx(across) + " shaft + " + fx(fit) + " fit + 2 \u00d7 " + fx(wall) + " wall";
  return ROOT = {min, across, fit, wall};
}
/* auto nozzle or end mill sizes (mm): with SLA/EDM on, resin spots or EDM wires (as the
 * end mill they act as) only */
const toolSizes = kind => (TEETH && TEETH.fine ? SR.fineTools(kind === "nozzle" ? "print" : "cnc") : kind === "nozzle" ? SR.NOZZLES_MM : SR.END_MILLS_MM);
/* search box errors: no teeth fit the max diameter, or the sized body is over it */
function renderSearchErr() {
  const errs = [], dmax = val("dmax");
  if (TEETH && TEETH.problem) errs.push(TEETH.problem);
  if (!(dmax > 0) && $("dmax").value.trim()) errs.push("Max diameter must be above 0 mm, or empty for no limit.");
  const H = STR && STR.housing;
  if (dmax > 0 && H && 2 * H.layout.sleeveOuterRadius > dmax + 1e-3)
    errs.push("Body " + fx(2 * H.layout.sleeveOuterRadius) + " mm across, over the " + fx(dmax) + " mm max: pick a result searched with it, a stronger material, or a lower torque.");
  $("searcherr").hidden = !errs.length;
  $("searcherr").textContent = errs.join(" ");
}
function fillSelects() {
  const c = choices($("sun2").checked);
  for (const [id, def] of [["min", "s1"], ["mfix", "r1"], ["mout", "r2"]]) {
    const el = $(id), cur = el.value || def;
    el.innerHTML = c[id].map(m => '<option value="' + m + '">' + NAMES[m] + '</option>').join("");
    el.value = c[id].includes(cur) ? cur : def;
  }
}
function drive() { return {inp: $("min").value, fix: $("mfix").value, out: $("mout").value}; }
const SHORT = {s1: "S1", r1: "R1", s2: "S2", r2: "R2", c: "C"};
/* why a drive can't run, or "" if it can */
function driveErr(d) {
  if (d.fix === d.inp) return "Input is fixed. Pick another fixed gear.";
  if (d.fix === d.out) return "Output is fixed. Pick another fixed gear.";
  if (D) {
    const k = kFloat(D.S1, D.P1, D.S2, D.P2);
    if (Math.abs(k[d.inp] - k[d.fix]) < 1e-12) return "Input can't turn: it moves with the fixed gear.";
    if (Math.abs(k[d.out] - k[d.fix]) < 1e-12) return "Output never turns with this fixed gear.";
  }
  return "";
}
function driveOk(d) { return !driveErr(d); }
function showDriveErr() {
  const e = driveErr(drive());
  $("driveerr").hidden = !e; $("driveerr").textContent = e;
  return e;
}

/* carrier type from the select; the test stand-in has no default option */
function ctype() { return $("carrier").value || "pin"; }
function pinMm() { const v = SOFT.pin ? val("pin") : 0; return v > 0 ? v : 0; }
function design() {
  const g = id => Math.round(+$(id).value);
  const S1 = g("s1"), P1 = g("p1"), S2 = g("s2"), P2 = g("p2"), N = g("n");
  const sun2 = $("sun2").checked, m1 = STR ? STR.params.m1 : 1, h = STR ? STR.params.b : 8, t = STR ? Math.min(STR.params.t, 500) : 3;
  if ([S1, P1, S2, P2].some(v => !(v >= 3)) || !(N >= 2)) return null;
  const sh = SR.shiftSet(S1, P1, S2, P2, SHIFT, sun2, N);
  const R1 = 2 * P1 + S1, R2 = 2 * P2 + S2, m2 = m1 * (S1 + P1) / (S2 + P2), centerDistance = m1 * (S1 + P1) / 2 * sh.cdRatio;
  const phis = Array.from({length: N}, (_, i) => TAU * i / N);
  const p1r = phis.map(f => f + Math.PI - (0.5 - ext(0, S1, f)) * TAU / P1);
  const r1r = phis[0] - ext(p1r[0], P1, phis[0]) * TAU / R1;
  const p2r = phis.map(f => f - (intl(0, R2, f) + 0.5) * TAU / P2);
  const s2r = phis[0] - (0.5 - ext(p2r[0], P2, phis[0] + Math.PI)) * TAU / S2;
  const carrier = ctype(), gap = SR.gapOf({carrier, drive: drive(), m1: STR ? STR.params.m1 : val("m1")}), pin = STR && STR.result.carrier && STR.result.carrier.d > 0 ? STR.result.carrier.d : 0;
  const H = STR && STR.result.sunHold, sunPin = sun2 && H ? H.d : 0, sunCapR = H ? H.capR : 0, sunCapT = H ? H.capT : 0;
  const C = STR && STR.result.carrier, rb = pin > 0 && C ? C.rb : 0, rbo = pin > 0 && C ? C.rbo : 0, needle = pin > 0 && C && C.needle ? C.needle : null;
  const HZ = STR && STR.housing && SR.isSun1InRing1HeldRing2OutPinCarrier({carrier, drive: drive()}) ? STR.housing : null;
  const SLV = STR && STR.result.sleeve, sleeve = SLV ? {t: SLV.t, stages: SLV.stages, grow: sleeveGrow(SLV)} : null;
  const shaft = STR && STR.shaft && STR.shaft.depth > 0 ? STR.shaft : null;
  const out = {S1, P1, S2, P2, N, R1, R2, m1, m2, centerDistance, h, t, sun2, carrier, pin, rb, rbo, sunPin, sunCapR, sunCapT, gap, sh, phis, p1r, r1r, p2r, s2r, HZ, needle, sleeve, shaft, holes: HOLES};
  out.fit = fitPlan(out);
  return out;
}
/* Where each pin, its holes and the face lands go, mm, z up from sun 1's bottom face.
 * build() makes the shapes from this, and the tests check that they line up.
 *   sun      the sun pin: hammered into a blind hole in sun 1's top end (through the
 *            hub when housed), sun 2 turns on it, the cap is pressed on, flush on top
 *   carrier  a pin through each planet, pressed into both plates, flush outside
 *   planet   the plastic hole round a lining: its outer diameter plus the offset */
function fitPlan(D) {
  const z1 = D.h, z2 = D.h + D.gap, z3 = 2 * D.h + D.gap, H = D.holes, f = {};
  const press = r => Math.max(0.05, r + H.pin / 2);
  /* outer edge of a land round a pin hole (radius rh) on a face out to rOut: up to LAND_MM
   * past the bore, its bevel and 0.5 mm of face inside rOut; on a small face, the margin
   * shrinks first, then the flat, down to 0.1 mm of flat. null: no room for a land */
  const landEdge = (rh, bore, rOut) => {
    const room = rOut - H.bevel - rh;
    if (!(H.bevel > 0) || !(room >= 0.1)) return null;
    return rh + Math.min(bore + LAND_MM - rh, Math.max(0.1, room - Math.min(0.5, room / 2)));
  };
  if (D.sun2 && D.sunPin > 0) {
    const r = D.sunPin / 2, rh = press(r), bore = r + SR.CARRIER.boreClear / 2, cz = z3 + SR.CARRIER.clear, ct = D.sunCapT;
    const rl = landEdge(rh, bore, D.sunCapR);
    f.sun = {pin: {r, z0: z1 / 2, z1: cz + ct}, sun1Hole: {r: rh, z0: z1 / 2, z1}, sun2Bore: {r: bore, z0: z2, z1: z3},
             cap: {r: rh, rOut: D.sunCapR, z0: cz, z1: cz + ct}, land: rl ? {r: rh, rl, z: cz, up: -H.bevel} : null};
    /* housed: sun 1's hub stands under sun 2 as the cap does over it, its top the cap's
     * clearance below sun 2, and only a beveled land round the pin reaching up toward it */
    const hubR = D.HZ ? D.HZ.layout.hubRadius : 0;
    if (hubR > rh) {
      const top = Math.max(z1, z2 - SR.CARRIER.clear), hl = landEdge(rh, bore, hubR);
      const hland = hl && top > z1 ? {r: rh, rl: hl, z: top, up: Math.min(H.bevel, z2 - top - 0.05)} : null;
      f.sun.hub = {r: rh, rOut: hubR, z0: z1, z1: top, land: hland};
      f.sun.sun1Hole.z1 = hland ? top + hland.up : top;
    }
  }
  if (D.carrier === "pin" && D.pin > 0) {
    const c = SR.carrierPlate(D.S1, D.P1, D.S2, D.P2, D.m1, D.sh, D.pin), rh = press(c.pin);
    const lined = !D.needle && D.rbo > D.rb + 1e-9;
    /* the land meets the lining's end when lined, else the planet just past its bore (or
     * past the needle cup's hole), and stays inside the plate */
    const rl = Math.min(D.needle ? D.rbo + LAND_MM : lined ? D.rbo : D.rb + LAND_MM, c.hole + c.rim - H.bevel - 0.2);
    const at = D.phis.map(p => ({x: D.centerDistance * Math.cos(p), y: D.centerDistance * Math.sin(p)}));
    f.carrier = {c, plates: [{z0: -c.z - c.t, z1: -c.z}, {z0: z3 + c.z, z1: z3 + c.z + c.t}],
                 pins: at.map(p => ({x: p.x, y: p.y, r: c.pin, z0: -c.z - c.t, z1: z3 + c.z + c.t})), holes: at.map(p => ({x: p.x, y: p.y, r: rh})),
                 land: H.bevel > 0 && rl > rh ? {r: rh, rl, up: H.bevel} : null};
    f.planet = {bore: D.rb, hole: lined ? Math.max(D.rb, D.rbo + H.lining / 2) : D.rbo, lining: lined ? D.rbo : 0, z0: 0, z1: z3};
  }
  return f;
}

/* pose every member for input angle th, fixed member held at 0 */
function pose(th) {
  const k = kFloat(D.S1, D.P1, D.S2, D.P2), d = drive();
  const q = th / (k[d.inp] - k[d.fix]), wc = -k[d.fix] * q;
  const w = {}; for (const m in k) w[m] = wc + k[m] * q;
  w.planet = wc + q;
  return w;
}

/* ---------- three.js scene ---------- */
let renderer, scene, camera, controls, parts = {}, mats = {};
/* the scene and materials need no WebGL, so the model (and its STL files) builds
 * even where the view can't start */
function initModel() {
  scene = new THREE.Scene();
  const mk = (c, extra) => new THREE.MeshStandardMaterial(Object.assign({color: c, metalness: 0.25, roughness: 0.55}, extra || {}));
  mats = {sun: mk(0xe2a400), ring1: mk(0x8c97a3, {transparent: true}), ring2: mk(0x5b6b7c, {transparent: true}), axle: mk(0x9aa3ab), carrier: mk(0xc9d1d9), bad: mk(0xd9393f), mark: mk(0x101418),
          sleeve: mk(0xb4b2e6, {transparent: true}), shell: mk(0xe06aa0, {transparent: true, opacity: 0.55, roughness: 0.8, metalness: 0}), screw: mk(0x30353b, {metalness: 0.6, roughness: 0.4}), bearing: mk(0x3a6ea5, {metalness: 0.6, roughness: 0.35})};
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
  const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(1, -1.4, 2.2); scene.add(sun);
  const ro = new ResizeObserver(resize); ro.observe(view);
  $("loading").remove();
}
function resize() {
  const v = $("view"), w = v.clientWidth, h = v.clientHeight;
  if (!w || !h) return;  /* hidden, as in a closed pop up: keep the last size */
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
function gearMesh(z, m, z0, z1, mat, x, ha, bore) {
  const shape = new THREE.Shape(outline(z, m, false, x, ha));
  /* bore: a radius, or a hole outline as [x, y] points */
  if (Array.isArray(bore)) shape.holes.push(new THREE.Path(bore.map(([px, py]) => new THREE.Vector2(px, py))));
  else if (bore > 0) { const h = new THREE.Path(); h.absarc(0, 0, bore, 0, TAU, true); shape.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(shape, {depth: z1 - z0, bevelEnabled: false});
  g.translate(0, 0, z0);
  return new THREE.Mesh(g, mat);
}
/* the sleeved planet's core under a shell of thickness d (mm): every point of the tooth
 * at least d from its edge, so the core's tips stay on a circle d inside the tip circle
 * and its flanks run d inside the flanks (made_shape.js erode) */
function inset(pts, d) { return MS.erode(pts.map(p => [p.x, p.y]), d).map(([x, y]) => new THREE.Vector2(x, y)); }
/* the last few cores, by the gear and the shell: every planet of a stage shares one */
const CORES = new Map();
/* How far each sleeved planet's shell stands out, free, past a tooth that just touches
 * its mates (mm, normal to the flank): the squeeze per flank. One shell meets both of
 * that planet's mates, so it takes the larger of their squeezes and no mesh lifts off. */
function sleeveGrow(SLV) {
  const g = {};
  for (const [st, ms] of [[1, ["s1", "r1"]], [2, ["r2", "s2"]]]) {
    const own = ms.filter(k => SLV.meshes[k]).map(k => SLV.meshes[k].d0);
    if (SLV.stages.includes(st)) g[st] = own.length ? Math.max(...own) : SLV.preload;
  }
  return g;
}
/* a sleeved planet's shell as printed, free: the involute flanks moved out by squeeze
 * mm (normal), plus the drawn backlash, which the shell fills (its mates keep theirs).
 * Moving each flank out by n turns the tooth by n / rb, so it is 2 n / cos(20 deg)
 * thicker on the pitch circle; tip and root circles stay. */
function grownPts(z, m, x, ha, squeeze) {
  const bl = -BL * m - 2 * squeeze / Math.cos(G.profileShift.ALPHA);
  const g = MS.gear(z, m, false, x || 0, ha === undefined ? 1 : ha, MAKE.method, MAKE.tool, bl);
  return MS.outline(g, g.trim ? 12 : 7);
}
function coreOf(z, m, x, ha, outer, d, squeeze) {
  const key = [z, m, x, ha, MAKE.method, MAKE.tool, BL, d, squeeze || 0].join();
  if (!CORES.has(key)) { if (CORES.size > 8) CORES.delete(CORES.keys().next().value); CORES.set(key, inset(outer, d)); }
  return CORES.get(key);
}
/* sleeved planet: solid core, see-through shell, and a lip of the shell's thickness that
 * takes the place of the outer end face (at z0 if lipAtStart, else at z1), so the core
 * is that much shorter. The shell is drawn as printed, free: t thick, grown by its
 * squeeze, so it overlaps its mates by that much */
function sleeveOuter(z, m, x, ha, squeeze) { return grownPts(z, m, x, ha, squeeze).map(([px, py]) => new THREE.Vector2(px, py)); }
function sleevedPlanet(z, m, z0, z1, mat, x, ha, bore, S, lipAtStart, stage) {
  const squeeze = S.grow[stage] || 0, outer = sleeveOuter(z, m, x, ha, squeeze), core = coreOf(z, m, x, ha, outer, S.t, squeeze), grp = new THREE.Group();
  const holed = (pts, holePts) => {
    const sh = new THREE.Shape(pts);
    if (holePts) sh.holes.push(new THREE.Path(holePts));
    else if (bore > 0) { const h = new THREE.Path(); h.absarc(0, 0, bore, 0, TAU, true); sh.holes.push(h); }
    return sh;
  };
  const ext = (sh, a, b) => { const g = new THREE.ExtrudeGeometry(sh, {depth: b - a, bevelEnabled: false}); g.translate(0, 0, a); return g; };
  const t = Math.min(S.t, z1 - z0), c0 = lipAtStart ? z0 + t : z0, c1 = lipAtStart ? z1 : z1 - t;
  const c = new THREE.Mesh(ext(holed(core), c0, c1), mat);
  grp.add(c);
  grp.add(new THREE.Mesh(ext(holed(outer, core.slice().reverse()), c0, c1), mats.shell));
  grp.add(new THREE.Mesh(ext(holed(outer), lipAtStart ? z0 : z1 - t, lipAtStart ? z0 + t : z1), mats.shell));
  grp.material = mat; grp.userData.core = c;
  return grp;
}
function ringMesh(z, m, z0, z1, mat, x) {
  const rout = m * z / 2 + (1.25 + (x || 0)) * m + D.t, shape = new THREE.Shape();
  shape.absarc(0, 0, rout, 0, TAU, false);
  shape.holes.push(new THREE.Path(outline(z, m, true, x)));
  const g = new THREE.ExtrudeGeometry(shape, {depth: z1 - z0, bevelEnabled: false, curveSegments: 96});
  g.translate(0, 0, z0);
  const mesh = new THREE.Mesh(g, mat);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, z1 - z0 + 0.4), mats.mark);
  tab.position.set(rout + 0.6, 0, (z0 + z1) / 2); mesh.add(tab);
  return mesh;
}
/* housed layout pieces */
function tube(rIn, rOut, z0, z1, mat) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, rOut, 0, TAU, false);
  if (rIn > 0) { const h = new THREE.Path(); h.absarc(0, 0, rIn, 0, TAU, true); sh.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 96});
  g.translate(0, 0, z0); return new THREE.Mesh(g, mat);
}
function sector(a0, span, rIn, rOut, z0, z1, mat) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, rOut, a0, a0 + span, false); sh.absarc(0, 0, rIn, a0 + span, a0, true);
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 48});
  g.translate(0, 0, z0); return new THREE.Mesh(g, mat);
}
function block(t, r0, r1, w, z0, z1, mat) {
  const g = new THREE.BoxGeometry(r1 - r0, w, z1 - z0); g.translate((r0 + r1) / 2, 0, (z0 + z1) / 2);
  const m = new THREE.Mesh(g, mat); m.rotation.z = t; return m;
}
/* screw at radius r, angle t: shank z0..z1, pan head on top */
function screw(t, r, sc, z0, z1) {
  const grp = new THREE.Group(), x = r * Math.cos(t), y = r * Math.sin(t);
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(sc.d / 2, sc.d / 2, z1 - z0, 16), mats.screw);
  sh.rotation.x = Math.PI / 2; sh.position.set(x, y, (z0 + z1) / 2);
  const hd = new THREE.Mesh(new THREE.CylinderGeometry(sc.dk / 2, sc.dk / 2, sc.k, 24), mats.screw);
  hd.rotation.x = Math.PI / 2; hd.position.set(x, y, z1 + sc.k / 2);
  grp.add(sh, hd); return grp;
}
/* tube with round holes (x, y, r) through it */
function holedTube(rIn, rOut, z0, z1, mat, holes) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, rOut, 0, TAU, false);
  const h = new THREE.Path(); h.absarc(0, 0, rIn, 0, TAU, true); sh.holes.push(h);
  for (const o of holes) { const p = new THREE.Path(); p.absarc(o.x, o.y, o.r, 0, TAU, true); sh.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 96});
  g.translate(0, 0, z0); return new THREE.Mesh(g, mat);
}
/* box like block(), with a round hole of radius hr at radius rc (none when hr is 0) */
function holedBlock(t, r0, r1, w, z0, z1, mat, rc, hr) {
  const sh = new THREE.Shape();
  sh.moveTo(r0, -w / 2); sh.lineTo(r1, -w / 2); sh.lineTo(r1, w / 2); sh.lineTo(r0, w / 2); sh.lineTo(r0, -w / 2);
  if (hr > 0) { const h = new THREE.Path(); h.absarc(rc, 0, hr, 0, TAU, true); sh.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 32});
  g.translate(0, 0, z0); const m = new THREE.Mesh(g, mat); m.rotation.z = t; return m;
}
/* solid of revolution about z from a closed (r, z) outline, either winding */
function lathe(rz, mat, x, y) {
  let area = 0;
  for (let i = 0; i < rz.length; i++) { const [a, b] = rz[i], [c, d] = rz[(i + 1) % rz.length]; area += a * d - c * b; }
  const pts = (area > 0 ? rz : rz.slice().reverse()).map(([r, z]) => new THREE.Vector2(r, z));
  pts.push(pts[0].clone());
  const g = new THREE.LatheGeometry(pts, 48); g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set(x || 0, y || 0, 0); return m;
}
/* Beveled land round a pin hole on a face at z = zFace, standing `up` mm off it (up < 0:
 * downward): flat from the hole (radius rh) out to rl, then a 45 degree bevel down to the
 * face, and 0.01 mm into the part behind it so no faces coincide. */
function land(rh, rl, up, zFace, mat, x, y) {
  const s = Math.sign(up), b = Math.abs(up), back = zFace - s * 0.01;
  return lathe([[rh, back], [rl + b, back], [rl + b, zFace], [rl, zFace + up], [rh, zFace + up]], mat, x, y);
}
function ringTeeth(z, m, z0, z1, mat, x, rout, rot) {
  const shape = new THREE.Shape(); shape.absarc(0, 0, rout, 0, TAU, false);
  shape.holes.push(new THREE.Path(outline(z, m, true, x)));
  const g = new THREE.ExtrudeGeometry(shape, {depth: z1 - z0, bevelEnabled: false, curveSegments: 96});
  g.translate(0, 0, z0); const mesh = new THREE.Mesh(g, mat); mesh.rotation.z = rot || 0; return mesh;
}
/* ring 1, one-piece ring 2 with its output holes, sleeve, ear screws and the sun 1 hub, as split_ring_parts.py */
function buildHoused(H, z1, z2, z3) {
  const P = H.layout, X = D.sh.x, S = SH.L, ear = H.screws.ear.s, out = H.screws.out.s;
  const r1 = new THREE.Group();
  r1.add(ringTeeth(D.R1, D.m1, 0, z1, mats.ring1, X.r1, P.outerRadius, D.r1r),
         tube(P.ring1RootRadius, P.outerRadius, P.zBandBottom, 0, mats.ring1), tube(P.ringLipInnerRadius, P.outerRadius, P.zRing1Bottom, P.zBandBottom, mats.ring1),
         tube(P.pocketRadius, P.ring1RootRadius, P.zBandBottom, P.zPocketWall1Top, mats.ring1));
  /* ear holes from the top: through the ear, or blind; tapped, or for a heat-set insert */
  const earHoleBottom = P.zEarTop - Math.min(P.earThickness, Math.max(0, P.earHole.depth));
  for (const t of P.earAngles) {
    if (earHoleBottom > P.zRing1Bottom + 1e-9) r1.add(block(t, P.outerRadius - 1, P.earTipRadius, P.earWidth, P.zRing1Bottom, earHoleBottom + 0.01, mats.ring1));
    if (earHoleBottom < P.zEarTop - 1e-9) r1.add(holedBlock(t, P.outerRadius - 1, P.earTipRadius, P.earWidth, earHoleBottom, P.zEarTop, mats.ring1, P.earScrewRadius, P.earHole.d / 2));
  }
  const r2 = new THREE.Group();
  r2.add(ringTeeth(D.R2, D.m2, z2, z3, mats.ring2, X.r2, P.ring2OuterRadius),
         tube(P.ring2RootRadius, P.ring2OuterRadius, z3, P.zGrooveBottom, mats.ring2), tube(P.ring2RootRadius, P.grooveRadius, P.zGrooveBottom, P.zGrooveTop, mats.ring2),
         tube(P.ring2RootRadius, P.ring2OuterRadius, P.zGrooveTop, P.zBandTop, mats.ring2));
  // top over the carrier, pocket wall round the top plate, and the blind tapped output holes
  const oh = P.outputAngles.map(t => ({x: P.outputScrewRadius * Math.cos(t), y: P.outputScrewRadius * Math.sin(t), r: P.outHole.d / 2}));
  const outHoleBottom = P.zTop - Math.min(P.topThickness, P.outputHoleDepth);
  if (outHoleBottom > P.zBandTop + 1e-9) r2.add(tube(P.ringLipInnerRadius, P.ring2OuterRadius, P.zBandTop, outHoleBottom + 0.01, mats.ring2));
  r2.add(holedTube(P.ringLipInnerRadius, P.ring2OuterRadius, outHoleBottom, P.zTop, mats.ring2, P.outputHoleDepth > 0 ? oh : []),
         tube(P.pocketRadius, P.ring2RootRadius + 0.01, P.zPocketWall2Bottom, P.zBandTop, mats.ring2));
  const sl = new THREE.Group(), K = P.earAngles.length, gapAngle = S.segmentGap / 2 / P.outerRadius;
  for (let k = 0; k < K; k++) {
    const a0 = TAU * k / K + gapAngle, span = TAU / K - 2 * gapAngle;
    sl.add(sector(a0, span, P.sleeveInnerRadius, P.sleeveOuterRadius, P.zEarTop, P.zTop, mats.sleeve),
           sector(a0, span, P.sleeveLipInnerRadius, P.sleeveInnerRadius + 0.01, P.zGrooveBottom + S.lipAxialPlay, P.zGrooveTop - S.lipAxialPlay, mats.sleeve),
           holedBlock(P.earAngles[k], P.sleeveOuterRadius - 0.01, P.earTipRadius, P.earWidth, P.zEarTop, P.zEarTop + P.footThickness, mats.sleeve, P.earScrewRadius, P.footHoleDiameter / 2));
  }
  /* bought: ear screws (shortest standard length that takes all the thread) and inserts */
  const esc = new THREE.Group(), oin = new THREE.Group(), zHead = P.zEarTop + P.footThickness;
  const insert = (x, y, h, s, zTop) => { const m = tube(s.d / 2, h.d / 2, zTop - h.insert.L, zTop, mats.screw); m.position.set(x, y, 0); return m; };
  for (const t of P.earAngles) {
    esc.add(screw(t, P.earScrewRadius, ear, zHead - (P.earScrewLength || zHead - P.zRing1Bottom), zHead));
    if (P.earHole.kind === "insert") esc.add(insert(P.earScrewRadius * Math.cos(t), P.earScrewRadius * Math.sin(t), P.earHole, ear, P.zEarTop));
  }
  if (P.outHole.kind === "insert") for (const o of oh) oin.add(insert(o.x, o.y, P.outHole, out, P.zTop));
  /* the hub under sun 2, with the sun pin's press hole through it and the land on top */
  const HB = D.fit.sun ? D.fit.sun.hub : null;
  if (HB) {
    if (HB.z1 > HB.z0) parts.s1.add(tube(HB.r, HB.rOut, HB.z0 - 0.01, HB.z1, mats.sun));
    if (HB.land) parts.s1.add(land(HB.land.r, HB.land.rl, HB.land.up, HB.land.z, mats.sun));
  } else if (!D.fit.sun) parts.s1.add(tube(0, P.hubRadius, z1 - 0.01, z2 - SR.CARRIER.clear, mats.sun));
  Object.assign(parts, {r1, r2, sl, esc}, oin.children.length ? {oin} : {});
}
const SHOW = {};
const GROUPS = [["r1", "Ring 1"], ["r2", "Ring 2"], ["sl", "Sleeve"], ["c", "Carrier"], ["planets", "Planets"], ["s1", "Sun 1"], ["s2", "Sun 2"], ["screws", "Screws"], ["bearings", "Bearings"]];
function groupObjs(k) {
  /* the planets' own meshes, so the bearings inside can show while the planets are hidden */
  if (k === "planets") return [].concat(...Object.keys(parts).filter(n => /^planet/.test(n)).map(n => parts[n].children.filter(c => c !== parts[n].userData.bearings)));
  if (k === "s2") return [parts.s2, parts.sp].filter(Boolean);
  if (k === "screws") return [parts.esc, parts.oin].filter(Boolean);
  if (k === "bearings") return Object.keys(parts).filter(n => /^planet/.test(n)).map(n => parts[n].userData.bearings).filter(Boolean);
  return parts[k] ? [parts[k]] : [];
}
function applyShow() { for (const [k] of GROUPS) for (const o of groupObjs(k)) o.visible = SHOW[k] !== false; }
function showBoxes() {
  const box = $("showparts"); if (!box) return;
  box.innerHTML = GROUPS.filter(([k]) => groupObjs(k).length).map(([k, n]) =>
    '<label><input type="checkbox" data-k="' + k + '"' + (SHOW[k] !== false ? " checked" : "") + ">" + n + "</label>").join("");
  box.querySelectorAll("input").forEach(el => el.addEventListener("change", () => { SHOW[el.dataset.k] = el.checked; applyShow(); }));
  applyShow();
}
function build() {
  for (const k in parts) { const o = parts[k]; scene.remove(o); o.traverse(c => { if (c.geometry) c.geometry.dispose(); }); }
  parts = {};
  if (!D) return;
  const GAP = D.gap, z1 = D.h, z2 = D.h + GAP, z3 = 2 * D.h + GAP;
  const X = D.sh.x, HA = D.sh.ha;
  /* sun 1: solid under the sun pin's blind hole, and the hole from there up */
  const F = D.fit, SP = F.sun;
  const sunSolidTop = SP ? SP.sun1Hole.z0 : z1, SF = D.shaft, shaftTop = SF ? Math.min(SF.depth, sunSolidTop - 0.3) : 0;
  if (SF && shaftTop > 0) {
    /* input shaft hole from the bottom face, solid above it; the shaft is drawn as bought */
    parts.s1 = gearMesh(D.S1, D.m1, 0, shaftTop, mats.sun, X.s1, HA.s1, G.splitShaft.hole(SF, SF.fit));
    parts.s1.add(gearMesh(D.S1, D.m1, shaftTop - 0.01, sunSolidTop, mats.sun, X.s1, HA.s1, 0));
    const sh = new THREE.Shape(SF.outline.map(([px, py]) => new THREE.Vector2(px, py))), len = Math.max(10, 2 * D.h);
    const g = new THREE.ExtrudeGeometry(sh, {depth: len, bevelEnabled: false}); g.translate(0, 0, shaftTop - len);
    parts.s1.add(new THREE.Mesh(g, mats.screw));
  } else parts.s1 = gearMesh(D.S1, D.m1, 0, sunSolidTop, mats.sun, X.s1, HA.s1, 0);
  if (SP) parts.s1.add(gearMesh(D.S1, D.m1, SP.sun1Hole.z0 - 0.01, z1, mats.sun, X.s1, HA.s1, SP.sun1Hole.r));
  if (D.HZ) buildHoused(D.HZ, z1, z2, z3);
  else {
    parts.r1 = ringMesh(D.R1, D.m1, 0, z1, mats.ring1, X.r1);
    parts.r2 = ringMesh(D.R2, D.m2, z2, z3, mats.ring2, X.r2);
  }
  if (D.sun2) parts.s2 = gearMesh(D.S2, D.m2, z2, z3, mats.sun, X.s2, HA.s2, SP ? SP.sun2Bore.r : 0);
  if (SP) {
    /* sun 2 holder: pin from the bottom of sun 1's hole, through sun 2, flush with the top
     * of a cap 0.5 mm over sun 2. The cap touches sun 2 only on a beveled land round the pin */
    const grp = new THREE.Group(), pn = SP.pin, cp = SP.cap;
    const pm = new THREE.Mesh(new THREE.CylinderGeometry(pn.r, pn.r, pn.z1 - pn.z0, 24), mats.axle);
    pm.rotation.x = Math.PI / 2; pm.position.z = (pn.z0 + pn.z1) / 2; grp.add(pm);
    grp.add(lathe([[cp.r, cp.z0], [cp.rOut, cp.z0], [cp.rOut, cp.z1], [cp.r, cp.z1]], mats.carrier));
    if (SP.land) grp.add(land(SP.land.r, SP.land.rl, SP.land.up, SP.land.z, mats.carrier));
    parts.sp = grp;
  }
  const hues = [0x2a9d8f, 0x3d7dd8, 0x8e5bd6, 0xd0603a, 0x3fa34d, 0xb8478f, 0x5f7f1f, 0x2b6f8f, 0xa66d1d, 0x6a5acd, 0x1f8a70, 0x9b3d3d];
  const axR = SR.AXLE_OF_PLANET_ROOT * Math.min(D.m1 * (D.P1 / 2 - 1.25 + X.p1), D.m2 * (D.P2 / 2 - 1.25 + X.p2));
  D.planets = D.phis.map((f, i) => {
    const grp = new THREE.Group();
    const base = new THREE.MeshStandardMaterial({color: hues[i % hues.length], metalness: 0.25, roughness: 0.5});
    const bore = D.carrier === "pin" && D.pin > 0 ? D.rbo : 0;
    /* a lining's hole in the plastic: its outer diameter plus the lining hole offset */
    const lined = !!(F.planet && F.planet.lining), hole = F.planet ? F.planet.hole : 0;
    const a = D.sleeve && D.sleeve.stages.includes(1) ? sleevedPlanet(D.P1, D.m1, 0, z1, base.clone(), X.p1, HA.p1, hole, D.sleeve, true, 1) : gearMesh(D.P1, D.m1, 0, z1, base.clone(), X.p1, HA.p1, hole);
    const b = D.sleeve && D.sleeve.stages.includes(2) ? sleevedPlanet(D.P2, D.m2, z2, z3, base.clone(), X.p2, HA.p2, hole, D.sleeve, false, 2) : gearMesh(D.P2, D.m2, z2, z3, base.clone(), X.p2, HA.p2, hole);
    a.userData.base = a.material.color.getHex(); b.userData.base = b.material.color.getHex();
    grp.add(a, b);
    if (axR > 0) {
      const sh = new THREE.Shape(); sh.absarc(0, 0, axR, 0, TAU, false);
      if (hole > 0) { const h = new THREE.Path(); h.absarc(0, 0, hole, 0, TAU, true); sh.holes.push(h); }
      const tube = new THREE.ExtrudeGeometry(sh, {depth: GAP + 0.02, bevelEnabled: false, curveSegments: 40});
      tube.translate(0, 0, -(GAP + 0.02) / 2);
      const ax = new THREE.Mesh(tube, mats.axle); ax.userData.planetBody = true;
      ax.position.z = z1 + GAP / 2; grp.add(ax);
    }
    if (D.needle) {
      /* needle bearings: a plain tube (cup + needles) from the pin out to the hole, one
       * centred in each stage's face; bought parts, like the screws */
      const ns = new THREE.Shape(); ns.absarc(0, 0, bore, 0, TAU, false);
      const nh = new THREE.Path(); nh.absarc(0, 0, D.rb, 0, TAU, true); ns.holes.push(nh);
      const C = Math.min(D.needle.C, D.h), bg = new THREE.Group();
      for (const zc of [z1 / 2, z2 + D.h / 2]) {
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(ns, {depth: C, bevelEnabled: false, curveSegments: 40}), mats.bearing);
        m.position.z = zc - C / 2; m.userData.z0 = m.position.z; bg.add(m);
      }
      grp.add(bg); grp.userData.bearings = bg;
    } else if (lined) {
      /* metal lining: a tube from the pin bore out to the hole in the plastic */
      const ls = new THREE.Shape(); ls.absarc(0, 0, bore, 0, TAU, false);
      const lh = new THREE.Path(); lh.absarc(0, 0, D.rb, 0, TAU, true); ls.holes.push(lh);
      grp.add(new THREE.Mesh(new THREE.ExtrudeGeometry(ls, {depth: z3, bevelEnabled: false, curveSegments: 40}), mats.axle));
    }
    scene.add(grp); parts["planet" + i] = grp;
    return {grp, a, b};
  });
  if (D.carrier === "mid" || (D.carrier === "pin" && D.pin > 0)) {
    /* mid: free plate in the gap, a bearing hole on each joined planet's axle.
     * pin: a plate under stage 1 and one over stage 2, holding a pin through each planet */
    const pin = D.carrier === "pin" ? D.pin : 0;
    const c = SR.carrierPlate(D.S1, D.P1, D.S2, D.P2, D.m1, D.sh, pin), sh = new THREE.Shape();
    sh.absarc(0, 0, c.rOut, 0, TAU, false);
    if (c.rIn > 0) { const h = new THREE.Path(); h.absarc(0, 0, c.rIn, 0, TAU, true); sh.holes.push(h); }
    /* mid: a bearing hole on each axle. pin: a press hole for each pin */
    const holes = pin ? F.carrier.holes : D.phis.map(f => ({x: D.centerDistance * Math.cos(f), y: D.centerDistance * Math.sin(f), r: c.hole}));
    for (const o of holes) { const h = new THREE.Path(); h.absarc(o.x, o.y, o.r, 0, TAU, true); sh.holes.push(h); }
    const g = new THREE.ExtrudeGeometry(sh, {depth: c.t, bevelEnabled: false, curveSegments: 64});
    const grp = new THREE.Group();
    if (!pin) { const mesh = new THREE.Mesh(g, mats.carrier); mesh.position.z = z1 + c.z; grp.add(mesh); }
    else {
      const lo = new THREE.Mesh(g, mats.carrier), hi = new THREE.Mesh(g.clone(), mats.carrier);
      lo.position.z = -c.z - c.t; hi.position.z = z3 + c.z; grp.add(lo, hi);
      /* The plates touch the planets only on a beveled land round each pin: on the
       * lining's end when lined, else just past the bore (or the needle cup's hole) */
      /* pins run through both plates, flush with their outer faces */
      const LD = F.carrier.land;
      for (const q of F.carrier.pins) {
        const pm = new THREE.Mesh(new THREE.CylinderGeometry(q.r, q.r, q.z1 - q.z0, 24), mats.axle);
        pm.rotation.x = Math.PI / 2; pm.position.set(q.x, q.y, (q.z0 + q.z1) / 2); grp.add(pm);
        if (LD) { lo.add(land(LD.r, LD.rl, LD.up, c.t, mats.carrier, q.x, q.y)); hi.add(land(LD.r, LD.rl, -LD.up, 0, mats.carrier, q.x, q.y)); }
      }
    }
    parts.c = grp;
  }
  for (const k of ["s1", "r1", "r2", "s2", "c", "sp", "sl", "esc", "oin"]) if (parts[k]) scene.add(parts[k]);
  const R = D.m2 * D.R2 / 2 + 1.25 * D.m2 + D.t, R1o = D.m1 * D.R1 / 2 + 1.25 * D.m1 + D.t, big = D.HZ ? D.HZ.layout.earTipRadius : Math.max(R, R1o);
  showBoxes();
  if (!camera) return;
  controls.target.set(0, 0, z3 / 2);
  camera.position.set(big * 1.6, -big * 2.2, z3 / 2 + big * 1.6);
  camera.near = big / 50; camera.far = big * 40; camera.updateProjectionMatrix();
  controls.update();
}

/* ---------- checks ---------- */
function analyse() {
  const w = pose(theta), N = D.N, res = {err: [], worst: 0};
  for (let i = 0; i < N; i++) {
    const f = D.phis[i] + w.c, pr1 = D.p1r[i] + w.planet, pr2 = D.p2r[i] + w.planet;
    const e = {s1: sunErr(w.s1, D.S1, pr1, D.P1, f), r1: ringErr(D.r1r + w.r1, D.R1, pr1, D.P1, f),
               r2: ringErr(w.r2, D.R2, pr2, D.P2, f)};
    if (D.sun2) e.s2 = sunErr(D.s2r + w.s2, D.S2, pr2, D.P2, f);
    res.err.push(e);
    for (const v of Object.values(e)) res.worst = Math.max(res.worst, Math.abs(v));
  }
  res.gap1 = 2 * D.centerDistance * Math.sin(Math.PI / N) - D.m1 * (D.P1 + 2);
  res.gap2 = 2 * D.centerDistance * Math.sin(Math.PI / N) - D.m2 * (D.P2 + 2);
  return res;
}
function renderChecks() {
  const ch = $("checks"), d = drive();
  /* tooth count and shift problems show in the Design box, where they are set */
  const designErrs = D ? D.sh.problems.map(pr => pr.text + ".") : ["Enter whole tooth counts of 3 or more and at least 2 planets."];
  $("designerr").hidden = !designErrs.length; $("designerr").textContent = designErrs.join(" ");
  if (!D) { ch.innerHTML = "<li><span>Enter whole tooth counts of 3 or more and at least 2 planets.</span><span></span></li>"; return; }
  const de = showDriveErr();
  if (de) { $("bigratio").textContent = "none"; ch.innerHTML = '<li><span class="bad">' + de + "</span><span></span></li>"; return; }
  const kx = kExact(D.S1, D.P1, D.S2, D.P2), rx = fdiv(fsub(kx[d.out], kx[d.fix]), fsub(kx[d.inp], kx[d.fix]));
  const r = Number(rx.n) / Number(rx.d), a = analyse(), w = pose(theta);
  const meas = theta ? (w[d.out] - w[d.fix]) / (w[d.inp] - w[d.fix]) : null;
  $("bigratio").textContent = fmtRatio(r, 6);
  const as1 = (D.S1 + D.R1) % D.N === 0, as2 = (D.S2 + D.R2) % D.N === 0;
  const offs = D.phis.map((f, i) => ((((D.p2r[i] - D.p1r[i]) * 180 / Math.PI) % 360) + 360) % 360);
  const ok = (b, t) => '<span class="' + (b ? "good" : "bad") + '">' + t + "</span>";
  const okN = []; for (let n = 2; n <= 12; n++) if (!fits(D.S1, D.P1, D.S2, D.P2, n, D.sun2, D.sh).length) okN.push(n);
  const why = fits(D.S1, D.P1, D.S2, D.P2, D.N, D.sun2, D.sh);
  $("warn").hidden = !why.length;
  if (why.length) {
    $("warntxt").textContent = "This design does not fit " + D.N + " planets: " + why.join(", ") + ".";
    $("warnbtn").textContent = "Find " + D.N + "-planet designs near " + fmtRatio(r, 6);
    $("warnbtn").onclick = () => {
      $("sn").value = Math.min(12, Math.max(2, D.N)); $("tgt").value = targetText(r);
      search(); save(); $("res").scrollIntoView({block: "nearest"}); $("res").focus();
    };
  }
  const rows = [
    ["Exact ratio", rx.n + "/" + rx.d],
    ["Ring teeth", "ring 1 " + D.R1 + ", ring 2 " + D.R2],
    ["Module 2 for equal center distance", D.m2.toFixed(4) + " mm"],
    ["Planet center distance", D.centerDistance.toFixed(3) + " mm"],
    ["Profile shift, modules", "sun 1 " + fx(D.sh.x.s1) + ", P1 " + fx(D.sh.x.p1) + ", ring 1 " + fx(D.sh.x.r1) + ", P2 " + fx(D.sh.x.p2) + (D.sun2 ? ", sun 2 " + fx(D.sh.x.s2) : "") + ", ring 2 " + fx(D.sh.x.r2)],
    ["Mesh angle", D.sh.awDeg.toFixed(1) + "&deg;"],
    ["Contact ratio", ["s1", "r1", "r2"].concat(D.sun2 ? ["s2"] : []).map(k => ok(D.sh.eps[k] >= SR.MIN_CONTACT, EPSN[k] + " " + D.sh.eps[k].toFixed(2))).join(", ")],
    ...(SHNONE ? [['<span class="bad">No shift from 0 to 1 avoids undercut, pointed tips and low contact for these teeth. Bigger planets help.</span>', ""]] : []),
    ...D.sh.problems.map(pr => ['<span class="bad">' + pr.text + "</span>", ""]),
    ["Stage 1 assembles, (sun 1 + ring 1) / planets", ok(as1, as1 ? "yes" : "no")],
    ["Stage 2 assembles with sun 2", D.sun2 ? ok(as2, as2 ? "yes" : "no") : "no sun 2"],
    ["Stage 1 planet tip gap", ok(a.gap1 > 0.25 * D.m1, a.gap1.toFixed(2) + " mm")],
    ["Stage 2 planet tip gap", ok(a.gap2 > 0.25 * D.m2, a.gap2.toFixed(2) + " mm")],
    ["Worst tooth phase error now", ok(a.worst < 1e-6, a.worst.toFixed(4) + " teeth")],
    ["Ratio measured from the posed model", meas === null ? "turn the input" : ok(Math.abs(meas - r) <= 1e-9 * Math.max(1, Math.abs(r)), fmtRatio(meas))],
    ["P2 offset from P1, by planet", offs.map(o => o.toFixed(1)).join(", ") + " deg"],
    ["Planet counts this design fits", okN.length ? okN.join(", ") : '<span class="bad">none from 2 to 12</span>'],
    ["Undercut", (() => { const u = D.sh.problems.filter(pr => pr.kind === "undercut").length; return u ? '<span class="bad">' + u + " gear" + (u > 1 ? "s" : "") + "</span>" : ok(true, "none"); })()],
    ['<span class="tip" title="Shape the tool makes: the efficiency and checks use it, and the 3D view draws it">Made shape</span>', (() => {
      const M = STR && STR.result.made;
      if (!M) return "as drawn";
      const gs = Object.values(M.gears), tipMm = Math.max(...gs.map(g => g.tipLoss)), rootMm = Math.max(...gs.map(g => g.rootRise));
      const gone = gs.some(g => g.gone);
      return (gone ? '<span class="bad">teeth thinner than the tool</span>' : M.method === "print" ? "tips up to " + UN.fmt(tipMm, 3) + " mm shorter" : "roots filled up to " + UN.fmt(rootMm, 3) + " mm");
    })()],
    ['<span class="tip" title="Carrier held in slots in ring 1 and ring 2, sleeve holding ring 2 on ring 1, ring 1 ears for a housing, output holes in ring 2. Turned through every direction and upside down in Genesis (split_ring_genesis.py) without any part leaving its place">Housing</span>',
     D.HZ ? ok(true, "complete configuration: carrier slots, sleeve, ring 1 ears, " + D.HZ.screws.out.n + " output holes; held together in the Genesis hold and flip tests (12-8-22-14 and 25-37-20-34)")
          : "not modeled for this drive; only sun 1 in, ring 1 held, ring 2 out with a pin carrier"]
  ];
  ch.innerHTML = rows.map(([l, v]) => "<li><span>" + l + "</span><span>" + v + "</span></li>").join("");
  D.flags = a;
}

/* ---------- size and strength (split_ring/split_ring_calc.js) ---------- */
let STR = null;
const LOCK = {tin: false, tout: true, m1: false, od: false, h: true, t: false};
const PAIRS = {tin: "tout", tout: "tin", m1: "od", od: "m1"};
const KIND = {dmax: "length", sshs: "length", sroot: "length", pin: "length", lint: "length", tool: "length", tin: "torque", tout: "torque", m1: "length", od: "length", h: "length", t: "length", tsf: "plain", ks: "plain", swall: "length", nozzle: "length", slvt: "length", slvp: "length", slvtol: "length", mill: "length", sedge: "length", exy: "length", oxy: "length", edep: "length", odep: "length", shs: "length", shd: "length", shz: "length", shf: "length", phole: "length", lhole: "length", bevel: "length",
              gE: "pressure", gB: "pressure", gC: "pressure", gH: "temp", gK: "plain", pY: "pressure", pK: "plain", cK: "plain", rpm: "speed", mu: "plain", amb: "temp", hc: "plain", mp: "power", mj: "inertiaCm", lj: "inertiaM", ol: "percent", ov: "viscosity", tmin: "time", tmax: "time", mmin: "length", life: "hours"};
const UNIT = {};
function setLock(f, on) {
  LOCK[f] = on;
  const b = page.querySelector('button.lock[data-f="' + f + '"]');
  b.setAttribute("aria-pressed", on ? "true" : "false"); b.setAttribute("aria-label", on ? "Locked" : "Auto");
  b.title = on ? "Locked" : "Auto: sized to target"; b.textContent = on ? "\u{1F512}" : "\u{1F513}";
  if (on && PAIRS[f]) setLock(PAIRS[f], false);
  if (!on && (f === "tin" || f === "tout") && !LOCK[PAIRS[f]]) setLock(PAIRS[f], true);
}
/* read a field: value in base units, or undefined if empty; marks bad input */
function val(id, need) {
  const el = $(id), txt = el.value.trim();
  el.classList.remove("badin"); el.title = "";
  if (!txt) { if (need) el.classList.add("badin"); return undefined; }
  try {
    const r = UN.parse(txt, KIND[id]);
    if (!isFinite(r.value)) throw new Error("not a number");
    if (r.unit) UNIT[id] = UN.displayName(KIND[id], r.unit);
    return r.value;
  } catch (e) { el.classList.add("badin"); el.title = String(e.message || e); return null; }
}
function show(id, v) { $(id).value = UN.format(v, KIND[id], UNIT[id], 4); $(id).classList.remove("badin"); }
/* fields with an auto or default value: open lock = the field shows that value and follows
 * it; typing a value, or closing the lock, keeps yours. Opening it goes back to auto. */
const SOFT = {nozzle: false, mill: false, swall: false, slvp: false, pin: false, gE: false, gB: false, gC: false, gH: false, gK: false, pY: false, pK: false, cK: false,
              phole: false, lhole: false, bevel: false, edep: false, odep: false, shp: false, shs: false, shd: false, shz: false, shf: false,
              lo: false, hi: false, fine: false, sshs: false, sroot: false, sedge: false, mmin: false, escr: false, oscr: false};
function setSoft(f, on) {
  SOFT[f] = on;
  const b = page.querySelector('button.lock[data-f="' + f + '"]');
  b.setAttribute("aria-pressed", on ? "true" : "false"); b.setAttribute("aria-label", on ? "Locked" : "Auto");
  b.title = on ? "Locked: yours" : "Auto"; b.textContent = on ? "\u{1F512}" : "\u{1F513}";
}
function soft(id, text) { if (!SOFT[id]) { $(id).value = text; $(id).classList.remove("badin"); $(id).title = ""; } }
const softVal = id => (SOFT[id] ? val(id) : undefined);
/* auto sleeve side: what the other side came to */
function autoSide(q) {
  const o = (q.tried || []).find(x => x.side !== q.pick);
  if (!o) return " (auto)";
  return " (auto; " + o.side + (o.pass ? ": " + UN.format(o.od, "length", UNIT.od, 3) + ", " + UN.fmt(100 * o.eff, 3) + "%" : " fails") + ")";
}
let matsFilled = false;
function fillMaterials() {
  for (const [id, def, list] of [["gmat", "PETG (Ultimaker)", MA.MATERIALS], ["pmat", MA.DEFAULT_METAL, MA.PIN_MATERIALS]]) {
    const names = Object.keys(list), cur = $(id).value || def;
    $(id).innerHTML = names.map(n => '<option value="' + n + '">' + n + '</option>').join("");
    $(id).value = names.includes(cur) ? cur : def;
  }
  /* carrier plates and bore linings: printed (or none), else one of the pin metals */
  for (const [id, none] of [["cmat", "Printed (gear)"], ["lin", "None"]]) {
    const cur = matsFilled ? $(id).value : MA.DEFAULT_METAL;
    $(id).innerHTML = '<option value="">' + none + '</option>' + Object.keys(MA.PIN_MATERIALS).map(n => '<option value="' + n + '">' + n + '</option>').join("");
    $(id).value = cur in MA.PIN_MATERIALS ? cur : "";
  }
  {
    const names = Object.keys(SL.SLEEVE_MATERIALS), cur = $("slvmat").value || SL.DEFAULT_SLEEVE;
    $("slvmat").innerHTML = names.map(n => '<option value="' + n + '">' + n + (SL.SLEEVE_MATERIALS[n].est.length ? " (est.)" : "") + '</option>').join("");
    $("slvmat").value = names.includes(cur) ? cur : SL.DEFAULT_SLEEVE;
  }
  matsFilled = true;
}
function plateMaterial(gearMat) {
  const n = $("cmat").value, base = n ? MA.resolvePin(n) : {name: "printed", k: gearMat.k};
  soft("cK", String(base.k));
  const k = softVal("cK");
  return {name: base.name, k: k > 0 ? k : base.k, yield: base.yield};
}
function liningIn() {
  if ($("brg").value === "needle") return null;
  const n = $("lin").value, t = val("lint");
  return n && t > 0 ? {mat: MA.resolvePin(n), t} : null;
}
function pinMaterial() {
  const base = MA.resolvePin($("pmat").value);
  soft("pY", UN.format(base.yield, "pressure", UNIT.pY || "MPa", 3));
  soft("pK", String(base.k));
  return MA.resolvePin($("pmat").value, {yield: softVal("pY"), k: softVal("pK")});
}
function material(sel, e, b, c, h, k) {
  const base = MA.resolve($(sel).value);
  soft(e, UN.format(base.E, "pressure", UNIT[e] || "GPa", 4));
  soft(b, UN.format(base.bendAllow, "pressure", UNIT[b] || "MPa", 3));
  soft(c, UN.format(base.contactAllow, "pressure", UNIT[c] || "MPa", 3));
  soft(h, String(base.heat));
  soft(k, String(base.k));
  return MA.resolve($(sel).value, {E: softVal(e), bendAllow: softVal(b), contactAllow: softVal(c), heat: softVal(h), k: softVal(k)});
}
/* efficiency against outer diameter, from the last Max efficiency run */
let OPT = null, FRONT = null;
function drawFront(F) {
  const box = $("optbox");
  if (!F) { box.hidden = true; return; }
  box.hidden = false; $("optmsg").textContent = F.text;
  const P = F.pts, svg = $("effchart");
  /* one OD is no trade to pick from: no chart */
  svg.style.display = P.length < 2 ? "none" : "";
  if (P.length < 2) { svg.innerHTML = ""; return; }
  const at = P.find(q => q.m1 === F.picked.m1 && q.b === F.picked.b) || F.best;
  /* the axes hold every dot: curve, start and now */
  const all = P.concat([F.before], at ? [at] : []);
  const x0 = Math.min(...all.map(q => q.od)), x1 = Math.max(...all.map(q => q.od)), y0 = Math.min(...all.map(q => q.eff)), y1 = Math.max(...all.map(q => q.eff));
  const X = v => 40 + 250 * (Math.log(v) - Math.log(x0)) / (Math.log(x1) - Math.log(x0) || 1), Y = v => 125 - 115 * (v - y0) / (y1 - y0 || 1);
  const pct = v => UN.fmt(100 * v, 3) + "%", mm = v => UN.fmt(v, 3);
  let h = '<g stroke="currentColor" stroke-opacity=".35"><line x1="40" y1="125" x2="290" y2="125"/><line x1="40" y1="10" x2="40" y2="125"/></g>' +
    '<g font-size="10" fill="currentColor"><text x="36" y="14" text-anchor="end">' + pct(y1) + '</text><text x="36" y="125" text-anchor="end">' + pct(y0) + '</text>' +
    '<text x="40" y="140">' + mm(x0) + ' mm</text><text x="290" y="140" text-anchor="end">' + mm(x1) + ' mm OD</text></g>' +
    '<polyline fill="none" stroke="#e0b800" stroke-width="2" points="' + P.map(q => X(q.od).toFixed(1) + "," + Y(q.eff).toFixed(1)).join(" ") + '"/>';
  P.forEach((q, i) => { h += '<circle data-i="' + i + '" cx="' + X(q.od).toFixed(1) + '" cy="' + Y(q.eff).toFixed(1) + '" r="5" fill="#e0b800" fill-opacity=".25" style="cursor:pointer"><title>' + pct(q.eff) + ", " + mm(q.od) + ' mm</title></circle>'; });
  h += '<circle cx="' + X(F.before.od).toFixed(1) + '" cy="' + Y(F.before.eff).toFixed(1) + '" r="4" fill="#c62f35"><title>Start</title></circle>';
  if (at) h += '<circle cx="' + X(at.od).toFixed(1) + '" cy="' + Y(at.eff).toFixed(1) + '" r="5" fill="#1f8a4c"><title>Now</title></circle>';
  svg.innerHTML = h;
}
function pickFront(i) { if (FRONT && FRONT.pts[i]) { OPT = {pick: FRONT.pts[i]}; refresh(); } }
/* hole options, mm: the housing's screw holes ({insert, xy, through, depth} for the ears
 * and the output face; depth null = auto), the pin and lining hole offsets (hole minus
 * metal diameter) and the face bevel on the carrier plates and the sun 2 cap */
const BEVEL_MM = 0.3, LAND_MM = 1;
let HOLES = {ear: {insert: false, xy: 0, through: true, depth: null}, out: {insert: false, xy: 0, through: false, depth: null}, pin: 0, lining: 0, bevel: BEVEL_MM, notes: []};
function holeOpts() {
  const method = $("make").value, inserts = method !== "cnc", press = method === "cnc" ? -0.01 : 0, notes = [];
  for (const id of ["eins", "oins", "inslab"]) $(id).hidden = !inserts;
  soft("phole", fx(press)); soft("lhole", fx(press)); soft("bevel", fx(BEVEL_MM));
  const num = id => { const v = val(id); return Number.isFinite(v) ? v : 0; };
  const off = id => { const v = softVal(id); return Number.isFinite(v) ? v : press; };
  let bevel = softVal("bevel");
  if (!Number.isFinite(bevel)) bevel = BEVEL_MM;
  /* the land takes up end play; leave 0.1 mm of it */
  const most = SR.CARRIER.clear - 0.1;
  if (bevel < 0) { notes.push("Bevel under 0 mm: flat faces"); bevel = 0; }
  if (bevel > most) { notes.push("Bevel held to " + fx(most) + " mm: 0.1 mm under the " + fx(SR.CARRIER.clear) + " mm end play"); bevel = most; }
  const joint = e => {
    const through = $(e + "thru").checked, depth = softVal(e + "dep");
    $(e + "dep").disabled = through; page.querySelector('button.lock[data-f="' + e + 'dep"]').disabled = through;
    return {insert: inserts && $(e + "ins").checked, xy: num(e + "xy"), through, depth: Number.isFinite(depth) ? depth : null};
  };
  HOLES = {ear: joint("e"), out: joint("o"), pin: off("phole"), lining: off("lhole"), bevel, notes};
  return HOLES;
}
/* moduleHint (mm, optional): a module 1 the auto nozzle and end mill must suit, from a
 * pass the max diameter capped */
function sizeDesign(moduleHint) {
  holeOpts();
  const shown = STR;  /* what the page showed before this sizing */
  STR = null;
  const g = id => Math.round(+$(id).value);
  const S1 = g("s1"), P1 = g("p1"), S2 = g("s2"), P2 = g("p2"), N = g("n"), d = drive(), sun2 = $("sun2").checked;
  const msg = $("sizemsg"); msg.textContent = "";
  if ([S1, P1, S2, P2].some(v => !(v >= 3)) || !(N >= 2) || !driveOk(d)) return;
  const r = SR.ratioOf(SR.kOf(S1, P1, S2, P2), d);
  if (!isFinite(r) || r === 0) { msg.textContent = "This drive has no ratio."; return; }
  const gearMat = material("gmat", "gE", "gB", "gC", "gH", "gK"), pinMat = pinMaterial(), plateMat = plateMaterial(gearMat), lining = liningIn();
  const rpm = val("rpm"), mu = val("mu"), amb = val("amb"), hc = val("hc");
  const target = val("tsf"), ks = val("ks"), m1 = val("m1"), od = val("od"), b = val("h"), t = val("t");
  const method = $("make").value, screwEdge = SOFT.sedge && $("sedge").value.trim() ? val("sedge") : null;  /* null = by screw size */
  const usesNozzle = method !== "cnc", usesMill = method !== "print";
  $("nozzlebox").hidden = !usesNozzle; $("millbox").hidden = !usesMill;
  const typed = id => (SOFT[id] && $(id).value.trim() ? val(id) : null);  /* null = auto */
  const nozzleIn = usesNozzle ? typed("nozzle") : null, millIn = usesMill ? typed("mill") : null;
  const toolBad = (usesNozzle && nozzleIn !== null && !(nozzleIn > 0)) || (usesMill && millIn !== null && !(millIn > 0));
  const Tin = val("tin", LOCK.tin), Tout = val("tout", LOCK.tout);
  const good = x => x > 0;
  const T = LOCK.tin ? Tin : Tout;
  if (!good(T)) { msg.textContent = "Enter the " + (LOCK.tin ? "input" : "output") + " torque, like 5 Nm."; return; }
  if (!good(target) || !good(ks)) { msg.textContent = "Target SF and load sharing must be above 0."; return; }
  const swallIn = typed("swall");
  if ((swallIn !== null && !good(swallIn)) || (screwEdge !== null && !good(screwEdge))) { msg.textContent = "Smallest wall and screw edge must be above 0 mm, or unlocked for auto."; return; }
  if (toolBad) { msg.textContent = "Nozzle and end mill must be above 0 mm, or unlocked for auto."; return; }
  /* with a max diameter, the auto shift is one the search box's tool makes in it */
  const tool = searchTool(), room = TEETH && TEETH.rootDiameter, ratio12 = (S1 + P1) / (S2 + P2);
  const fitSmall = room > 0 ? SR.fitModule1(S1, P1, S2, P2, room) * Math.min(1, ratio12) : 0;
  const need = fitSmall > 0 && tool > 0 ? Object.assign(x => SR.smallestModule({S1, P1, S2, P2, shift: x, sun2}, method, tool) / fitSmall, {key: [method, tool, fitSmall].join("/")}) : null;
  const shift = pickShift(S1, P1, S2, P2, N, d, good(mu) ? mu : 0, sun2, need), sh0 = SR.shiftSet(S1, P1, S2, P2, shift, sun2, N);
  const p = {S1, P1, S2, P2, N, sun2, shift, carrier: ctype(), pin: pinMm(), target, drive: d, loadShare: ks, nearTip: $("tip").checked, gearMat, pinMat, plateMat, lining,
             m1: good(m1) ? m1 : 1, b: good(b) ? b : 8, t: good(t) ? t : 3,
             rpm: good(rpm) ? rpm : 0, mu: good(mu) ? mu : 0, ambient: isFinite(amb) ? amb : 25, heatLimit: gearMat.heat, housingH: good(hc) ? hc : 0,
             oilLevel: val("ol") > 0 ? val("ol") / 100 : 0, oilCst: val("ov") > 0 ? val("ov") : 32,
             minModule: 0, speedUp: {min: val("tmin") > 0 ? val("tmin") : 0, max: val("tmax") > 0 ? val("tmax") : 0},
             motor: {powerW: val("mp") > 0 ? val("mp") : 0, rotorJ: val("mj") > 0 ? val("mj") * 1e-4 : 0, loadJ: val("lj") > 0 ? val("lj") : 0},
             bearing: $("brg").value === "needle" ? "needle" : "plain", lifeH: good(val("life")) ? val("life") : 2000,
             smallestWall: swallIn || SR.DEFAULT_SMALLEST_WALL_MM, screwEdge, make: {method: "print+cnc"}};
  /* smallest module: yours, or what the search box's tool makes on these teeth */
  const mminAuto = Math.ceil(1000 * SR.smallestModule({S1, P1, S2, P2, shift, sun2}, method, tool)) / 1000;
  soft("mmin", mminAuto > 0 && isFinite(mminAuto) ? fx(mminAuto) : "");
  p.minModule = SOFT.mmin ? (val("mmin") > 0 ? val("mmin") : 0) : isFinite(mminAuto) ? mminAuto : 0;
  /* sun 1 driven by the motor shaft keeps its root min (search box): a module 1 floor,
   * given as the smaller stage's module (SR moduleFloor) */
  const sunRootPerModule = S1 / 2 - 1.25 + (sh0.x.s1 || 0);
  if (d.inp === "s1" && ROOT.min > 0 && sunRootPerModule > 0)
    p.minModule = Math.max(p.minModule, 1.01 * ROOT.min / 2 / sunRootPerModule * Math.min(1, ratio12));
  if (LOCK.tin) p.Tin = Tin; else p.Tout = Tout;
  /* planet sleeves: printed with the planet's nozzle (0.4 mm when it is milled) */
  $("slvrow").hidden = !$("slv").checked;
  if ($("slv").checked) {
    const st = val("slvt"), sp = SOFT.slvp && $("slvp").value.trim() ? val("slvp") : 0, stol = val("slvtol");
    if (!good(st) || !(sp >= 0) || !(stol >= 0)) { msg.textContent = "Sleeve, preload and print error must be 0 mm or more (sleeve above 0)."; return; }
    p.sleeve = {mat: SL.resolveSleeve($("slvmat").value), side: $("slvside").value, t: st, preload: sp, tol: stol, nozzle: usesNozzle && nozzleIn > 0 ? nozzleIn : 0};
  }
  /* tools: a typed size holds; an empty one takes the largest standard size a margin
   * under its limit, at the module sizing gives the drawn teeth */
  const autoNozzle = usesNozzle && nozzleIn === null, autoMill = usesMill && millIn === null;
  let nozzle = usesNozzle ? nozzleIn : 0, mill = usesMill ? millIn : 0;
  if (autoNozzle || autoMill) {
    let m0 = p.m1;
    if (LOCK.od) {
      const c = (S1 + P1) / (S2 + P2), K = 2 * Math.max((2 * P1 + S1) / 2 + 1.25 + sh0.x.r1, c * ((2 * P2 + S2) / 2 + 1.25 + sh0.x.r2));
      m0 = good(od) ? (od - 2 * p.t) / K : p.m1;
    } else if (!LOCK.m1) {
      /* one sizing of the drawn teeth; kept while only the tools change */
      const key = JSON.stringify([Object.assign({}, p, {m1: 0, b: LOCK.h ? p.b : 0, t: LOCK.t ? p.t : 0}), LOCK.h, LOCK.t, target]);
      if (!AUTO_M0 || AUTO_M0.key !== key) AUTO_M0 = {key, m1: SR.size(p, {m1: false, b: LOCK.h, t: LOCK.t}, target).params.m1};
      m0 = AUTO_M0.m1;
    }
    if (moduleHint > 0) m0 = Math.min(m0, moduleHint);
    const lim = SR.toolLimits(Object.assign({}, p, {m1: m0 > 0 ? m0 : p.m1, make: {method}}));
    const nozzles = toolSizes("nozzle"), mills = toolSizes("mill");
    if (autoNozzle) nozzle = SR.pickTool(lim.nozzle, nozzles, SR.TOOL_MARGIN.nozzle) || nozzles[0];
    if (autoMill) mill = SR.pickTool(lim.mill, mills, SR.TOOL_MARGIN.mill) || mills[0];
  }
  MAKE = {method, nozzle, mill, tool: method === "print" ? nozzle : method === "cnc" ? mill : 0};
  p.make = MAKE;
  const smallestWall = swallIn || SR.smallestWallOf({make: MAKE});
  p.smallestWall = smallestWall;
  soft("swall", UN.fmt(SR.smallestWallOf({make: MAKE}), 3));
  let lock = {m1: LOCK.m1 || LOCK.od, b: LOCK.h, t: LOCK.t};
  /* module 1 from an outer diameter (mm), the wall sized again until it settles */
  const K = 2 * Math.max((2 * P1 + S1) / 2 + 1.25 + sh0.x.r1, (S1 + P1) / (S2 + P2) * ((2 * P2 + S2) / 2 + 1.25 + sh0.x.r2));
  const sizeAtOd = (odTarget, lk) => {
    let out = null;
    for (let i = 0; i < 30; i++) {
      p.m1 = (odTarget - 2 * p.t) / K;
      if (!(p.m1 > 0)) return null;
      out = SR.size(p, lk, target);
      if (Math.abs(out.params.t - p.t) < 1e-6) break;
      p.t = out.params.t;
    }
    return out;
  };
  /* sun 1 in, ring 1 held, ring 2 out: the housed layout, its screws, and a wall thick
   * enough for the sleeve groove and the ring 2 top screws */
  const housed = (q, lk) => {
    q.housing = null; q.housingError = "";
    if (SR.isSun1InRing1HeldRing2OutPinCarrier(p) && q.result.carrier && q.result.carrier.d > 0) {
      let H = housingOf(q, p, gearMat);
      if (H && H.minWall > q.params.t + 1e-9 && !(lk || lock).t && !LOCK.od) { p.housingMinWall = H.minWall; q = SR.size(p, lk || lock, target); H = housingOf(q, p, gearMat); q.housingError = ""; }
      q.housing = H;
    }
    return q;
  };
  const bodyOf = q => (q.housing ? 2 * q.housing.layout.sleeveOuterRadius : q.result.outerDiameter);
  /* Max efficiency button, or a tap on its chart: fix module 1 and face width there */
  const fkey = lk => [S1, P1, S2, P2, N, d.inp, d.fix, d.out, sun2, rpm, mu, T, LOCK.tin, target, ks, $("gmat").value, p.bearing, p.carrier, p.oilLevel, p.oilCst, hc, p.minModule, MAKE.method, MAKE.nozzle, MAKE.mill, smallestWall, p.speedUp.min, p.speedUp.max, p.motor.powerW, p.motor.rotorJ, p.motor.loadJ, lk.m1, lk.b, JSON.stringify(p.sleeve || 0)].join();
  if (OPT) {
    const req = OPT; OPT = null;
    let pick = null;
    if (req.pick) pick = req.pick;
    else {
      /* the housed layout needs a thicker wall: give the search the same floor the page uses */
      if (SR.isSun1InRing1HeldRing2OutPinCarrier(p) && !LOCK.t && !LOCK.od) {
        const s0 = SR.size(p, lock, target);
        const H0 = s0.result.carrier && s0.result.carrier.d > 0 ? housingOf(s0, p, gearMat) : null;
        if (H0 && H0.minWall > s0.params.t + 1e-9) p.housingMinWall = H0.minWall;
      }
      /* max diameter: the search keeps the gear OD under it less what the body adds */
      const dmaxNow = val("dmax");
      if (dmaxNow > 0 && !LOCK.od) {
        const s0 = housed(SR.size(p, lock, target));
        p.maxOuterDiameter = dmaxNow - (bodyOf(s0) - s0.result.outerDiameter);
      }
      const o = SR.optimize(p, lock, target);
      if (!o) FRONT = {key: fkey(lock), pts: [], text: "Module and face width are both locked. Unlock one."};
      else if (!o.found) FRONT = {key: fkey(lock), pts: [], text: "No module or face width passes every check."};
      else {
        pick = {m1: o.params.m1, b: o.params.b};
        const before = shown && shown.result ? {eff: shown.result.eff.forward, od: shown.result.outerDiameter} : o.before;
        FRONT = {key: fkey(lock), pts: o.frontier, before, best: {od: o.result.outerDiameter, eff: o.result.eff.forward}, text: "", sayResult: true};
      }
    }
    if (pick) { FRONT.picked = pick; if (!req.pick) FRONT.best = Object.assign({}, FRONT.best, pick); }
  }
  /* the chosen sizes hold, without touching the locks, until anything else changes */
  const F = FRONT && FRONT.key === fkey(lock) ? FRONT : null;
  if (F && F.picked) { p.m1 = F.picked.m1; p.b = F.picked.b; lock = {m1: true, b: true, t: lock.t}; }
  let s;
  if (LOCK.od) {
    if (!good(od)) { msg.textContent = "Enter the outer diameter, or unlock it."; return; }
    s = sizeAtOd(od, lock);
    if (!s) { msg.textContent = "Wall fills the whole diameter. Raise the diameter or lock a thinner wall."; return; }
  } else s = SR.size(p, lock, target);
  s = housed(s);
  /* max diameter (search box): an auto size stays inside it. Over it, size at the
   * outer diameter that brings the body down to it (the body adds the sleeve and wall
   * round the rings); the checks then show what fails at that size */
  const dmax = val("dmax");
  s.cappedAt = 0;
  if (dmax > 0 && !LOCK.od && bodyOf(s) > dmax + 1e-6) {
    /* first with the wall sized to its checks; if that wall leaves no room for teeth,
     * with the thinnest wall the walls and housing allow (its check then shows red) */
    const capped = lk => {
      let q = s;
      for (let i = 0; i < 8 && bodyOf(q) > dmax + 1e-5; i++) {
        const next = sizeAtOd(q.result.outerDiameter - (bodyOf(q) - dmax), lk);
        if (!next) return null;
        q = housed(next, lk);
      }
      return bodyOf(q) <= dmax + 1e-3 ? q : null;
    };
    const t0 = p.t;
    let q = LOCK.t ? null : capped({m1: true, b: lock.b, t: false});
    if (!q) { p.t = LOCK.t ? t0 : Math.max(smallestWall, (s.housing && s.housing.minWall) || 0); q = capped({m1: true, b: lock.b, t: true}); }
    if (q) { s = q; s.cappedAt = dmax; }
  }

  /* each tool against its limit at the module shown: past it the teeth fail, within the
   * margin under it a wider line or a wobbling cutter may */
  {
    const lim = SR.toolLimits(Object.assign({}, p, {m1: s.params.m1})), notes = [];
    const rows = [["nozzle", "Nozzle", usesNozzle, nozzle, autoNozzle, lim.nozzle, SR.TOOL_MARGIN.nozzle],
                  ["mill", "End mill", usesMill, mill, autoMill, lim.mill, SR.TOOL_MARGIN.mill]];
    /* the max diameter shrank the module under an auto tool: pick again for it */
    if (!(moduleHint > 0) && s.cappedAt && rows.some(([id, , used, size, auto, max, margin]) => used && auto && size > max * (1 - margin) + 1e-9 && SR.pickTool(max, toolSizes(id), margin)))
      return sizeDesign(s.params.m1);
    for (const [id, name, used, size, auto, max, margin] of rows) {
      soft(id, used && auto ? UN.fmt(size, 3) : "");
      $(id + "label").title = (id === "nozzle" ? "Rounds outside corners to half of it. Resin (SLA/MSLA): lock its pixel or laser spot, about 0.02 to 0.085 mm." : "Fills inside corners to half of it.") +
        " Open lock = auto: standard size " + Math.round(100 * margin) + "% under the max. Max here: " + UN.fmt(max, 3) + " mm";
      if (!used) continue;
      const fit = SR.pickTool(max, toolSizes(id), margin), say = name + " " + UN.fmt(size, 3) + " mm";
      const or = fit ? "use " + UN.fmt(fit, 3) + " mm or a bigger module." : "use a bigger module.";
      if (size > max + 1e-9) notes.push(auto ? "No standard " + name.toLowerCase() + " fits these teeth (" + UN.fmt(max, 3) + " mm max): use a bigger module."
                                             : say + " > " + UN.fmt(max, 3) + " mm max: teeth fail. Use " + or.slice(4));
      else if (size > max * (1 - margin) + 1e-9) notes.push(say + " is within " + Math.round(100 * margin) + "% of its " + UN.fmt(max, 3) + " mm max: " +
        (id === "nozzle" ? "a wide line" : "runout") + " could spoil teeth. Use " + or.slice(4));
    }
    s.toolNotes = notes;
  }
  s.shaft = d.inp === "s1" && G.splitShaft ? shaftOf(s, p, gearMat) : null;
  STR = s;
  /* the Max efficiency line reads off the design as shown, housing wall included */
  if (F && F.sayResult) {
    F.sayResult = false;
    const e0 = F.before.eff, e1 = s.result.eff.forward, d0 = F.before.od, d1 = s.result.outerDiameter;
    F.best = Object.assign({}, F.best, {od: d1, eff: e1});
    F.text = e1 - e0 < 0.0001 && Math.abs(d1 - d0) < 0.05
      ? "Already the most efficient size that passes: " + UN.fmt(100 * e1, 4) + "%, OD " + UN.fmt(d1, 4) + " mm."
      : UN.fmt(100 * e0, 4) + "% \u2192 " + UN.fmt(100 * e1, 4) + "%, OD " + UN.fmt(d0, 4) + " \u2192 " + UN.fmt(d1, 4) + " mm. " +
        (F.pts.length > 1 && F.pts[0].od < d1 - 0.05 ? "Tap the curve for a smaller size." : "No smaller size passes, so the smallest is also the most efficient.");
  }
  drawFront(F);
  const q = s.params, a = s.result;
  if (!LOCK.m1) show("m1", q.m1);
  if (!LOCK.od) show("od", a.outerDiameter);
  $("odcap").hidden = !s.cappedAt;
  $("odcap").textContent = s.cappedAt ? "\u2264 " + fx(s.cappedAt) + " mm max diameter" : "";
  if (!LOCK.h) show("h", q.b);
  if (!LOCK.t) show("t", q.t);
  if (!LOCK.tin) show("tin", a.torqueIn);
  if (!LOCK.tout) show("tout", a.torqueOut);
  soft("pin", a.carrier && a.carrier.d > 0 ? UN.fmt(a.carrier.d, 3) : "");
  soft("slvp", a.sleeve ? UN.fmt(a.sleeve.preload, 2) : "");
  if (a.gearUnreachable) msg.textContent = whyUnreachable(a);
  else if (a.wallUnreachable) msg.textContent = "No wall reaches the target. Lower the torque or raise the module.";
  else if (lock.m1 && lock.b && a.worst && a.worst.kind !== "wall" && a.worst.sf < target) msg.textContent = "Teeth below target, and module and face are both locked. Unlock one.";
}
/* why no size works: the check that is weakest at the best size there is */
function whyUnreachable(a) {
  const w = a.worst, f = (v, n) => UN.fmt(v, n || 3);
  const fix = $("brg").value === "needle" ? "Oil it" : "Oil it, add needle bearings";
  if (!w) return "No size reaches the target.";
  if (w.kind === "lock") return "Locks at every size: friction beats the input. " + fix + " or lower the ratio.";
  if (w.kind === "heat") return (a.locksSmall ? "Locks when small, too hot when big: " : "Too hot at every size: ") + w.name.replace(/ heat$/, "") + " reaches " +
    (w.temp > 1000 ? "over 1000" : f(w.temp)) + " \u00b0C at best, limit " + f(w.limit) + " \u00b0C. " + fix + " or slow it down.";
  if (w.kind === "time") return "No size meets the speed-up limits: " + (isFinite(w.stress) ? f(w.stress) + " s at best" : "never reaches full speed") + ". Change the motor, the limits or the load.";
  if (w.kind === "made") return "No size makes good teeth with this " + ($("make").value === "cnc" ? "end mill" : "nozzle") + ": " + w.name + ", SF " + f(w.sf) + ". Use a smaller tool or a bigger module.";
  if (w.kind === "needle") return "No needle bearing size works: " + w.name + ", SF " + f(w.sf) + ". Lower the speed or load, or use plain bearings.";
  return "No size reaches the target: " + w.name + ", SF " + f(w.sf) + ". Lower the speed, torque or friction.";
}
/* the input shaft in sun 1's bottom face (lib/input_shaft.js): profile, size,
 * detail, depth and fit, each auto under an open lock. ratio: input turns per output
 * turn; tool: the nozzle when printed, else the end mill that finishes the hole */
const SHAFT_KINDS = ["round", "d", "dd", "hex", "square", "trilobe", "ptrilobe", "spline", "serrated", "knurled"];
function shaftOf(s, p, gearMat) {
  const SS = G.splitShaft, q = s.params, a = s.result, sh = a.shift || {x: {}};
  const sunRoot = Math.min(...outlinePts(p.S1, q.m1, false, sh.x.s1, sh.ha && sh.ha.s1).map(([px, py]) => Math.hypot(px, py)));
  const pinned = p.sun2 && a.sunHold && a.sunHold.d > 0, most = (pinned ? q.b / 2 : q.b) - 1;
  const depthIn = softVal("shz"), depth = Number.isFinite(depthIn) ? depthIn : most;
  const printFlat = $("shprint").checked;
  /* printed: profiles with no flat side are greyed out, their ticks kept */
  for (const k of SHAFT_KINDS) $("sha_" + k).disabled = printFlat && !SS.printable(k);
  const allowed = SHAFT_KINDS.filter(k => $("sha_" + k).checked && !$("sha_" + k).disabled);
  const pos = id => { const v = softVal(id); return Number.isFinite(v) && v > 0 ? v : null; };
  const fitIn = softVal("shf"), fit = Number.isFinite(fitIn) ? fitIn : (MAKE.method === "cnc" ? 0.01 : 0);
  const r = SS.design({Tin: a.torqueIn, target: p.target, yield: gearMat.bendAllow / MA.BEND_OF_YIELD, ratio: 1 / Math.abs(SR.ratioOf(SR.kOf(p.S1, p.P1, p.S2, p.P2), p.drive)),
                       rpm: p.rpm || 0, sunRoot, wall: 2 * p.smallestWall, depth, tool: (MAKE.method === "print" ? MAKE.nozzle : MAKE.mill || MAKE.nozzle) || 0, allowed, kind: SOFT.shp ? $("shp").value : null, size: pos("shs"), detail: pos("shd"), fit, printFlat});
  r.fit = fit;
  r.most = most;
  if (depth > most + 1e-9) r.problems.push("Shaft hole " + fx(depth) + " mm deep reaches " + (pinned ? "the sun pin's hole" : "sun 1's top") + ": " + fx(most) + " mm max.");
  soft("shp", r.kind); soft("shs", fx(r.size)); soft("shd", r.detailName ? fx(r.detail) : ""); soft("shz", fx(depth)); soft("shf", fx(r.fit));
  $("shdbox").hidden = !r.detailName; $("shdlab").textContent = (r.detailName || "Detail") + ", mm";
  return r;
}
/* housing layout and screws for a sized design (split_ring/split_ring_housing.js),
 * ring 2 stuck under the input torque */
function housingOf(s, p, gearMat) {
  const q = s.params, a = s.result, sh = a.shift;
  const m2 = q.m1 * (p.S1 + p.P1) / (p.S2 + p.P2), pinCircleRadius = q.m1 * (p.S1 + p.P1) / 2 * sh.cdRatio;
  const g = {S1: p.S1, P1: p.P1, S2: p.S2, P2: p.P2, N: p.N, m1: q.m1, m2, pinCircleRadius, x: sh.x, h: q.b, t: q.t, pin: a.carrier.d, plateThickness: SR.plateThicknessOf(q.m1), scale: q.m1 / SR.MODULE_REF_MM,
             limits: {smallestWall: p.smallestWall, screwEdge: p.screwEdge}, holes: {ear: HOLES.ear, out: HOLES.out},
             screws: {ear: SOFT.escr ? $("escr").value : null, out: SOFT.oscr ? $("oscr").value : null}};
  const T = SH.stallTorques(SR.kOf(p.S1, p.P1, p.S2, p.P2), a.torqueIn);
  if (!T) { s.housingError = "Ring 2 turns with ring 1, so it has no output torque: no housing."; return null; }
  const H = SH.design(g, T, p.target, gearMat.bendAllow / MA.BEND_OF_YIELD);
  soft("escr", H.screws.ear.s.name); soft("oscr", H.screws.out.s.name);
  soft("sedge", fx(SH.screwEdgeOf(H.screws.ear.s, g.limits)));
  return H;
}
function motionOf(S) {
  if (!S || !S.result || !(S.params.rpm > 0)) return null;
  return SR.motion(S.result, S.params, S.params.motor || {});
}
/* a small length given in mm: mm from 1 mm, um under it, "under 0.001 um" below that */
function lenUm(x) {
  if (!(x > 0)) return "0&nbsp;&micro;m";
  if (x >= 1) return UN.fmt(x, 3) + "&nbsp;mm";
  return x * 1e3 < 0.001 ? "under 0.001&nbsp;&micro;m" : UN.fmt(x * 1e3, 3) + "&nbsp;&micro;m";
}
function renderStrength() {
  const ul = $("strength");
  {
    /* each problem shows in the box of the settings behind it */
    const holeErrs = STR && STR.housing ? STR.housing.holeProblems || [] : [];
    const errs = STR ? (STR.housingError ? [STR.housingError] : []).concat(STR.housing ? STR.housing.problems.filter(pr => !holeErrs.includes(pr)) : [], STR.toolNotes || [], STR.result && STR.result.sleeve ? STR.result.sleeve.problems : []) : [$("sizemsg").textContent].filter(Boolean);
    /* a size shown that fails a check says so here too, not only in its red row below */
    if (STR && STR.result && STR.result.checks) {
      const tg = STR.params.target || 1.5, bad = STR.result.checks.filter(c => c.sf < tg * (1 - 1e-9)).sort((u, w) => u.sf - w.sf);
      if (bad.length) errs.unshift("Fails at this size: " + bad[0].name + ", SF " + UN.fmt(bad[0].sf, 3) + " (target " + UN.fmt(tg, 3) + ")" +
        (bad.length > 1 ? ", and " + (bad.length - 1) + " more check" + (bad.length > 2 ? "s" : "") + " under target." : "."));
      const e = STR.result.eff;
      if (e && !e.lockFw && e.torquePart > 0 && e.forward < 0.05)
        errs.unshift("Nearly locks: " + UN.fmt(100 * e.forward, 3) + "% driven efficiency, friction and drag take the rest of the input.");
    }
    $("sizeerr").hidden = !errs.length;
    $("sizeerr").textContent = errs.join(" ");
    const holes = STR ? holeErrs.concat(STR.shaft ? STR.shaft.problems : []) : [];
    $("holeerr").hidden = !holes.length;
    $("holeerr").textContent = holes.join(" ");
  }
  if (!STR) { ul.innerHTML = "<li><span>" + ($("sizemsg").textContent || "Needs a valid design, drive and torque.") + "</span><span></span></li>"; return; }
  const a = STR.result, d = drive(), tgt = val("tsf") || 1.5;
  const MPa = v => UN.fmt(v / 1e6, 3) + " MPa", Nm = v => UN.format(Math.abs(v), "torque", UNIT.tout || UNIT.tin, 4);
  const cls = sf => ({red: "bad", yellow: "mid", ok: "good"})[MA.rate(sf)];
  const pct = x => UN.fmt(100 * x, 3) + "%";
  const bar = (used, c) => '<span class="bar"><i class="' + c + '" style="width:' + Math.min(100, 100 * used).toFixed(1) + '%"></i>' +
    '<b style="left:' + Math.min(99, 100 / tgt).toFixed(1) + '%"></b></span>';
  const rows = [];
  rows.push(['<span class="tip" title="Out = in x ratio x driven efficiency, every loss counted">Torque in / out</span>', Nm(a.torqueIn) + " / " + (a.eff.forward > 0 || !(a.eff.forward < 1) ? Nm(a.torqueOut) : '<span class="bad">0, locks</span>')]);
  rows.push(['<span class="tip" title="Torque on the fixed gear, passed to the frame">Housing holds</span> (' + NAMES[d.fix] + ")", Nm(a.housingTorque)]);
  rows.push(['<span class="tip" title="Tooth force each planet puts on ring 1">Push on ring 1, per planet</span>', UN.fmt(a.ringLoad.Ft, 3) + " N around, " + UN.fmt(a.ringLoad.Fr, 3) + " N out"]);
  rows.push(['<span class="tip" title="The two stages push each joined planet opposite ways around. Only a carrier (or support rings) can hold it straight">Planet twist</span>', UN.fmt(a.tilt.couple, 3) + " Nm" + (a.tilt.held ? ", carrier holds it" : ', <span class="bad">nothing holds it</span>')]);
  {
    const C = a.carrier;
    if (C && C.type === "pin") rows.push(['<span class="tip" title="Pin through each planet. Range: smallest pin that keeps the pin and its bore pressure at the target SF, to the largest that keeps the planet rim and tube at it">Pin</span>',
      UN.fmt(C.d, 3) + " mm" + (C.auto ? " (auto)" : "") + (C.needle ? ", hardened steel" : ", bore " + UN.fmt(2 * C.rb, 3) + " mm") +
      (C.needle ? "<br><small>2 x " + C.needle.name + " needle bearings per planet (" + UN.fmt(C.needle.Fw, 3) + " x " + UN.fmt(C.needle.D, 3) + " x " + UN.fmt(C.needle.C, 3) + " mm), plastic hole " + UN.fmt(2 * C.rbo, 3) + " mm</small>" :
       C.rbo > C.rb ? "<br><small>" + C.linName + " lining, " + UN.fmt(C.rbo - C.rb, 3) + " mm wall, plastic hole " + UN.fmt(2 * C.rbo, 3) + " mm</small>" : "") +
      "<br><small>" + (C.minPin === null ? '<span class="bad">no pin meets the target</span>' : !(C.maxPin > 0) ? "from " + UN.fmt(C.minPin, 2) + ' mm, <span class="bad">any bore weakens teeth already under target</span>' :
        C.minPin <= C.maxPin ? "fits " + UN.fmt(C.minPin, 2) + " to " + UN.fmt(C.maxPin, 2) + " mm" : '<span class="bad">pin needs ' + UN.fmt(C.minPin, 2) + " mm, planet takes " + UN.fmt(C.maxPin, 2) + " mm</span>") + "</small>"]);
    const H = a.sunHold;
    if (H) rows.push(['<span class="tip" title="Pin fixed in sun 1, through sun 2, to a cap above it. Sun 1 holds it from below">Sun 2 pin</span>',
      UN.fmt(H.d, 3) + " mm, cap " + UN.fmt(2 * H.capR, 3) + " mm" + "<br><small>sun 2 turns " + UN.fmt(Math.abs(H.relRpm), 3) + " rpm on it</small>"]);
    if (a.sag && a.sag.ok) rows.push(['<span class="tip" title="Tilt across a face from the gears\' own weight, by beam formulas. Sideways: the body bends as a tube held at ring 1\'s ears; upright: each sun and planet rim droops from its shaft or pin. Tooth stresses take it as a face load factor">Own-weight sag</span>',
      lenUm(a.sag.sideways * 1e3) + " sideways, " + lenUm(a.sag.upright * 1e3) + " upright, across a face"]);
    if (C && C.type !== "none") rows.push(['<span class="tip" title="Tilt the carrier play allows before it holds the planet: diametral play / bearing length">Free tilt</span>',
      UN.fmt(C.tilt * 180 / Math.PI, 3) + "&deg;, " + UN.fmt(C.play, 3) + " mm at face ends"]);
  }
  rows.push(["Outer diameter", UN.format(a.outerDiameter, "length", UNIT.od, 4)]);
  const HZ = STR.housing;
  if (HZ) {
    const P = HZ.layout, mm = v => UN.format(v, "length", UNIT.od, 4);
    rows.push(['<span class="tip" title="Over the sleeve, and over the ring 1 ears">Housed size</span>', mm(2 * P.sleeveOuterRadius) + ", " + mm(2 * P.earTipRadius) + " over the ears" +
      (HZ.wallRaised ? '<br><small class="mid">wall ' + UN.fmt(P.wall, 3) + " mm for the sleeve groove</small>" : "")]);
    const sc = (lab, tip, j, T) => rows.push(['<span class="tip" title="' + tip + '">' + lab + "</span><small>" + Nm(T) + ", " + UN.fmt(j.F, 3) + " N per screw. Shear SF " + UN.fmt(j.sfShear, 3) +
      ", plastic bearing SF " + UN.fmt(j.sfBear, 3) + " over " + UN.fmt(j.threadLength, 2) + " mm</small>", '<span class="' + cls(j.sf) + '">' + j.n + " x " + j.s.name + ", SF " + UN.fmt(j.sf, 3) + "</span>"]);
    sc("Ring 1 ear screws", "Ring 2 stuck with the input still pushing, no friction (the most it can see): ring 1's torque into the housing. Steel 8.8 in the printed ear", HZ.screws.ear, HZ.T.r1);
    sc("Output screws", "Ring 2 stuck with the input still pushing, no friction (the most it can see): ring 2's torque into whatever is bolted to ring 2's top. Steel 8.8 in the blind tapped holes, 1.5 x diameter deep", HZ.screws.out, HZ.T.r2);
  }
  if (a.eff.forward < 1) {
    const e = a.eff, lk = '<span class="bad">locks</span>';
    rows.push(['<span class="tip" title="Output power / input power. Back-driven: output turned by the load. Locks = it cannot turn that way">Efficiency</span>',
               (e.forward > 0 ? pct(e.forward) : lk) + " driven, " + (e.locks ? lk : pct(e.back)) + " back-driven"]);
    if (a.powerIn > 0 && e.forward > 0) rows.push(['<span class="tip" title="Friction, air and oil drag loss, turned into heat. Tooth heat uses VDI 2736 with its plastic-on-plastic constant, the same for every plastic: none is published per plastic">Heat made</span>', UN.fmt(a.lossW, 3) + " W of " + UN.fmt(a.powerIn, 3) + " W in" +
      (a.support.lossW > 0 ? "<br><small>" + UN.fmt(a.support.lossW, 3) + " W from holding the planets</small>" : "") +
      (a.carrier && a.carrier.lossFw > 0 ? "<br><small>" + UN.fmt(a.carrier.lossFw, 3) + " W in carrier bearings</small>" : "") +
      (e.windW > 0.005 * a.lossW ? "<br><small>" + UN.fmt(e.windW, 3) + " W air drag</small>" : "") +
      (e.churnW > 0 ? "<br><small>" + UN.fmt(e.churnW, 3) + " W oil churning, bath " + UN.fmt(100 * e.oil.level, 3) + "%</small>" : "<br><small>Oil film only, no bath</small>") +
      (e.dragW > 0.005 * a.lossW ? "<br><small>" + UN.fmt(e.dragW, 3) + " W of that from spin, air and oil: slows it, never locks it</small>" : "")]);
    const mo = motionOf(STR);
    if (mo) {
      const NAME = {rotor: "rotor", load: "load", sun1: "sun 1", sun2: "sun 2", ring1: "ring 1", ring2: "ring 2", planets: "planets"};
      const share = Object.keys(mo.parts).filter(k => mo.parts[k] >= 0.05 * mo.J).sort((x, y) => mo.parts[y] - mo.parts[x])
        .map(k => NAME[k] + " " + Math.round(100 * mo.parts[k] / mo.J) + "%").join(", ");
      const sec = x => x === Infinity ? '<span class="bad">never</span>' : UN.fmt(x, 3) + " s";
      rows.push(['<span class="tip" title="Everything the motor spins, seen at the motor shaft: each part times (its speed / motor speed)&sup2;">Inertia at motor</span>',
                 UN.fmt(mo.J * 1e4, 3) + " kg&middot;cm&sup2;<br><small>" + share + "</small>"]);
      rows.push(['<span class="tip" title="No load torque. Motor torque ' + UN.fmt(mo.torque * 1e3, 3) + ' mNm held from 0 up, and the same to brake. Tooth friction and spin and air drag included">0 to ' + UN.fmt(STR.params.rpm, 4) + " rpm</span>",
                 (mo.stuck ? '<span class="bad">never</span><small> friction takes the torque</small>' : sec(mo.up)) + ", brake to 0 in " + sec(mo.down) + (mo.selfLocks ? "<br><small>Self-locks: the load cannot push back</small>" : "")]);
    }
  }
  {
    const S = a.support, nm = {s1: "sun 1", r1: "ring 1", s2: "sun 2", r2: "ring 2"};
    const st = i => S.holder[i] ? nm[S.holder[i]] + " (" + UN.fmt(Math.abs(S.R[i]), 3) + " N " + (S.R[i] < 0 ? "in" : "out") + ")" : '<span class="bad">nothing</span>';
    rows.push(['<span class="tip" title="Net sideways push on each planet from its teeth and its spin, and what stops it">Planets held by</span>',
               S.carrier ? ({mid: "mid plate", pin: "end plates + pins"}[a.carrier.type] || "carrier") : "stage 1: " + st(1) + "<br>stage 2: " + st(2)]);
  }
  if (a.sleeve) {
    const q = a.sleeve, est = q.mat.est.filter(k => k !== "K" && k !== "strainLim");
    rows.push(['<span class="tip" title="Elastomer shell on the planets, squeezed on both flanks. No play in those meshes up to the torque where one flank lifts off. Output play: what the rigid meshes still let ring 2 move with the input held, against no sleeves. Hysteresis: (1 - rebound) of each squeeze cycle turns to heat">Planet sleeves</span>',
      q.mat.name + " on " + (q.pick === "both" ? "P1 + P2" : q.pick) + (q.side === "auto" ? autoSide(q) : "") + ", " + UN.fmt(q.t, 3) + " mm, preload " + (q.preloadMin < q.preload - 5e-4 ? UN.fmt(q.preloadMin, 2) + " to " : "") + UN.fmt(q.preload, 2) + " mm" + (q.auto ? " (auto)" : "") +
      "<br><small>" + (q.play.left > 0 ? "output play " + UN.fmt(100 * q.play.left / q.play.rigid, 2) + "% of rigid, sleeved meshes tight" : "no backlash") +
      " to " + (a.shock ? Nm(a.shock.Tzero) : "?") + " out; hysteresis " + UN.fmt(q.hysW, 3) + " W, preload rubbing " + UN.fmt(q.dragW, 3) + " W" +
      (est.length ? '<br><span class="mid">estimated: ' + est.join(", ") + "</span>" : "") + "</small>"]);
  }
  if (a.shock) {
    /* two ways a hit breaks a mesh; a sleeve moves them opposite ways, so both show */
    const tip = "Sudden output torque at which the first planet mesh reaches this limit (without the speed factor), and the energy the meshes store up to it. Tooth and sleeve take the same force in series; each stores its share. Mesh stiffness: ISO 6336 20 N/(mm&middot;&micro;m) for steel, scaled by modulus (estimate)";
    const one = (label, x) => x && rows.push(['<span class="tip" title="' + tip + '">' + label + "</span>",
      Nm(x.T) + ", " + UN.fmt(x.J * 1e3, 3) + " mJ<br><small>first to go: " + x.by + (x.sleeveShare > 0 ? "; sleeve holds " + UN.fmt(x.sleeveShare * 100, 2) + "% of the energy" : "") + "</small>"]);
    one("Shock: bending", a.shock.bend);
    one("Shock: surface", a.shock.surface);
  }
  for (const c of a.checks) {
    if (c.kind === "time") {
      const lim = (c.min > 0 ? UN.fmt(c.min, 3) + " s" : "0") + " to " + (isFinite(c.allow) ? UN.fmt(c.allow, 3) + " s" : "any");
      rows.push([c.name + "<small>" + (isFinite(c.stress) ? UN.fmt(c.stress, 3) + " s" : "never") + ", limit " + lim + "</small>",
                 c.slow ? '<span class="bad">too slow</span>' : c.fast ? '<span class="bad">too fast</span>' : '<span class="good">in range</span>']);
      continue;
    }
    const used = c.kind === "needle" || c.kind === "lock" ? 1 / c.sf : c.kind === "made" ? tgt / c.sf : c.stress / c.allow, k = cls(c.sf);
    let sub = c.kind === "lock" ? "friction takes " + pct(c.stress) + " of the input, the teeth pass " + pct(c.allow) + " (" + pct(used) + ")"
      : c.kind === "needle" ? (c.life ? "life " + UN.fmt(c.stress, 3) + " h of " + UN.fmt(c.allow, 3) + " h target (" + pct(used) + ")"
        : UN.fmt(c.stress, 3) + " " + c.unit + " of " + UN.fmt(c.allow, 3) + " " + c.unit + (c.unit === "rpm" ? " limit (" + (a.carrier.needle.oiled ? "oil" : "grease") + ")" : " limit") + " (" + pct(used) + ")")
      : c.kind === "heat" ? UN.fmt(c.temp, 3) + " \u00b0C of " + UN.fmt(c.limit, 3) + " \u00b0C limit (" + pct(used) + " of the " + UN.fmt(c.allow, 3) + " K margin)"
      : c.kind === "sleeve" ? "squeeze " + pct(c.stress) + " of " + pct(c.allow) + " limit (" + pct(used) + ")"
      : c.kind === "sag" ? lenUm(c.stress) + " across the face (held " + c.sagHow + ") of " + lenUm(c.allow) + " tip clearance (" + pct(used) + ")"
      : c.kind === "made" ? (c.what === "contact" ? "contact ratio " + UN.fmt(c.allow, 3) + ", need " + UN.fmt(c.stress, 3) : "tips reach " + pct(c.stress) + " of the way to the filled root")
      : MPa(c.stress) + " of " + MPa(c.allow) + " limit (" + pct(used) + ")";
    if (c.Kv > 1.005) sub += "<br>x" + UN.fmt(c.Kv, 3) + " for tooth speed " + UN.fmt(c.v, 3) + " m/s";
    if (c.core > 1.0005) sub += "<br>x" + UN.fmt(c.core, 3) + ": thinner core under the sleeve";
    if (c.Ksag > 1.005) sub += "<br>x" + UN.fmt(c.kind === "contact" ? Math.sqrt(c.Ksag) : c.Ksag, 3) + ": own-weight sag " + (c.sagHow === "upright" ? "(held upright)" : "(held sideways)") + " loads one end of the face";
    if (c.sleeve) sub += "<br>peak pressure from the sleeve on this flank";
    if (c.reversed) sub += "<br>limit = 70% of " + MPa(c.fullAllow) + ": teeth flex both ways";
    if (c.kb) sub += "<br>x" + UN.fmt(c.kb, 3) + ": bore leaves " + UN.fmt(c.mB, 3) + " tooth depths of rim (AGMA K<sub>B</sub>)";
    if (c.pinShare !== undefined) sub += "<br>" + pct(c.pinShare) + " of the pin's heat leaves by the pin, the rest through the planet";
    if (c.contactDeg !== undefined) sub += "<br>pin touches " + UN.fmt(c.contactDeg, 2) + "&deg; of the bore" + (c.lining ? ", " + c.lining + " lining spreads it" : ": heat starts on that line");
    if (c.kind === "axle") sub += "<br>bending " + MPa(c.rim) + ", twist " + MPa(c.tau) + ", von Mises";
    if (c.kind === "wall") sub += "<br>bending " + MPa(c.rim) + ", twist " + MPa(c.tau) + ", combined by von Mises";
    rows.push([c.name + bar(used, k) + "<small>" + sub + "</small>", '<span class="' + k + '">SF ' + UN.fmt(c.sf, 3) + "</span>"]);
  }
  if (a.worst) rows.push(["Weakest", '<span class="' + cls(a.worst.sf) + '">' + a.worst.name + (a.worst.kind === "time" ? (a.worst.slow ? ": too slow" : a.worst.fast ? ": too fast" : "") : "") + "</span>"]);
  for (const f of a.flags) rows.push(['<span class="mid">' + f + "</span>", ""]);
  ul.innerHTML = rows.map(([l, v]) => "<li><span>" + l + "</span><span>" + v + "</span></li>").join("");
}
/* ---------- per-frame update ---------- */
function update() {
  if (!D || !driveOk(drive())) return;
  const w = pose(theta), e = +$("expl").value, fade = +$("fade").value, z3 = 2 * D.h + D.gap;
  const lift = e * z3 * 1.2, rlift = e * z3 * 0.9;
  parts.s1.rotation.z = w.s1;
  parts.r1.rotation.z = (D.HZ ? 0 : D.r1r) + w.r1; parts.r1.position.z = -rlift;
  parts.r2.rotation.z = w.r2; parts.r2.position.z = lift + rlift;
  if (parts.oin) { parts.oin.rotation.z = w.r2; parts.oin.position.z = lift + rlift; }
  if (parts.s2) { parts.s2.rotation.z = D.s2r + w.s2; parts.s2.position.z = lift; }
  if (parts.sp) { parts.sp.rotation.z = w.s1; parts.sp.position.z = lift; }
  if (parts.c) { parts.c.rotation.z = w.c; parts.c.position.z = lift / 2; }
  for (const m of [mats.ring1, mats.ring2, mats.sleeve]) { m.opacity = 1 - fade * 0.85; m.depthWrite = fade < 0.05; }
  const a = analyse();
  D.planets.forEach((p, i) => {
    const f = D.phis[i] + w.c;
    p.grp.position.set(D.centerDistance * Math.cos(f), D.centerDistance * Math.sin(f), 0);
    p.a.rotation.z = D.p1r[i] + w.planet;
    p.b.rotation.z = D.p2r[i] + w.planet; p.b.position.z = lift;
    const bg = p.grp.userData.bearings; if (bg) bg.children[1].position.z = bg.children[1].userData.z0 + lift;
    const er = a.err[i];
    const bad1 = a.gap1 <= 0 || Math.abs(er.s1) > 1e-6 || Math.abs(er.r1) > 1e-6;
    const bad2 = a.gap2 <= 0 || Math.abs(er.r2) > 1e-6 || (er.s2 !== undefined && Math.abs(er.s2) > 1e-6);
    p.a.material.color.setHex(bad1 ? 0xd9393f : p.a.userData.base);
    p.b.material.color.setHex(bad2 ? 0xd9393f : p.b.userData.base);
  });
  const d = drive();
  $("hud").textContent = NAMES[d.inp] + " " + (theta * 180 / Math.PI).toFixed(1) + " deg, " + NAMES[d.out] + " " + ((w[d.out] - w[d.fix]) * 180 / Math.PI).toFixed(4) + " deg";
}

function loop(t) {
  const dt = Math.min((t - last) / 1000, 0.1); last = t;
  if (playing) {
    theta += TAU * SPEED * dt;
    $("ang").value = Math.round(((theta * 180 / Math.PI) % 3600 + 3600) % 3600);
    if (Math.floor(t / 250) !== Math.floor((t - dt * 1000) / 250)) renderChecks();
  }
  /* nothing to draw while hidden (a closed pop up): skip the GPU work */
  if ($("view").clientWidth) { update(); controls.update(); renderer.render(scene, camera); }
  requestAnimationFrame(loop);
}

/* ---------- input speed: turns per second, typed as 0.5, 500:1 (fast) or 1:500 (slow) ---------- */
function parseSpeed(txt) {
  const s = String(txt).replace(/\s+/g, ""), n = x => (x === "" ? NaN : Number(x));
  let v;
  if (s.includes(":")) { const [a, b] = s.split(":").map(n); v = a / b; }
  else if (s.includes("/")) { const [a, b] = s.split("/").map(n); v = a / b; }
  else v = n(s);
  return isFinite(v) && v > 0 ? v : null;
}
let SPEED = 0.5;
function readSpeed() {
  const v = parseSpeed($("spd").value);
  $("spd").classList.toggle("badin", v === null);
  if (v !== null) SPEED = v;
}

/* ---------- ratio search ---------- */
/* "500", "500:1" (input turns : output turns) and "1/500" (output / input) are one reduction; "1:500" is a speed-up.
 * Returns {v: output speed / input speed, signed: a sign was typed}. */
function parseTarget(txt) {
  const s = String(txt).replace(/\s+/g, "");
  const n = x => (x === "" ? NaN : Number(x));
  let v;
  if (s.includes(":")) { const [a, b] = s.split(":").map(n); v = b / a; }
  else if (s.includes("/")) { const [a, b] = s.split("/").map(n); v = a / b; }
  else { v = n(s); if (Math.abs(v) >= 1) v = 1 / v; }
  return isFinite(v) && v !== 0 ? {v, signed: s.includes("-")} : null;
}
function targetText(r) {
  const a = Math.abs(r), sg = r < 0 ? "-" : "", f = x => String(+x.toPrecision(10));
  return a < 1 ? sg + f(1 / a) + ":1" : sg + "1:" + f(a);
}
let LAST = [], LASTN = 3;
function loadResult(i) {
  const b = LAST[i]; if (!b) return;
  $("s1").value = b.S1; $("p1").value = b.P1; $("s2").value = b.S2; $("p2").value = b.P2; $("n").value = LASTN;
  fillSelects(); $("min").value = b.d.inp; $("mfix").value = b.d.fix; $("mout").value = b.d.out;
  $("res").value = String(i);
  refresh();
}
/* searches every usable drive at once: input on stage 1, output on stage 2, any fixed */
function search(ev, retry) {
  if (ev && ev.preventDefault) ev.preventDefault();
  /* a new search tries the typed tool first */
  if (!retry) FINE_BELOW = 0;
  const msg = $("msg"), body = $("res");
  const rng = teethAuto(), t = parseTarget($("tgt").value), lo = Math.round(+$("lo").value), hi = Math.round(+$("hi").value);
  renderSearchErr();
  const N = Math.round(+$("sn").value), sun2 = $("sun2").checked, fs = $("fs1").value.trim() ? Math.round(+$("fs1").value) : 0;
  if (!t) { msg.textContent = "Type a target ratio, like 500, 500:1, or 1/500"; return; }
  if (!(lo >= 3 && hi >= lo) || !(N >= 2)) { msg.textContent = "Check teeth range and planets."; return; }
  /* direction counts: 500:1 finds reductions, 1:500 finds speed-ups. Backwards outputs
   * only with Negatives OK, or only them when the target starts with - */
  const want = Math.abs(t.v), neg = $("neg").checked;
  /* weight of efficiency against ratio error: 0 closest ratio, 1 most efficient */
  const w = Math.min(1, Math.max(0, (+$("wt").value || 0) / 100)), beff = w > 0;
  const SHOW = Math.min(200, Math.max(1, Math.round(+$("cnt").value) || 10));
  /* with any weight on efficiency, every design within 2% of the target is ranked */
  const KEEP = rng.rootDiameter > 0 ? 5 * SHOW : SHOW, WITHIN = 0.02, muS = +($("mu").value) > 0 ? +$("mu").value : 0.1;
  const HOLD = {s1: "hs1", s2: "hs2", r1: "hr1", r2: "hr2", c: "hcar"};
  const sn = Math.sin(Math.PI / N), drives = allDrives(sun2).filter(d => $(HOLD[d.fix]).checked);
  if (!drives.length) { msg.textContent = "Tick a part under Can hold."; return []; }
  const st1 = [], st2 = [];
  for (let S = lo; S <= hi; S++) for (let P = lo; P <= hi; P++) {
    if ((S + P) * sn <= P + CL) continue;
    if ((!fs || S === fs) && (2 * (S + P)) % N === 0) st1.push([S, P]);
    if (!sun2 || (2 * (S + P)) % N === 0) st2.push([S, P]);
  }
  if (st1.length * st2.length * drives.length > 2e8) { msg.textContent = "Range too wide. Narrow the teeth range."; return; }
  /* max diameter: both rings' roots fit at a module the tool makes on each stage's
   * smallest gear, and sun 1 on the motor shaft reaches its root min there */
  const method = $("make").value, tool = searchTool(), room = rng.rootDiameter, rootMin = ROOT.min > 0 ? ROOT.min : 0;
  const need = new Map(), needOf = z => { if (!need.has(z)) need.set(z, SR.moduleForTool(method, tool, z)); return need.get(z); };
  /* the largest module 1 that fits (Infinity: no max diameter), or 0 */
  const fitM1 = (S1, P1, S2, P2) => {
    if (!(room > 0)) return room === null ? Infinity : 0;
    const m1 = SR.fitModule1(S1, P1, S2, P2, room), m2 = m1 * (S1 + P1) / (S2 + P2);
    return m1 >= needOf(Math.min(S1, P1)) && m2 >= needOf(Math.min(S2, P2)) ? m1 : 0;
  };
  const per = drives.map(() => []), t0 = performance.now();
  let count = 0, tooBig = 0, sunShort = 0;
  for (const [S1, P1] of st1) {
    const R1 = 2 * P1 + S1;
    for (const [S2, P2] of st2) {
      const m1 = fitM1(S1, P1, S2, P2);
      if (!m1) { tooBig++; continue; }
      const noRoom = m1 * (S1 - 2.5) < rootMin;
      const k = {s1: -P1 / S1, r1: P1 / R1, s2: -P2 / S2, r2: P2 / (2 * P2 + S2), c: 0};
      for (let di = 0; di < drives.length; di++) {
        const d = drives[di], best = per[di], den = k[d.inp] - k[d.fix];
        if (den === 0) continue;
        if (noRoom && d.inp === "s1") { sunShort++; continue; }
        const r = (k[d.out] - k[d.fix]) / den;
        if (!isFinite(r) || r === 0) continue;
        count++;
        if (t.signed ? r > 0 : r < 0 && !neg) continue;
        const err = Math.abs(Math.abs(r) / want - 1), teeth = S1 + P1 + S2 + P2;
        if (beff) { if (err <= WITHIN) best.push({r, err, teeth, S1, P1, S2, P2, d}); continue; }
        if (best.length === KEEP && err > best[KEEP - 1].err) continue;
        const same = best.findIndex(b => Math.abs(b.r - r) <= 1e-12 * Math.abs(r));
        if (same >= 0) { if (best[same].teeth <= teeth) continue; best.splice(same, 1); }
        best.push({r, err, teeth, S1, P1, S2, P2, d});
        best.sort((a, b) => a.err - b.err || a.teeth - b.teeth);
        if (best.length > KEEP) best.pop();
      }
    }
  }
  let best = [].concat(...per).sort((a, b) => a.err - b.err || a.teeth - b.teeth);
  /* the estimate above is per tooth count: check the exact teeth at their least shifts,
   * best first, until want pass (at most 60 checks, up to 40 ms each) */
  const exactly = (list, want) => {
    if (!(room > 0) || !(tool > 0)) return list;
    const out = [];
    let checks = 0;
    for (const b of list) {
      if (out.length >= want || checks++ >= 60) break;
      const small = SR.fitModule1(b.S1, b.P1, b.S2, b.P2, room) * Math.min(1, (b.S1 + b.P1) / (b.S2 + b.P2));
      if (SR.toolModuleOf(b.S1, b.P1, b.S2, b.P2, method, tool, sun2, N, small + 1e-9) <= small + 1e-9) out.push(b); else tooBig++;
    }
    return out;
  };
  if (beff) { /* same ratio and drive: keep the fewest teeth */
    const seen = new Map();
    best = best.filter(b => { const key = b.r.toPrecision(12) + SHORT[b.d.fix]; if (seen.has(key)) return false; seen.set(key, 1); return true; });
  }
  /* driven efficiency with the best shift (a few ms each, so only for what is listed) */
  const effOf = b => { const bs = SR.bestShifts(b.S1, b.P1, b.S2, b.P2, b.d, muS, sun2, N); return bs ? bs.fw : null; };
  if (beff) {
    /* score = (1 - w) x ratio error + w x efficiency lost. Rank by unshifted efficiency
     * first (fast), then work out the best shift for the leaders and rank again */
    const score = (b, e) => e === null ? Infinity : (1 - w) * b.err + w * (1 - e);
    for (const b of best) b.e0 = SR.flow(SR.kOf(b.S1, b.P1, b.S2, b.P2), b.d, SR.meshEtas(b.S1, b.P1, b.S2, b.P2, muS)).eff;
    best.sort((a, b) => score(a, a.e0) - score(b, b.e0));
    best = exactly(best, 3 * SHOW);
    for (const b of best) b.eff = effOf(b);
    best.sort((a, b) => score(a, a.eff) - score(b, b.eff) || a.err - b.err);
    best = best.slice(0, SHOW);
  } else {
    best = exactly(best, SHOW);
    best.forEach((b, i) => { if (i < 30) b.eff = effOf(b); });
  }
  /* nothing fits: auto SLA/EDM searches again with fine sizes, and SLA/EDM on with the
   * next smaller one (the largest whose range fits can leave too few teeth). Only when
   * the diameter was what limited it: else a smaller tool finds nothing more */
  const smaller = rng.fine && SR.fineTools(method).some(x => x < rng.tool - 1e-9);
  if (!best.length && room > 0 && (tooBig || rng.hi < SR.TEETH_HI_MAX) && (rng.fine ? smaller && (SOFT.fine ? $("fine").checked : true) : !SOFT.fine)) {
    const was = FINE_BELOW;
    FINE_BELOW = rng.fine ? rng.tool : FINE_ANY;
    const again = search(null, true);
    if (again && again.length) return again;
    FINE_BELOW = was; teethAuto();
  }
  LAST = best; LASTN = N;
  const ms = (performance.now() - t0).toFixed(0);
  msg.textContent = best.length ? count.toLocaleString() + " gearboxes checked in " + ms + " ms." : sunShort ? "None leave sun 1 its " + fx(rootMin) + " mm root min in " + fx(val("dmax")) + " mm. Raise the max diameter, or lower the shaft, fit or smallest wall." : (tooBig ? "None fit with " + N + " planets in " + fx(val("dmax")) + " mm. Raise the max diameter, use a smaller tool, or change the target." : "None fit with " + N + " planets. Widen the teeth range.");
  body.innerHTML = '<option value="">' + (best.length ? "Pick 1 of " + best.length : "None") + "</option>" + best.map((b, i) => '<option value="' + i + '">' + fmtRatio(b.r, 7) + ", " + UNITS_PCT(b.err) + " off, " + b.S1 + "-" + b.P1 + "-" + b.S2 + "-" + b.P2 + ", " + SHORT[b.d.inp] + "/" + SHORT[b.d.fix] + "/" + SHORT[b.d.out] + (b.eff === undefined ? "" : b.eff === null ? ", no good shift" : ", " + (100 * b.eff).toFixed(1) + "% eff") + "</option>").join("");
  body.value = "";
  return best;
}
/* ratio error: % down to 0.01%, then ppm, then ppb; exact only when the floats match */
function UNITS_PCT(x) {
  if (x < 1e-13) return "exact";
  const g = v => String(+v.toPrecision(2));
  return x >= 1e-4 ? g(100 * x) + "%" : x >= 1e-7 ? g(1e6 * x) + " ppm" : g(1e9 * x) + " ppb";
}

/* ---------- wiring ---------- */
function savedState() { const o = Object.fromEntries(inputs.map(i => [i, $(i).type === "checkbox" ? $(i).checked : $(i).value])); o.locks = LOCK; o.soft = SOFT; o.fineBelow = FINE_BELOW; o.units = UNIT; o.mv = 2; return o; }
function save() { try { localStorage.setItem("splitring", JSON.stringify(savedState())); } catch (e) {} }
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem("splitring") || "{}");
    if (s.sun2 !== undefined) $("sun2").checked = s.sun2;
    fillSelects(); fillMaterials(); fillScrews();
    if (s.carrier === true) s.carrier = "mid"; else if (s.carrier === false) s.carrier = "none";
    /* saved before brass became the default metal: keep the old metal picks out */
    if (s.mv !== 2) for (const i of ["pmat", "cmat", "lin"]) delete s[i];
    for (const i of inputs) if (s[i] !== undefined) { if ($(i).type === "checkbox") $(i).checked = s[i]; else $(i).value = s[i]; }
    if (s.locks) for (const f in LOCK) if (s.locks[f] !== undefined) LOCK[f] = !!s.locks[f];
    for (const f in LOCK) setLock(f, LOCK[f]);
    /* saved before the locks: a typed value was yours */
    /* fields that became auto later: a saved value was yours, but the old teeth defaults
     * (8 to 40) and a field never saved go auto */
    const oldDefault = {lo: "8", hi: "40"};
    for (const f in SOFT) setSoft(f, s.soft && f in s.soft ? !!s.soft[f] : s[f] !== undefined && String(s[f]).trim() !== "" && String(s[f]) !== oldDefault[f]);
    if (s.units) Object.assign(UNIT, s.units);
    FINE_BELOW = s.fineBelow > 0 ? s.fineBelow : 0;
    $("wtv").textContent = $("wt").value + "%";
  } catch (e) { fillSelects(); fillMaterials(); fillScrews(); }
}
/* the hole box: which rows apply, and the holes the parts get */
function renderHoles() {
  const HZ = D && D.HZ, C = STR && STR.result.carrier, H = STR && STR.result.sunHold, mm = v => UN.fmt(v, 3) + "\u00a0mm";
  const lined = !!(C && C.d > 0 && !C.needle && C.rbo > C.rb + 1e-9);
  $("screwgrid").hidden = !HZ; $("lholebox").hidden = !lined;
  const out = [], dia = "\u2300", x = " \u00d7 ", mid = " \u00b7 ";
  if (HZ) {
    const P = HZ.layout, e = HZ.screws.ear, o = HZ.screws.out, kind = h => (h.kind === "insert" ? "insert " : "tap ") + dia + mm(h.d);
    const lo = o.hole.thread, hi = P.outputHoleDepth, deep = h => (h.through ? " through " + mm(h.part) : x + mm(Math.max(0, h.depth)) + " deep");
    soft("edep", fx(P.earHole.fromEntry)); soft("odep", fx(P.outHole.fromEntry));
    out.push("Ears " + e.n + x + e.s.name + ": " + kind(P.earHole) + deep(P.earHole) + mid + "feet " + dia + mm(P.footHoleDiameter) + (P.earScrewLength ? mid + e.s.name + x + P.earScrewLength + "\u00a0mm" : ""));
    out.push("Output " + o.n + x + o.s.name + ": " + kind(P.outHole) + deep(P.outHole) + mid + "screw = part + " + (Math.abs(hi - lo) < 1e-6 ? mm(hi) : UN.fmt(lo, 3) + " to " + mm(hi)));
    /* a through output hole over the top carrier plate: the screw tip has only the end play */
    if (P.outHole.through && P.outputScrewRadius - P.outHole.d / 2 < P.plateOuterRadius) out.push('<span class="mid">Output through: screw tips ' + mm(SH.L.clearance) + " max under ring 2's top, or they rub the carrier</span>");
  }
  const ph = d => dia + mm(Math.max(0.1, d + D.holes.pin));
  if (H && D && D.sun2) out.push("Sun pin " + dia + mm(H.d) + ": " + ph(H.d) + " in sun 1 top, cap");
  if (C && C.d > 0 && D && D.carrier === "pin") out.push("Carrier pins " + dia + mm(C.d) + ": " + ph(C.d) + " in plates");
  if (lined) out.push("Lining " + dia + mm(2 * C.rbo) + ": planet " + dia + mm(Math.max(2 * C.rb, 2 * C.rbo + D.holes.lining)));
  const SF = STR && STR.shaft;
  $("shaftbox").hidden = !SF;
  if (SF) out.push("Input shaft " + SF.name + " " + mm(SF.size) + (SF.detailName ? " (" + SF.detailName.toLowerCase() + " " + mm(SF.detail) + ")" : "") + x + mm(SF.depth) + " deep: holds " +
    UN.fmt(SF.capacity, 3) + "\u00a0N\u00b7m, SF " + UN.fmt(SF.holdSf, 3) + mid + "hub burst SF " + UN.fmt(SF.burstSf, 3) +
    (SF.flatWidth ? mid + "flats " + mm(SF.flatWidth) : "") + (SF.printed ? mid + "printed, twist SF " + UN.fmt(SF.twistSf, 3) : "") + (SF.pressed ? mid + "pressed" : ""));
  if (D && D.holes.bevel > 0 && ((C && C.d > 0) || H)) out.push("Bevel " + mm(D.holes.bevel) + " at each pin");
  /* all text built here from numbers and fixed words */
  $("holemsg").innerHTML = out.concat(D ? D.holes.notes.map(n => '<span class="mid">' + n + "</span>") : []).join("<br>");
}
function refresh() { teethAuto(); sizeDesign(); D = design(); if (renderer) build(); renderChecks(); renderStrength(); renderHoles(); renderSearchErr(); save(); }

restore(); readSpeed();
try { teethAuto(); sizeDesign(); D = design(); renderChecks(); renderStrength(); renderHoles(); renderSearchErr(); }
catch (e) { showPageError(e.message || String(e), "first sizing"); }  /* the inputs and the 3D view still start */
for (const f in SOFT) {
  /* runs before the refresh on the same change: a typed value locks, an emptied one unlocks */
  $(f).addEventListener("change", () => setSoft(f, $(f).type === "checkbox" || !!$(f).value.trim()));
  page.querySelector('button.lock[data-f="' + f + '"]').onclick = () => { setSoft(f, !SOFT[f]); refresh(); };
}
["s1", "p1", "s2", "p2", "n", "tsf", "ks", "make", "nozzle", "mill", "swall", "sedge", "rpm", "mu", "oil", "carrier", "pin", "amb", "hc", "mp", "mj", "lj", "ol", "ov", "tmin", "tmax", "mmin", "gmat", "gE", "gB", "gC", "gH", "gK", "tip", "pmat", "pY", "pK", "cmat", "cK", "lin", "lint", "brg", "life", "slv", "slvmat", "slvside", "slvt", "slvp", "slvtol", "exy", "oxy", "escr", "oscr", "ethru", "othru", "edep", "odep", "eins", "oins", "phole", "lhole", "bevel", "shp", "shs", "shd", "shz", "shf", "sha_round", "sha_d", "sha_dd", "sha_hex", "sha_square", "sha_trilobe", "sha_ptrilobe", "sha_spline", "sha_serrated", "sha_knurled", "shprint",
 "xs1", "xp1", "xp2", "xbest"].forEach(i => $(i).addEventListener("change", refresh));
for (const f in LOCK) {
  $(f).addEventListener("change", () => { if ($(f).value.trim()) setLock(f, true); refresh(); });
  page.querySelector('button.lock[data-f="' + f + '"]').onclick = () => { setLock(f, !LOCK[f]); refresh(); };
}
$("sn").addEventListener("change", () => { search(); save(); });
/* the search box's shaft is the input shaft's size: typing or locking either sets both */
$("sshs").addEventListener("change", () => { $("shs").value = $("sshs").value; setSoft("shs", SOFT.sshs); refresh(); search(); save(); });
page.querySelector('button.lock[data-f="sshs"]').onclick = () => { setSoft("shs", !SOFT.shs); if (SOFT.shs) $("shs").value = $("sshs").value; refresh(); search(); save(); };
/* what sets sun 1's root min searches again */
["sroot", "shs", "shp", "shf", "swall", "shprint"].forEach(i => $(i).addEventListener("change", () => { search(); save(); }));
for (const f of ["sroot", "shs", "shp", "shf", "swall"]) page.querySelector('button.lock[data-f="' + f + '"]').addEventListener("click", () => { search(); save(); });
/* max diameter and tool set the auto teeth range and smallest module: size and search again */
["dmax", "tool", "fine"].forEach(i => $(i).addEventListener("change", () => { refresh(); search(); save(); }));
page.querySelector('button.lock[data-f="fine"]').onclick = () => { setSoft("fine", !SOFT.fine); refresh(); search(); save(); };
$("sun2").addEventListener("change", () => { fillSelects(); refresh(); search(); });
$("oil").addEventListener("change", () => { $("mu").value = $("oil").checked ? "0.04" : "0.3"; refresh(); });

["min", "mfix", "mout"].forEach(i => $(i).addEventListener("change", refresh));
["spd", "fade", "expl"].forEach(i => $(i).addEventListener("input", save));
$("spd").addEventListener("input", readSpeed);
$("ang").addEventListener("input", () => { theta = +$("ang").value * Math.PI / 180; renderChecks(); });
$("play").onclick = () => { playing = !playing; $("play").textContent = playing ? "Pause" : "Play"; renderChecks(); };
$("reset").onclick = () => { theta = 0; $("ang").value = 0; renderChecks(); };
$("sform").addEventListener("submit", e => { search(e); save(); });
$("wt").addEventListener("input", () => { $("wtv").textContent = $("wt").value + "%"; });
$("wt").addEventListener("change", () => { $("wtv").textContent = $("wt").value + "%"; search(); save(); });
$("res").addEventListener("change", () => { if ($("res").value !== "") loadResult(+$("res").value); });
search();
$("opt").onclick = () => { OPT = {max: true}; refresh(); };
$("effchart").addEventListener("click", e => { const i = e.target && e.target.getAttribute && e.target.getAttribute("data-i"); if (i !== null && i !== undefined) pickFront(+i); });
/* ---------- STL files: one per part, as made (the shapes drawn), at angle 0 ---------- */
/* STL zip folder by how each part is made: metal (milled gears, pins, linings, metal
 * plates), printed plastic, plastic milled when Made by is CNC, or cast (silicone, nitrile) */
function stlFolder(file) {
  const gear = MA.MATERIALS[$("gmat").value], sleeve = SL.SLEEVE_MATERIALS[$("slvmat").value];
  const gearFolder = gear && gear.cnc ? "metal" : $("make").value === "cnc" ? "milled_plastic" : "printed";
  if (/_pin(_|$)|_lining$/.test(file)) return "metal";
  if (/^planet_\d+_sleeve_/.test(file)) return sleeve && sleeve.cast ? "cast" : "printed";
  if (/^carrier_plate|^sun_2_cap/.test(file)) return $("cmat").value ? "metal" : gearFolder;
  return gearFolder;
}
function stlParts() {
  if (!D) throw new Error("No design to export.");
  if (!driveOk(drive())) throw new Error("Fix the drive first: " + (driveErr(drive()) || "no valid drive") + ".");
  if (!scene) throw new Error("The 3D library did not load, so there are no part shapes to export.");
  if (!renderer || !parts.s1) build();
  /* rest pose: angle 0, not pulled apart */
  const keep = {theta, expl: $("expl").value};
  theta = 0; $("expl").value = "0"; update(); scene.updateMatrixWorld(true);
  const list = [], name = id => ($(id) && $(id).value) || "";
  const gear = name("gmat") || "gear material", carrier = name("cmat") || gear, pin = name("pmat") || "pin metal";
  const isBought = c => c.material === mats.screw || c.material === mats.bearing;
  const meshes = (objs, keepIt) => { const out = []; for (const o of objs) if (o) o.traverse(c => { if (c.isMesh && !isBought(c) && keepIt(c)) out.push(c); }); return out; };
  const add = (file, material, objs, keepIt) => { const m = meshes(objs, keepIt || (() => true)); if (m.length) list.push({file, folder: stlFolder(file), material, meshes: m}); };
  const notAxle = c => c.material !== mats.axle, axle = c => c.material === mats.axle;
  add("sun_1", gear, [parts.s1]);
  add("ring_1", gear, [parts.r1]);
  add("ring_2", gear, [parts.r2]);
  if (parts.sl) {
    /* the housing sleeve is printed in segments, three meshes each */
    const kids = parts.sl.children;
    for (let k = 0; 3 * k < kids.length; k++) add("housing_sleeve_" + (k + 1), gear, kids.slice(3 * k, 3 * k + 3));
  }
  add("sun_2", gear, [parts.s2]);
  if (parts.sp) { add("sun_2_cap", carrier, [parts.sp], notAxle); add("sun_2_pin", pin, [parts.sp], axle); }
  if (parts.c) {
    const plates = parts.c.children.filter(notAxle), pins = parts.c.children.filter(axle);
    if (plates.length === 1) add("carrier_plate", carrier, plates);
    else plates.forEach((pl, i) => add(i ? "carrier_plate_top" : "carrier_plate_bottom", carrier, [pl]));
    pins.forEach((pm, i) => add("carrier_pin_" + (i + 1), pin, [pm]));
  }
  const sleeveMat = name("slvmat") || "sleeve material", lining = name("lin") || "lining metal";
  D.planets.forEach((p, i) => {
    const n = "planet_" + (i + 1), kids = p.grp.children;
    const core = c => c.material !== mats.shell && (c.material !== mats.axle || c.userData.planetBody);
    add(n, gear, kids, core);
    if (D.sleeve) for (const st of D.sleeve.stages) add(n + "_sleeve_" + st, sleeveMat, [st === 1 ? p.a : p.b], c => c.material === mats.shell);
    add(n + "_lining", lining, kids, c => c.material === mats.axle && !c.userData.planetBody);
  });
  /* each part to binary STL with three.js's STLExporter (rest pose, world frame, mm), read back
   * with its STLLoader, and each mesh's triangles in the file checked as its own solid:
   * a part's solids may touch or overlap, which a slicer merges */
  if (!(THREE.STLExporter && THREE.STLLoader)) throw new Error("three.js's STL exporter did not load. Reload the page.");
  const exporter = new THREE.STLExporter(), loader = new THREE.STLLoader();
  for (const part of list) {
    const meshes = part.meshes;
    /* the exporter only walks what it is given: these meshes, in place in the scene */
    const view = exporter.parse({traverse: visit => meshes.forEach(visit)}, {binary: true});
    const corners = loader.parse(view.buffer).attributes.position.array;
    const check = {triangles: 0, shells: 0, open: 0, flipped: 0, degenerate: 0, volume: 0, closed: true};
    let at = 0;
    for (const m of meshes) {
      const g = m.geometry, n = 3 * (g.index ? g.index.count : g.attributes.position.count);
      const c = G.stl.check(corners.subarray(at, at + n));
      at += n;
      for (const k of ["triangles", "shells", "open", "flipped", "degenerate", "volume"]) check[k] += c[k];
      check.closed = check.closed && c.closed && c.volume > 0;
    }
    part.stl = new Uint8Array(view.buffer); part.check = check;
    delete part.meshes;
  }
  theta = keep.theta; $("expl").value = keep.expl; update();
  return list;
}
/* what the assembly guide needs (split_ring/split_ring_assembly.js), from the design and
 * the STL list; radii in mm from the drawn outlines */
function assemblyData(list) {
  const F = D.fit || {}, X = D.sh.x, HA = D.sh.ha || {}, HZ = D.HZ;
  const rOut = (z, m, x, ha) => Math.max(...outline(z, m, false, x, ha).map(p => p.length()));
  const rIn = (z, m, x) => Math.min(...outline(z, m, true, x).map(p => p.length()));
  const c = F.carrier && F.carrier.c;
  const radii = {sun1Tip: rOut(D.S1, D.m1, X.s1, HA.s1), sun2Tip: D.sun2 ? rOut(D.S2, D.m2, X.s2, HA.s2) : 0, capR: F.sun ? F.sun.cap.rOut : 0,
                 plateIn: c ? c.rIn : 0, plateOut: c ? c.rOut : 0, cd: D.centerDistance,
                 p1Tip: rOut(D.P1, D.m1, X.p1, HA.p1), p2Tip: rOut(D.P2, D.m2, X.p2, HA.p2), ring1Tip: rIn(D.R1, D.m1, X.r1), ring2Tip: rIn(D.R2, D.m2, X.r2)};
  const S = parts.sp && F.sun ? {pinD: 2 * F.sun.pin.r, pinLen: F.sun.pin.z1 - F.sun.pin.z0, capR: F.sun.cap.rOut} : null;
  const C = F.carrier ? {type: "pin", n: F.carrier.pins.length, pinD: 2 * F.carrier.pins[0].r, pinLen: F.carrier.pins[0].z1 - F.carrier.pins[0].z0}
    : D.carrier === "mid" && parts.c ? {type: "mid"} : null;
  const planets = {n: D.N, lining: F.planet && F.planet.lining > 0 ? {d: 2 * F.planet.lining, fit: D.holes.lining} : null,
                   needle: D.needle ? D.needle.name || String(D.needle) : null, sleeves: D.sleeve ? {stages: D.sleeve.stages} : null};
  let housed = null;
  if (HZ) {
    const P = HZ.layout, e = HZ.screws.ear, o = HZ.screws.out;
    housed = {ear: {n: e.n, name: e.s.name, length: P.earScrewLength, insert: P.earHole.kind === "insert"},
              out: {n: o.n, name: o.s.name, insert: P.outHole.kind === "insert", through: P.outHole.through, depth: Math.max(0, P.outHole.fromEntry)},
              segments: SH.L.segments, endPlay: SH.L.clearance};
  }
  return {title: [D.S1, D.P1, D.S2, D.P2].join("-"), files: list.map(p => ({file: p.file, folder: p.folder})), sun: S, carrier: C, planets, radii, housed,
          oiled: $("oil").checked, shaft: D.shaft ? {name: D.shaft.name.replace(/^[A-Z](?=[a-z])/, ch => ch.toLowerCase()) + " " + UN.fmt(D.shaft.size, 3) + " mm", pressed: D.shaft.pressed} : null};
}
/* what the design file (lib/report.js) needs: every input as the page
 * shows it, the two result lists and the red bars. The view controls are left out. */
const VIEW_ONLY = new Set(["spd", "fade", "expl"]);
function designData() {
  const fields = [];
  for (const id of inputs) {
    const e = $(id);
    if (VIEW_ONLY.has(id) || !e) continue;
    const box = e.closest ? e.closest("label") : null;
    if (e.closest && e.closest("[hidden]")) continue;
    let label = e.getAttribute && e.getAttribute("aria-label");
    if (!label && box) label = Array.from(box.childNodes).filter(n => n !== e && !(n.contains && n.contains(e)) && !/^(SELECT|INPUT|BUTTON)$/.test(n.nodeName)).map(n => n.textContent).join(" ");
    if (!label && box) label = Array.from(box.querySelectorAll(".tip")).map(n => n.textContent).join(" ");
    const legend = e.closest && e.closest("fieldset") ? e.closest("fieldset").querySelector("legend") : null;
    const value = e.type === "checkbox" ? (e.checked ? "yes" : "no") : e.options && e.selectedIndex >= 0 ? e.options[e.selectedIndex].text : e.value;
    fields.push({group: legend ? legend.textContent.trim() : "", label: String(label || id).replace(/\s+/g, " ").trim(), value: String(value),
                 auto: (id in LOCK && !LOCK[id]) || (id in SOFT && !SOFT[id])});
  }
  const errors = ["pageerr", "driveerr", "designerr", "sizeerr", "holeerr"].filter(i => !$(i).hidden).map(i => $(i).textContent.trim());
  if (!$("warn").hidden) errors.push($("warntxt").textContent.trim());
  return {title: D ? [D.S1, D.P1, D.S2, D.P2].join("-") : "", exported: new Date().toISOString(), ratio: $("bigratio").textContent, fields,
          checks: $("checks").innerHTML, strength: $("strength").innerHTML, errors, saved: savedState()};
}
function exportStl() {
  const err = $("stlerr"), msg = $("stlmsg");
  err.hidden = true; msg.textContent = "";
  try {
    if (!G.stl) throw new Error("lib/stl.js did not load. Reload the page.");
    const list = stlParts(), title = [D.S1, D.P1, D.S2, D.P2].join("-");
    if (!window.fflate) throw new Error("The zip library (fflate) did not load. Reload the page.");
    const bad = list.filter(p => !p.check.closed || p.check.volume <= 0);
    const text = fflate.strToU8, files = {};
    for (const p of list) files[p.folder + "/" + p.file + ".stl"] = p.stl;
    const vol = p => p.check.volume / 1000;
    const rows = ["file, made, material, shells, volume cm3, closed"].concat(list.map(p => [p.folder + "/" + p.file + ".stl", p.folder, p.material.replace(/,/g, ";"), p.check.shells, vol(p).toFixed(3), p.check.closed ? "yes" : "no"].join(", ")));
    files["parts.csv"] = text(rows.join("\n") + "\n");
    const guide = G.splitAssembly ? G.splitAssembly.guide(assemblyData(list)) : null;
    if (guide) files["assembly.html"] = text(guide.html);
    if (G.splitReport) {
      const design = G.splitReport.report(designData());
      files["design/design.json"] = text(design.json);
      files["design/design.html"] = text(design.html);
    }
    const blob = new Blob([fflate.zipSync(files)], {type: "application/zip"}), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "split_ring_" + title + ".zip";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    msg.textContent = list.length + " parts, " + (bad.length ? bad.length + " open" : "all closed");
    if (bad.length) {
      err.hidden = false;
      err.textContent = "Not closed solids: " + bad.map(p => p.file + " (" + p.check.open + " open edges, " + p.check.flipped + " flipped)").join(", ") + ". A slicer may repair them; check before printing.";
    }
    return list;
  } catch (e) { err.hidden = false; err.textContent = "STL export failed: " + e.message; return null; }
}
$("stl").addEventListener("click", exportStl);
const api = window.splitRing = {stlParts, stlFolder, exportStl, designData, assembly: () => G.splitAssembly.guide(assemblyData(stlParts())), motion: () => motionOf(STR), optimize: () => { OPT = {max: true}; refresh(); return FRONT; }, pickFront, front: () => FRONT, pose: th => { theta = th; renderChecks(); return {w: pose(th), a: analyse()}; }, design: () => D, search, strength: () => STR, refresh,
  parseTarget, loadResult, results: () => LAST, driveErr: () => driveErr(drive()), speed: () => SPEED};
/* inner functions the node tests check directly */
api.helpers = {fmtRatio, UNITS_PCT, outline, coreOf, sleeveOuter, refresh};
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
  const markup = root.gbox.splitRingMarkup;
  shadow.innerHTML = "<style>" + markup.css + "</style>" + markup.html;
  return mount(shadow);
}

root.gbox = root.gbox || {};
root.gbox.splitRingPage = {mount, mountIn};
if (typeof module !== "undefined") module.exports = root.gbox.splitRingPage;
})(typeof window !== "undefined" ? window : globalThis);
