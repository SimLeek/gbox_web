/* Bevel only: three.js solids for the bevel page, each a closed surface so its STL file is
 * a solid. Needs three.js loaded first (THREE); the gear's tooth loop (toothLoop) needs
 * no three.js, so node tests can check it.
 *
 * Gear: straight bevel teeth by Tredgold's back cone. At the outer end each tooth is the
 * virtual spur gear's tooth (z / cos d teeth, the outer module, as made by the tool:
 * lib/made_shape.js) laid on the back cone: a point at radius rho and angle phi_v on the
 * virtual gear sits at radius rho cos d, angle phi_v / cos d, and height
 * R cos d + (r_pitch - r) tan d along the axis. Every tooth line runs straight to the
 * apex, so the inner end is the outer end scaled by k = (R - b) / R. Under the teeth the
 * blank has a flat back face, a hub out to its end, the shaft's hole through it all, and
 * a flat front face. The gear is one closed tube of rings joined in order:
 *   outer teeth, back face edge, hub, hub end, bore (back), bore (front), front face
 *   edge, inner teeth, and back to the outer teeth along the tooth lines.
 * Each ring has a point at every angle of the tooth ring, so the bands between rings are
 * quads. Housing halves: prisms along y (the split plane's normal) and boss half tubes;
 * walls and corner cells, each corner with its screw's holes. */
"use strict";
(function (root) {
const TAU = Math.PI * 2;
const MS = () => (typeof module !== "undefined" ? require("../lib/made_shape.js") : root.gbox.madeShape);

/* the outer end's tooth ring of a gear body (bevel_calc.js body): [{phi, r, h}] with phi
 * rising, one turn, starting half a pitch before tooth 0 (centred on phi = 0) */
function toothLoop(g, make, bl) {
  const M = MS(), G = M.gear(g.zv, g.m, false, g.x, 1, make && make.method, make && make.tool > 0 ? make.tool : 0, bl || 0);
  const hp = M.halfPitch(G, G.trim ? 12 : 7), pitch = hp.slice().reverse().map(([x, y]) => [x, -y]).concat(hp.slice(1));
  const c = Math.cos(g.delta), t = Math.tan(g.delta), out = [];
  for (let i = 0; i < g.z; i++) {
    for (const [x, y] of pitch) {
      const rho = Math.hypot(x, y), phi = Math.atan2(y, x) / c + TAU * i / g.z, r = rho * c;
      const last = out[out.length - 1];
      if (last && phi - last.phi < 1e-9) continue;
      out.push({phi, r, h: g.R * c + (g.rp - r) * t});
    }
  }
  if (out.length > 1 && out[out.length - 1].phi - out[0].phi >= TAU - 1e-9) out.pop();
  return out;
}
/* radius where a ray from the origin at angle phi leaves a star shaped outline [[x, y]] */
function rayRadius(poly, phi) {
  const dx = Math.cos(phi), dy = Math.sin(phi);
  let best = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-15) continue;
    const t = (ax * ey - ay * ex) / den, s = (ax * dy - ay * dx) / den;
    if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9 && t > best) best = t;
  }
  return best;
}
/* the gear's rings as [x, y, z] in its own frame (z along the axis). bore: outline
 * [[x, y]] or a radius; rh: hub radius; hEnd: hub end height */
function gearRings(g, make, bl, bore, rh, hEnd) {
  const T = toothLoop(g, make, bl), k = g.k;
  const ring = (rOf, hOf) => T.map(p => { const r = rOf(p), h = hOf(p); return [r * Math.cos(p.phi), r * Math.sin(p.phi), h]; });
  const boreR = Array.isArray(bore) ? p => rayRadius(bore, p.phi) : () => bore;
  return [ring(p => p.r, p => p.h), ring(() => g.rc, () => g.hPlane), ring(() => rh, () => g.hPlane), ring(() => rh, () => hEnd),
          ring(boreR, () => hEnd), ring(boreR, () => g.hFront), ring(() => k * g.rc, () => g.hFront), ring(p => k * p.r, p => k * p.h)];
}
/* positions and triangle indices of a closed tube of rings (each the same length, the
 * last joined back to the first), wound so the volume is positive */
function tube(rings) {
  const n = rings[0].length, R = rings.length, pos = new Float32Array(3 * n * R), idx = [];
  rings.forEach((rg, j) => rg.forEach((p, i) => pos.set(p, 3 * (j * n + i))));
  for (let j = 0; j < R; j++) {
    const a = j * n, b = ((j + 1) % R) * n;
    for (let i = 0; i < n; i++) {
      const i1 = (i + 1) % n;
      idx.push(a + i, a + i1, b + i1, a + i, b + i1, b + i);
    }
  }
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const p = 3 * idx[t], q = 3 * idx[t + 1], r = 3 * idx[t + 2];
    vol += (pos[p] * (pos[q + 1] * pos[r + 2] - pos[q + 2] * pos[r + 1]) - pos[p + 1] * (pos[q] * pos[r + 2] - pos[q + 2] * pos[r]) + pos[p + 2] * (pos[q] * pos[r + 1] - pos[q + 1] * pos[r])) / 6;
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  return {pos, idx, volume: Math.abs(vol)};
}
function gearMesh(g, make, bl, bore, rh, hEnd, mat) {
  const T = tube(gearRings(g, make, bl, bore, rh, hEnd)), geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(T.pos, 3)); geo.setIndex(T.idx); geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}
