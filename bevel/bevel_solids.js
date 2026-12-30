/* Bevel only: the bevel page's solids, each a CAD piece (lib/cad.js) drawn in a three.js
 * mesh (lib/solids.js piece, lib/cad_view.js), so each part exports as one STEP solid. Needs
 * three.js loaded first (THREE); the gear's tooth loop (toothLoop) and rings need no
 * three.js, so node tests can check them.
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
 * flat sided faces between matching points (lib/cad.js ringsTube). Housing halves: prisms
 * along y (the split plane's normal) and boss half tubes; walls and corner cells, each
 * corner with its screw's holes; round holes are true circles, cut out in CAD. */
"use strict";
(function (root) {
const TAU = Math.PI * 2;
const MS = () => (typeof module !== "undefined" ? require("../lib/made_shape.js") : root.gbox.madeShape);

/* the outer end's tooth ring of a gear body (bevel_calc.js body): [{phi, r, h}] with phi
 * rising, one turn, starting half a pitch before tooth 0 (centred on phi = 0) */
/* one pitch of the virtual gear's outline, [[x, y]], centred on the tooth at angle 0 */
function virtualPitch(g, make, bl) {
  const M = MS(), G = M.gear(g.zv, g.m, false, g.x, 1, make && make.method, make && make.tool > 0 ? make.tool : 0, bl || 0);
  const hp = M.halfPitch(G, G.trim ? 12 : 7);
  return hp.slice().reverse().map(([x, y]) => [x, -y]).concat(hp.slice(1));
}
function toothLoop(g, make, bl) {
  const pitch = virtualPitch(g, make, bl);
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
/* Sleeved gear (bevel_calc.js sleeveOf): the shell's outer face is the tooth grown by
 * the preload squeeze on each flank (backlash less 2 d0 / cos 20 deg on the pitch
 * circle), and the core is that less t all round, in the virtual gear's plane (the back
 * cone laid flat): three pitches round the tooth, closed at the axis, eroded
 * (made_shape.js erode) and read along rays. A ring at scale s (s = 1 the outer end, k
 * the inner) is the outer one scaled by s, so its core is s x (the outline eroded by
 * t / s), laid back on the cone. With a lip the core's teeth end t short of the outer
 * end (scale (R - t) / R), and the shell wraps over that end and down the back face to
 * r_c - lip, in a recess t deep. Returns {core, shell} as ring lists for tube(). */
function sleevedRings(g, make, bl, sl, bore, rh, hEnd) {
  const T = toothLoop(g, make, bl), c = Math.cos(g.delta), tn = Math.tan(g.delta), pitch = virtualPitch(g, make, bl), p = TAU / g.zv;
  const rot = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  const wedge = [[0, 0]].concat(rot(pitch, -p), pitch, rot(pitch, p));
  const insetAt = d => { const er = MS().erode(wedge, d); return phiV => rayRadius(er, phiV); };
  const local = phi => (phi - TAU * Math.round(phi * g.z / TAU) / g.z) * c;
  const t = sl.t, lip = sl.lip > 0 ? sl.lip : 0, k1 = lip ? (g.R - t) / g.R : 1;
  const coreRing = sc => { const f = insetAt(t / sc); return T.map(q => { const r = sc * f(local(q.phi)) * c, h = sc * (g.R * c + g.rp * tn) - r * tn; return [r * Math.cos(q.phi), r * Math.sin(q.phi), h]; }); };
  const ring = (rOf, hOf) => T.map(q => { const r = rOf(q), h = hOf(q); return [r * Math.cos(q.phi), r * Math.sin(q.phi), h]; });
  const boreR = Array.isArray(bore) ? q => rayRadius(bore, q.phi) : () => bore;
  /* The core's roots, eroded deeper than the back face's edge, sit past the back face on
   * the back cone (and past the front face at the inner end): each such point slides
   * along its tooth line toward the apex onto the face, and the face's edge ring there
   * steps in between it and the next ring in, so the section never folds back on itself
   * (a fold made a self crossing solid in CAD) */
  const cap = (pts, hMax) => pts.map(p => (p[2] > hMax ? p.map(v => v * hMax / p[2]) : p));
  const capped = (pts, h) => pts.map(p => Math.abs(p[2] - h) < 1e-9);
  const edgeRing = (pts, h, rEdge, rNext) => {
    const on = capped(pts, h);
    return T.map((q, i) => { const r0 = Math.hypot(pts[i][0], pts[i][1]), rn = rNext(q), r = on[i] && r0 < rEdge ? (r0 + rn) / 2 : rEdge; return [r * Math.cos(q.phi), r * Math.sin(q.phi), h]; });
  };
  const hBack = lip ? g.hPlane - t : g.hPlane, rLip = lip ? Math.max(g.rc - lip, rh + 0.1) : 0;
  const grownOut = ring(q => q.r, q => q.h), grownIn = ring(q => g.k * q.r, q => g.k * q.h), coreOut = cap(coreRing(k1), hBack), coreIn = cap(coreRing(g.k), g.hFront);
  const hub = [ring(() => rh, () => g.hPlane), ring(() => rh, () => hEnd), ring(boreR, () => hEnd), ring(boreR, () => g.hFront), edgeRing(coreIn, g.hFront, g.k * g.rc, boreR)];
  if (!lip) return {core: [coreOut, edgeRing(coreOut, g.hPlane, g.rc, () => rh)].concat(hub, [coreIn]), shell: [grownOut, grownIn, coreIn, coreOut]};
  const back = [edgeRing(coreOut, hBack, g.rc - t, () => rLip), ring(() => rLip, () => hBack), ring(() => rLip, () => g.hPlane)];
  return {core: [coreOut].concat(back, hub, [coreIn]), shell: [grownOut, grownIn, coreIn, coreOut].concat(back, [ring(() => g.rc, () => g.hPlane)])};
}
/* a CAD piece's mesh (lib/solids.js piece) */
const piece = (spec, mat) => root.gbox.solids.piece(spec, mat);
const circle = (r, x, y) => root.gbox.solids.circle(r, x, y);
/* a tube of rings as one piece (lib/cad.js ringsTube) */
function ringsMesh(rings, mat) { return piece({kind: "rings", rings}, mat); }
function gearMesh(g, make, bl, bore, rh, hEnd, mat) { return ringsMesh(gearRings(g, make, bl, bore, rh, hEnd), mat); }
/* a gear's frame as a three.js basis: (e1, y, u) */
function basisOf(F) { return new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.e1), new THREE.Vector3(...F.e2), new THREE.Vector3(...F.u)); }
/* a placement's 12 numbers (rows) with local z along u (bevel_housing.js frameOf: e1, y,
 * u), local x along e1; at the origin */
function frameRows(F) { return [F.e1[0], F.e2[0], F.u[0], 0, F.e1[1], F.e2[1], F.u[1], 0, F.e1[2], F.e2[2], F.u[2], 0]; }
/* a round rod of radius r along u ([x, z] in the split plane, through the origin), from
 * s0 to s1 along it: a hole's tool */
function rodAlong(u, r, s0, s1) {
  return {kind: "rod", r, z0: s0, z1: s1, place: frameRows(root.gbox.bevelHousing.frameOf([u[0], 0, u[1]]))};
}
/* the shaft: its outline [[x, y]] from height h0 to h1 along the gear's axis, gear frame.
 * hole {at (height), d (mm)}: a round hole across it along y, centred on the axis, cut
 * out in CAD */
function shaftMesh(outline, h0, h1, mat, hole) {
  const spec = {kind: "prism", outer: outline, holes: [], z0: h0, z1: h1};
  if (hole && hole.d > 0) {
    const reach = 1 + Math.max(...outline.map(([x, y]) => Math.hypot(x, y)));
    /* (a rod along z turned onto y: x, y, z to x, -z, y, then up to the hole) */
    spec.cut = [{kind: "rod", r: hole.d / 2, z0: -reach, z1: reach, place: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, hole.at]}];
  }
  return piece(spec, mat);
}
/* the placement of a prism along y: its outline's [x, z] in the split plane at local
 * [x, -z] (x, y, z to x, z, -y: a turn, not a mirror), pushed along local z = world y */
