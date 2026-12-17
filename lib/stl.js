/* STL export: binary STL from a triangle list, a closed-solid check, and a plain
 * (stored, uncompressed) zip so every part goes out as its own file in one download.
 *
 * Triangles: a flat array of numbers, 9 per triangle (x y z of three corners, in mm),
 * counter clockwise seen from outside, as three.js builds its solids.
 *
 * Binary STL (the de facto format, as 3D Systems' StereoLithography Interface
 * Specification lays out): an 80 byte header, a little endian uint32 triangle count,
 * then per triangle 12 float32 (normal, three corners) and a uint16 attribute count.
 * STL has no unit; slicers read millimetres. */
(function (root) {
  "use strict";

  /* binary STL bytes for one part; the normal comes from the corner order */
  function binary(tris, header) {
    const n = tris.length / 9, out = new Uint8Array(84 + 50 * n), view = new DataView(out.buffer);
    /* a header that starts with "solid" makes some readers take the file as ASCII */
    let text = String(header || "gbox_web").replace(/[^\x20-\x7e]/g, "?");
    if (/^\s*solid/i.test(text)) text = "binary " + text;
    text = text.slice(0, 80);
    for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
    view.setUint32(80, n, true);
    for (let t = 0, at = 84; t < n; t++, at += 50) {
      const p = tris.slice(9 * t, 9 * t + 9);
      const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
      const vals = [nx, ny, nz].concat(p);
      for (let k = 0; k < 12; k++) view.setFloat32(at + 4 * k, vals[k], true);
      view.setUint16(at + 48, 0, true);
    }
    return out;
  }

  /* Closed-solid check. Corners closer than `weld` (mm) are one vertex. A closed,
   * consistently wound shell uses each edge once in each direction. Returns the
   * triangle count, how many separate shells, the open (unpaired) edges, the edges
   * used twice in one direction (flipped faces), zero-area triangles, and the volume
   * (mm^3, signed: positive when the faces point out). */
  function check(tris, weld) {
    const w = weld || 1e-4, key = new Map(), ids = [];
    const vid = (x, y, z) => {
      const k = Math.round(x / w) + "," + Math.round(y / w) + "," + Math.round(z / w);
      let id = key.get(k); if (id === undefined) { id = key.size; key.set(k, id); } return id;
    };
    for (let i = 0; i < tris.length; i += 3) ids.push(vid(tris[i], tris[i + 1], tris[i + 2]));
    const edges = new Map(), parent = [];
    const find = a => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
    for (let i = 0; i < key.size; i++) parent[i] = i;
    let degenerate = 0, volume = 0;
    for (let t = 0; t < ids.length; t += 3) {
      const a = ids[t], b = ids[t + 1], c = ids[t + 2];
      const p = tris.slice(3 * t, 3 * t + 9);
      volume += (p[0] * (p[4] * p[8] - p[5] * p[7]) - p[1] * (p[3] * p[8] - p[5] * p[6]) + p[2] * (p[3] * p[7] - p[4] * p[6])) / 6;
      if (a === b || b === c || a === c) { degenerate++; continue; }
      for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u + ">" + v; edges.set(k, (edges.get(k) || 0) + 1); }
      parent[find(a)] = find(b); parent[find(b)] = find(c);
    }
    let open = 0, flipped = 0;
    for (const [k, cnt] of edges) {
      if (cnt > 1) flipped += cnt - 1;
      const [u, v] = k.split(">"), back = edges.get(v + ">" + u) || 0;
      if (back < cnt) open += cnt - back;
    }
    const used = new Set();
    for (let t = 0; t < ids.length; t += 3) if (ids[t] !== ids[t + 1] && ids[t + 1] !== ids[t + 2] && ids[t] !== ids[t + 2]) used.add(find(ids[t]));
    return {triangles: ids.length / 3, shells: used.size, open, flipped, degenerate, volume, closed: open === 0 && flipped === 0};
  }

  /* CRC-32 (IEEE 802.3, the zip one) */
  const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

  /* a zip of [{name, data: Uint8Array}], stored (method 0), per PKWARE's APPNOTE */
  function zip(files) {
    const enc = s => Uint8Array.from(String(s).replace(/[^\x20-\x7e]/g, "_"), ch => ch.charCodeAt(0));
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc(f.name), data = f.data, crc = crc32(data);
      const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0, true); lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true);  /* 1980-01-01 00:00 */
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
      const cd = new Uint8Array(46 + name.length), cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); cd.set(name, 46);
      parts.push(local, data); central.push(cd); offset += local.length + data.length;
    }
    const cdSize = central.reduce((a, c) => a + c.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    const all = parts.concat(central, [end]), out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
    let at = 0; for (const c of all) { out.set(c, at); at += c.length; }
    return out;
  }

  const api = {binary, check, crc32, zip};
  root.gbox = root.gbox || {};
  root.gbox.stl = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
