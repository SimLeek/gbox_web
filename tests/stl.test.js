/* STL export: the closed-solid check, and the page button's zip from three.js's
 * STLExporter and fflate. */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const {unzipSync, strFromU8} = require("fflate");
const ST = require("../lib/stl.js");
const {load, npmFile} = require("./page_shim.js");
const {loadCad} = require("./cad_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

/* a box from (0,0,0) to (a,b,c), faces wound counter clockwise from outside */
function box(a, b, c) {
  const P = [[0, 0, 0], [a, 0, 0], [a, b, 0], [0, b, 0], [0, 0, c], [a, 0, c], [a, b, c], [0, b, c]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const tris = [];
  for (const [p, q, r, s] of quads) for (const t of [[p, q, r], [p, r, s]]) for (const i of t) tris.push(...P[i]);
  return tris;
}

test("closed-solid check: a box is closed with its volume; a missing face, a flipped face and an inside-out box are caught", () => {
  const ok = ST.check(box(1, 2, 3));
  assert.ok(ok.closed);
  assert.strictEqual(ok.shells, 1);
  assert.ok(Math.abs(ok.volume - 6) < 1e-9);
  const open = ST.check(box(1, 2, 3).slice(0, 9 * 10));
  assert.ok(!open.closed && open.open > 0);
  const t = box(1, 2, 3), f = t.slice(9, 18);
  t.splice(9, 9, ...f.slice(0, 3), ...f.slice(6, 9), ...f.slice(3, 6));
  assert.ok(!ST.check(t).closed, "one face wound the wrong way");
  const inv = [], b = box(1, 2, 3);
  for (let i = 0; i < b.length; i += 9) inv.push(...b.slice(i, i + 3), ...b.slice(i + 6, i + 9), ...b.slice(i + 3, i + 6));
  const c = ST.check(inv);
  assert.ok(c.closed && c.volume < 0, "inside out: closed, but negative volume");
  const two = ST.check(box(1, 1, 1).concat(box(1, 1, 1).map((v, i) => i % 3 === 0 ? v + 5 : v)));
  assert.strictEqual(two.shells, 2);
});

/* the page with its CDN libraries from node_modules; the download is caught, not saved */
async function pageWithLibraries(saved) {
  const cad = await loadCad();
  return load(PAGE, saved ? JSON.stringify(Object.assign({mv: 2}, saved)) : null, ctx => {
    ctx.Blob = function (parts) { ctx.zipped = parts[0]; };
    ctx.URL = {createObjectURL: () => "blob:zip", revokeObjectURL() {}};
    ctx.document.createElement = () => ({click() { ctx.clicked = this.download; }, remove() {}});
    ctx.document.body = {appendChild() {}};
    ctx.setTimeout = () => {};
  }, {libraries: true, cad});
}

test("page: the CDN scripts are the versions in node_modules", () => {
  const html = fs.readFileSync(PAGE, "utf8"), cdn = [...html.matchAll(/<script src="(https:[^"]+)"/g)].map(m => m[1]);
  assert.ok(cdn.length >= 5);
  for (const url of cdn) assert.ok(fs.existsSync(npmFile(url)), url);
});

for (const saved of [null, {slv: true, make: "print"}]) {
  test("page: STL zip from three.js's STLExporter and fflate reads back as closed solids" + (saved ? ", sleeved" : ""), async () => {
    const {ctx, els} = await pageWithLibraries(saved);
    const list = await ctx.splitRing.exportStl();
    assert.ok(list, els.stlerr.textContent);
    assert.ok(els.stlerr.hidden, els.stlerr.textContent);
    assert.match(els.stlmsg.textContent, new RegExp("^" + list.length + " parts, all closed, STL and STEP$"));
    assert.match(ctx.clicked, /^split_ring_.*\.zip$/);
    const files = unzipSync(ctx.zipped), names = Object.keys(files);
    for (const n of ["parts.csv", "assembly.html", "design/design.json", "design/design.html", "metal/input_shaft.stl", "metal/input_shaft.step"]) assert.ok(names.includes(n), n);
    const stls = names.filter(n => n.endsWith(".stl"));
    assert.strictEqual(stls.length, list.length);
    assert.ok(stls.every(n => /^(printed|metal|milled_plastic|cast)\/[a-z0-9_]+\.stl$/.test(n)), stls.join(" "));
    const loader = new ctx.THREE.STLLoader();
    for (const n of stls) {
      const bytes = files[n], count = new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true);
      assert.strictEqual(bytes.length, 84 + 50 * count, n);
      const corners = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)).attributes.position.array;
      assert.strictEqual(corners.length, 9 * count, n);
      const part = list.find(p => p.folder + "/" + p.file + ".stl" === n);
      assert.ok(part && part.check.closed && part.check.volume > 0, n);
      /* the file as a whole: every edge paired (touching solids may share edges) */
      assert.strictEqual(ST.check(corners).open, 0, n);
    }
    /* each part's STEP beside its STL, one solid */
    for (const p of list) {
      const step = files[p.folder + "/" + p.file + ".step"];
      assert.ok(step, p.file + ".step");
      assert.match(strFromU8(step.subarray(0, 64)), /^ISO-10303-21;/);
      assert.strictEqual(p.solids, 1, p.file);
    }
    const csv = strFromU8(files["parts.csv"]).trim().split("\n");
    assert.strictEqual(csv.length, 1 + list.length);
    assert.strictEqual(JSON.parse(strFromU8(files["design/design.json"])).format, "gbox_web split ring design");
  });
}