const ALONG_Y = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0];
/* a prism along y: outline in the split plane ([[x, z]]), y from y0 to y1, holes: round
 * [{x, z, r}] or outlines [{pts: [[x, z]]}]; cut: tools in the housing's frame */
function prismY(pts, y0, y1, mat, holes, cut) {
  const flat = q => q.map(([x, z]) => [x, -z]);
  return piece({kind: "prism", outer: flat(pts), holes: (holes || []).map(o => (o.pts ? flat(o.pts) : circle(o.r, o.x, -o.z))), z0: y0, z1: y1, place: ALONG_Y, cut}, mat);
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
function housingHalf(H, side, mat) {
  const P = H.layout, sc = H.screws, grp = new THREE.Group(), span = (a, b) => (side > 0 ? [a, b] : [-b, -a]);
  const at = c => ({x: c[0], z: c[1]}), driver = c => Object.assign({r: sc.driver / 2}, at(c));
  const PR = P.pulley && P.pulley.ok ? P.pulley : null, opens = PR ? PR.openings : [];
  const plateWindow = opens.find(o => o.side === (side > 0 ? "top" : "bottom")), front = opens.find(o => o.side === "front");
  /* the plate: driver holes through the top half's */
  grp.add(prismY(P.outer, ...span(P.Yin - 0.01, P.Ytop), mat, (side > 0 ? sc.at.map(driver) : []).concat(plateWindow ? [{pts: plateWindow.poly}] : [])));
  for (const w of P.walls) {
    const Cp = w.cornerPrev, Cn = w.cornerNext, Bo = w.stripNext, Ao = w.stripPrev;
    const B = w.boss ? P.bosses[w.boss] : null;
    if (!B && front && front.wall === w) for (const q of bandOut([Cp, Cn, Bo, Ao], front.t, front.t0, front.t1)) grp.add(prismY(q, ...span(0, P.Yin), mat));
    /* a boss's wall: its bore cut through it, along the wall's normal (the boss's axis) */
    else grp.add(prismY([Cp, Cn, Bo, Ao], ...span(0, P.Yin), mat, [], B ? [rodAlong(w.n, B.bore, w.dIn - 1, w.dIn + P.tw + 1)] : null));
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
  /* guard walls; the output shaft's hole through the output's (and idler d's): the
   * shaft's axis is t . p = 0, across the guard along n */
  if (PR) for (const gw of PR.guards) {
    if (gw.poly.length < 3) continue;
    const reach = 1 + Math.max(...gw.poly.map(([x, z]) => Math.hypot(x, z)));
    grp.add(prismY(gw.poly, ...span(0, P.Yin), mat, [], gw.hole ? [rodAlong(gw.n, gw.hole, -reach, reach)] : null));
  }
  /* each boss: a tube round its axis, the other side of the split cut away */
  for (const key of Object.keys(P.bosses)) {
    const B = P.bosses[key], place = frameRows(root.gbox.bevelHousing.frameOf(B.u)), len = B.sOut - B.sIn;
    const away = {kind: "box", size: [2 * B.rbo + 2, B.rbo + 1, len + 2], at: [0, -side * (B.rbo + 1) / 2, (B.sIn + B.sOut) / 2], place};
    grp.add(piece({kind: "prism", outer: circle(B.rbo), holes: [circle(B.bore)], z0: B.sIn, z1: B.sOut, place, cut: [away]}, mat));
  }
  return grp;
}
/* the screws: head on the step at half their length above the split, tip as far below */
function screwMeshes(H, mat) {
  const sc = H.screws, grp = new THREE.Group();
  for (const c of sc.at) {
    /* (CAD pieces like the parts, so they show with them; bought, so never exported):
     * rods along z turned onto y */
    const rod = (r, y0, y1) => piece({kind: "rod", r, z0: y0, z1: y1, place: ALONG_Y}, mat);
    const shank = rod(sc.s.d / 2, -sc.length / 2, sc.length / 2), head = rod(sc.s.dk / 2, sc.half, sc.half + sc.s.k);
    shank.position.set(c[0], 0, c[1]); head.position.set(c[0], 0, c[1]);
    grp.add(shank, head);
  }
  return grp;
}
const api = {virtualPitch, toothLoop, rayRadius, gearRings, sleevedRings, ringsMesh, tube, gearMesh, basisOf, frameRows, shaftMesh, prismY, bandOut, housingHalf, screwMeshes};
root.gbox = root.gbox || {};
root.gbox.bevelSolids = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