/* a gear's frame as a three.js basis: (e1, y, u) */
function basisOf(F) { return new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.e1), new THREE.Vector3(...F.e2), new THREE.Vector3(...F.u)); }
/* the shaft: its outline [[x, y]] from height h0 to h1 along the gear's axis, gear frame.
 * hole {at (height), d (mm)}: a round hole across it along y, centred on the axis; cut as
 * the planks of the housing's holes: the stretch the hole spans in HOLE_LAYERS slices,
 * each the outline less the band |x| < the hole's half width there (the widest in the
 * slice), so every piece is a closed solid. */
const HOLE_LAYERS = 12;
function shaftMesh(outline, h0, h1, mat, hole) {
  const piece = (pts, a, b) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), {depth: b - a, bevelEnabled: false, curveSegments: 24});
    g.translate(0, 0, a); return new THREE.Mesh(g, mat);
  };
  const r = hole && hole.d > 0 ? hole.d / 2 : 0;
  if (!r || hole.at - r <= h0 || hole.at + r >= h1) return piece(outline, h0, h1);
  const grp = new THREE.Group(), clip = root.gbox.bevelHousing.clip;
  grp.add(piece(outline, h0, hole.at - r), piece(outline, hole.at + r, h1));
  for (let j = 0; j < HOLE_LAYERS; j++) {
    const a = hole.at - r + 2 * r * j / HOLE_LAYERS, b = hole.at - r + 2 * r * (j + 1) / HOLE_LAYERS;
    const near = a <= hole.at && b >= hole.at ? 0 : Math.min(Math.abs(a - hole.at), Math.abs(b - hole.at)), hw = Math.sqrt(Math.max(0, r * r - near * near));
    for (const q of [clip(outline, [1, 0], -hw), clip(outline, [-1, 0], -hw)]) if (q.length > 2) grp.add(piece(q, a, b));
  }
  return grp;
}
/* a prism along y: outline in the split plane ([[x, z]]), y from y0 to y1, holes: round
 * [{x, z, r}] or outlines [{pts: [[x, z]]}] */
function prismY(pts, y0, y1, mat, holes) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  for (const o of holes || []) {
    const h = o.pts ? new THREE.Path(o.pts.map(([x, z]) => new THREE.Vector2(x, z))) : new THREE.Path();
    if (o.pts) h.closePath(); else h.absarc(o.x, o.z, o.r, 0, TAU, true);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, {depth: y1 - y0, bevelEnabled: false, curveSegments: 32});
  g.translate(0, 0, -y1); g.rotateX(Math.PI / 2);   /* (x, z, -y): shape x, z; depth to y0..y1 */
  return new THREE.Mesh(g, mat);
}
/* a convex outline with the band lo < t . p < hi taken out: the pieces either side */
function bandOut(poly, t, lo, hi) {
  const clip = root.gbox.bevelHousing.clip;
  return [clip(poly, t, lo), clip(poly, [-t[0], -t[1]], -hi)].filter(q => q.length > 2);
}
/* one half of the housing (side +1: y >= 0, -1: y <= 0), from bevel_housing.js design().
 * With a pulley (layout.pulley): its guard walls, a hole in each that the output shaft
 * passes, the room's footprint out of the top or bottom plate, and the front window out
 * of the wall opposite the input. */
