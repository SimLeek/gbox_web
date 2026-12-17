/* STL export: binary STL layout, the closed-solid check, the zip, and the page button. */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const zlib = require("zlib");
const ST = require("../lib/stl.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

/* a box from (0,0,0) to (a,b,c), faces wound counter clockwise from outside */
function box(a, b, c) {
  const P = [[0, 0, 0], [a, 0, 0], [a, b, 0], [0, b, 0], [0, 0, c], [a, 0, c], [a, b, c], [0, b, c]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const tris = [];
  for (const [p, q, r, s] of quads) for (const t of [[p, q, r], [p, r, s]]) for (const i of t) tris.push(...P[i]);
  return tris;
}

test("binary STL: 80 byte header, count, 50 bytes per triangle, outward normals", () => {
  const tris = box(1, 2, 3), bytes = ST.binary(tris, "solid name"), view = new DataView(bytes.buffer);
  assert.strictEqual(bytes.length, 84 + 50 * 12);
  assert.strictEqual(view.getUint32(80, true), 12);
  assert.notStrictEqual(String.fromCharCode(...bytes.slice(0, 5)).toLowerCase(), "solid", "a binary header must not read as ASCII STL");
  /* first face is the bottom (z = 0): normal -z, then its first corner */
  assert.deepStrictEqual([0, 1, 2].map(k => view.getFloat32(84 + 4 * k, true)), [0, 0, -1]);
  assert.deepStrictEqual([3, 4, 5].map(k => view.getFloat32(84 + 4 * k, true)), [0, 0, 0]);
});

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

test("zip: stored entries with the right CRC-32, readable back", () => {
  const a = Uint8Array.from([1, 2, 3, 250]), b = ST.binary(box(1, 1, 1), "x");
  assert.strictEqual(ST.crc32(Buffer.from("123456789")), 0xcbf43926, "the standard CRC-32 check value");
  assert.strictEqual(ST.crc32(a), zlib.crc32(a));
  const z = ST.zip([{name: "a.bin", data: a}, {name: "part.stl", data: b}]), view = new DataView(z.buffer);
  const end = z.length - 22;
  assert.strictEqual(view.getUint32(end, true), 0x06054b50);
  assert.strictEqual(view.getUint16(end + 10, true), 2);
  /* walk the central directory to each local entry and compare the data */
  let cd = view.getUint32(end + 16, true);
  for (const want of [a, b]) {
    assert.strictEqual(view.getUint32(cd, true), 0x02014b50);
    const n = view.getUint16(cd + 28, true), at = view.getUint32(cd + 42, true), size = view.getUint32(cd + 24, true);
    assert.strictEqual(view.getUint32(at, true), 0x04034b50);
    const start = at + 30 + view.getUint16(at + 26, true), data = z.slice(start, start + size);
    assert.deepStrictEqual(data, want);
    assert.strictEqual(view.getUint32(cd + 16, true), zlib.crc32(data));
    cd += 46 + n;
  }
});

test("page: the STL button says why in the red bar when there are no part shapes", () => {
  const {ctx, els} = load(PAGE);
  const out = ctx.splitRing.exportStl();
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