test("page: the STL button says which library did not load", async () => {
  const cad = await loadCad();
  const {ctx, els} = load(PAGE, null, c => { c.fflate = undefined; }, {libraries: true, cad});
  assert.strictEqual(await ctx.splitRing.exportStl(), null);
  assert.match(els.stlerr.textContent, /STL export failed: The zip library \(fflate\) did not load/);
  const lost = load(PAGE, null, c => { c.THREE.STLExporter = undefined; }, {libraries: true, cad});
  assert.strictEqual(await lost.ctx.splitRing.exportStl(), null);
  assert.match(lost.els.stlerr.textContent, /STL export failed: three\.js's STL exporter did not load/);
});

test("page: the STL button says why in the red bar when there are no part shapes", async () => {
  const {ctx, els} = load(PAGE);
  const out = await ctx.splitRing.exportStl();
  assert.strictEqual(out, null);
  assert.ok(!els.stlerr.hidden);
  assert.match(els.stlerr.textContent, /STL export failed: The 3D library did not load/);
});

test("page: STL folders split metal, printed, milled plastic and cast parts", () => {
  const {load} = require("./page_shim.js");
  const page = require("path").join(__dirname, "..", "split_ring_viewer.html");
  const at = saved => load(page, JSON.stringify(Object.assign({mv: 2}, saved))).ctx.splitRing.stlFolder;
  let f = at({gmat: "PETG (Ultimaker)", make: "print", cmat: "", slvmat: "Pebax 3533 (82A)"});
  assert.deepEqual(["sun_1", "planet_2", "carrier_plate_top", "sun_2_cap", "carrier_pin_1", "sun_2_pin", "planet_1_lining", "planet_1_sleeve_2", "housing_sleeve_1"].map(f),
    ["printed", "printed", "printed", "printed", "metal", "metal", "metal", "printed", "printed"]);
  f = at({gmat: "PETG (Ultimaker)", make: "cnc", cmat: "Brass C360"});
  assert.deepEqual(["ring_1", "carrier_plate_bottom"].map(f), ["milled_plastic", "metal"]);
  f = at({gmat: "Aluminum 7075-T6 (milled)", make: "cnc", slvmat: "Silicone 30A (cast, Elastosil LR 3003/30)"});
  assert.deepEqual(["ring_2", "planet_1", "planet_1_sleeve_1", "housing_sleeve_2"].map(f), ["metal", "metal", "cast", "metal"]);
});