const LAYERS = 16;
function housingHalf(H, side, mat) {
  const P = H.layout, sc = H.screws, grp = new THREE.Group(), span = (a, b) => (side > 0 ? [a, b] : [-b, -a]);
  const add2 = (x, y) => [x[0] + y[0], x[1] + y[1]], scale = (x, k) => [x[0] * k, x[1] * k];
  const at = c => ({x: c[0], z: c[1]}), driver = c => Object.assign({r: sc.driver / 2}, at(c));
  const PR = P.pulley && P.pulley.ok ? P.pulley : null, opens = PR ? PR.openings : [];
  const plateWindow = opens.find(o => o.side === (side > 0 ? "top" : "bottom")), front = opens.find(o => o.side === "front");
  /* the plate: driver holes through the top half's */
  grp.add(prismY(P.outer, ...span(P.Yin - 0.01, P.Ytop), mat, (side > 0 ? sc.at.map(driver) : []).concat(plateWindow ? [{pts: plateWindow.poly}] : [])));
  for (const w of P.walls) {
    const Cp = w.cornerPrev, Cn = w.cornerNext, Bo = w.stripNext, Ao = w.stripPrev;
    const B = w.boss ? P.bosses[w.boss] : null;
    if (!B && front && front.wall === w) for (const q of bandOut([Cp, Cn, Bo, Ao], front.t, front.t0, front.t1)) grp.add(prismY(q, ...span(0, P.Yin), mat));
    else if (!B) grp.add(prismY([Cp, Cn, Bo, Ao], ...span(0, P.Yin), mat));
    else {
      const tl = Math.hypot(Cn[0] - Cp[0], Cn[1] - Cp[1]), t = [(Cn[0] - Cp[0]) / tl, (Cn[1] - Cp[1]) / tl];
      const Ain = scale(w.n, w.dIn), Aout = scale(w.n, w.dIn + P.tw);
      for (let j = 0; j < LAYERS; j++) {
        const y0 = B.bore * j / LAYERS, y1 = B.bore * (j + 1) / LAYERS, hw = Math.sqrt(Math.max(0, B.bore * B.bore - y0 * y0));
        grp.add(prismY([Cp, add2(Ain, scale(t, -hw)), add2(Aout, scale(t, -hw)), Ao], ...span(y0, y1), mat));
        grp.add(prismY([add2(Ain, scale(t, hw)), Cn, Bo, add2(Aout, scale(t, hw))], ...span(y0, y1), mat));
      }
      grp.add(prismY([Cp, Cn, Bo, Ao], ...span(B.bore, P.Yin), mat));
    }
    /* the corner after this wall: top half, the screw's clearance up to its head, then the
     * driver hole; bottom half, the tapped hole or insert below the split, solid under it */
    const c = w.screwAt, half = Math.min(sc.half, P.Yin), deep = Math.min(sc.half + root.gbox.bevelHousing.L.tipRoom, P.Yin);
    if (side > 0) {
      grp.add(prismY(w.cell, 0, half, mat, [Object.assign({r: sc.s.clr / 2}, at(c))]));
      if (half < P.Yin) grp.add(prismY(w.cell, half - 0.01, P.Yin, mat, [driver(c)]));
    } else {
      grp.add(prismY(w.cell, -deep, 0, mat, [Object.assign({r: sc.hole.d / 2}, at(c))]));
      if (deep < P.Yin) grp.add(prismY(w.cell, -P.Yin, -deep + 0.01, mat));
    }
  }
  /* guard walls; the output shaft's hole through the output's (and idler d's) in layers,
   * as the bosses' walls (the shaft's axis is t . p = 0 along the wall) */
  if (PR) for (const gw of PR.guards) {
    if (gw.poly.length < 3) continue;
    if (!gw.hole) { grp.add(prismY(gw.poly, ...span(0, P.Yin), mat)); continue; }
    const t = [-gw.n[1], gw.n[0]];
    for (let j = 0; j < LAYERS; j++) {
      const y0 = gw.hole * j / LAYERS, y1 = gw.hole * (j + 1) / LAYERS, hw = Math.sqrt(Math.max(0, gw.hole * gw.hole - y0 * y0));
      for (const q of bandOut(gw.poly, t, -hw, hw)) grp.add(prismY(q, ...span(y0, y1), mat));
    }
    grp.add(prismY(gw.poly, ...span(gw.hole, P.Yin), mat));
  }
  for (const key of Object.keys(P.bosses)) {
    const B = P.bosses[key], F = root.gbox.bevelHousing.frameOf(B.u), sh = new THREE.Shape();
    const a0 = side > 0 ? 0 : Math.PI;
    sh.absarc(0, 0, B.rbo, a0, a0 + Math.PI, false); sh.absarc(0, 0, B.bore, a0 + Math.PI, a0, true);
    const g = new THREE.ExtrudeGeometry(sh, {depth: B.sOut - B.sIn, bevelEnabled: false, curveSegments: 48});
    g.translate(0, 0, B.sIn); g.applyMatrix4(basisOf(F));
    grp.add(new THREE.Mesh(g, mat));
  }
  return grp;
}
/* the screws: head on the step at half their length above the split, tip as far below */
function screwMeshes(H, mat) {
  const sc = H.screws, grp = new THREE.Group();
  for (const c of sc.at) {
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(sc.s.d / 2, sc.s.d / 2, sc.length, 16), mat);
    shank.position.set(c[0], 0, c[1]);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(sc.s.dk / 2, sc.s.dk / 2, sc.s.k, 24), mat);
    head.position.set(c[0], sc.half + sc.s.k / 2, c[1]);
    grp.add(shank, head);
  }
  return grp;
}
const api = {toothLoop, rayRadius, gearRings, tube, gearMesh, basisOf, shaftMesh, prismY, bandOut, housingHalf, screwMeshes, LAYERS, HOLE_LAYERS};
root.gbox = root.gbox || {};
root.gbox.bevelSolids = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
