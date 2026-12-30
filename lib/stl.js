/* Closed-solid check for the STL export. The STL files themselves are written by
 * three.js's STLExporter and read back by its STLLoader; this checks each solid as
 * it comes back out of the file.
 *
 * Triangles: a flat array of numbers (plain or Float32Array), 9 per triangle (x y z of
 * three corners, in mm), counter clockwise seen from outside, as three.js builds its
 * solids.
 *
 * Libraries do have this check too, but typically general 3D libraries with many
 * other functions. Check it again later, in a general code-to-library replacement;
 * for now it is one function from much larger libraries. */
(function (root) {
  "use strict";

  /* Closed-solid check. Corners closer than `weld` (mm, WELD by default) are one vertex. A closed,
   * consistently wound shell uses each edge once in each direction. Returns the
   * triangle count, how many separate shells, the open (unpaired) edges, the edges
   * used twice in one direction (flipped faces), zero-area triangles, and the volume
   * (mm^3, signed: positive when the faces point out). */
  /* The parts' meshes come from OpenCascade (lib/cad.js), where faces share their edges'
   * points exactly, so this only has to absorb float rounding (STL files are 32 bit
   * floats: 4e-6 mm at 50 mm). Not more: a fine mesh of a narrow face (a bevel gear's
   * sleeve) has real points 8e-5 mm apart, and 1e-4 joined them into flipped edges */
  const WELD = 1e-5;
  function check(tris, weld) {
    const w = weld || WELD, key = new Map(), ids = [];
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

  const api = {check};
  root.gbox = root.gbox || {};
  root.gbox.stl = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
