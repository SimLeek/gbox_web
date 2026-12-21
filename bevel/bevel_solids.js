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
  const grownOut = ring(q => q.r, q => q.h), grownIn = ring(q => g.k * q.r, q => g.k * q.h), coreOut = coreRing(k1), coreIn = coreRing(g.k);
  const hub = [ring(() => rh, () => g.hPlane), ring(() => rh, () => hEnd), ring(boreR, () => hEnd), ring(boreR, () => g.hFront), ring(() => g.k * g.rc, () => g.hFront)];
  if (!lip) return {core: [coreOut, ring(() => g.rc, () => g.hPlane)].concat(hub, [coreIn]), shell: [grownOut, grownIn, coreIn, coreOut]};
  const rLip = Math.max(g.rc - lip, rh + 0.1);
  const back = [ring(() => g.rc - t, () => g.hPlane - t), ring(() => rLip, () => g.hPlane - t), ring(() => rLip, () => g.hPlane)];
  return {core: [coreOut].concat(back, hub, [coreIn]), shell: [grownOut, grownIn, coreIn, coreOut].concat(back, [ring(() => g.rc, () => g.hPlane)])};
}
function ringsMesh(rings, mat) {
  const T = tube(rings), geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(T.pos, 3)); geo.setIndex(T.idx); geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}
function gearMesh(g, make, bl, bore, rh, hEnd, mat) {
  const T = tube(gearRings(g, make, bl, bore, rh, hEnd)), geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(T.pos, 3)); geo.setIndex(T.idx); geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}
/* a gear's frame as a three.js basis: (e1, y, u) */
function basisOf(F) { return new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.e1), new THREE.Vector3(...F.e2), new THREE.Vector3(...F.u)); }
/* the shaft: its outline [[x, y]] from height h0 to h1 along the gear's axis, gear frame.
 * hole {at (height), d (mm)}: a round hole across it along y, centred on the axis. Below
 * and above the hole, and either side of a band |x| <= W round it, plain prisms. In the
 * band, the band less the hole (corners on its circle, holeArc), across y from the
 * shaft's surface to its surface at each corner's x: a round hole, closed pieces.
 * The cut shaft is several closed shells that touch face to face (below, above, either
 * side, the band's two halves), not one merged solid: a slicer prints them as one, but
 * the view can show a seam where they meet (each piece shades on its own), and the band's
 * top and bottom cut straight between corners, up to about 0.004 mm under the shaft's
 * curve (0.002 mm^3 on a 1.4 mm hole). The housing halves are built the same way.
 * TODO (STEP export, docs/README.md): replace this three.js geometry building with
 * OpenCascade in the browser, a CAD kernel with true cylinders and booleans, so each part
 * is one solid. That fixes the holes' look and makes STEP export simple; STEP export
 * waits on it. */
function shaftMesh(outline, h0, h1, mat, hole) {
  const piece = (pts, a, b) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), {depth: b - a, bevelEnabled: false, curveSegments: 24});
    g.translate(0, 0, a); return new THREE.Mesh(g, mat);
  };
  /* W: the band's half width, the hole's corner radius; H: its half height, a little more */
  const r = hole && hole.d > 0 ? hole.d / 2 : 0, W = r ? r / Math.cos(Math.PI / facetsFor(r)) : 0, H = W + Math.max(0.2, 0.25 * r);
  if (!r || hole.at - H <= h0 || hole.at + H >= h1) return piece(outline, h0, h1);
  const grp = new THREE.Group(), clip = root.gbox.bevelHousing.clip, z0 = hole.at - H, z1 = hole.at + H;
  grp.add(piece(outline, h0, z0), piece(outline, z1, h1));
  for (const q of [clip(outline, [1, 0], -W), clip(outline, [-1, 0], -W)]) if (q.length > 2) grp.add(piece(q, z0, z1));
  /* the outline's span in y at x (its lowest and highest crossing) */
  const spanAt = x => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < outline.length; i++) {
      const p = outline[i], q = outline[(i + 1) % outline.length];
      if ((p[0] - x) * (q[0] - x) > 0 || p[0] === q[0]) continue;
      const y = p[1] + (x - p[0]) / (q[0] - p[0]) * (q[1] - p[1]);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return hi > lo ? [lo, hi] : [0, 0];
  };
  /* each half (above and below the hole's middle) built strip by strip at the hole's
   * corners' x, so its top and bottom follow the shaft's surface closely */
  const arc = holeArc(0, 0, r, Math.PI, 0);
  arc[0] = [-W, 0]; arc[arc.length - 1] = [W, 0];
  for (const sgn of [1, -1]) {
    const pos = [], P = (x, y, z) => [x, y, hole.at + z], quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    const col = arc.map(([x, z]) => { const [lo, hi] = spanAt(x); return {x, z: sgn * Math.abs(z), lo, hi}; });
    for (let i = 0; i + 1 < col.length; i++) {
      const a = col[i], b = col[i + 1];
      quad(P(a.x, a.hi, a.z), P(b.x, b.hi, b.z), P(b.x, b.hi, sgn * H), P(a.x, a.hi, sgn * H));   /* top of the shaft */
      quad(P(a.x, a.lo, sgn * H), P(b.x, b.lo, sgn * H), P(b.x, b.lo, b.z), P(a.x, a.lo, a.z));   /* bottom */
      quad(P(a.x, a.lo, a.z), P(b.x, b.lo, b.z), P(b.x, b.hi, b.z), P(a.x, a.hi, a.z));           /* the hole's wall */
      quad(P(a.x, a.hi, sgn * H), P(b.x, b.hi, sgn * H), P(b.x, b.lo, sgn * H), P(a.x, a.lo, sgn * H));   /* the band's end */
    }
    const c0 = col[0], c1 = col[col.length - 1];   /* the band's sides, x = -W and W */
    quad(P(c0.x, c0.lo, 0), P(c0.x, c0.hi, 0), P(c0.x, c0.hi, sgn * H), P(c0.x, c0.lo, sgn * H));
    quad(P(c1.x, c1.lo, sgn * H), P(c1.x, c1.hi, sgn * H), P(c1.x, c1.hi, 0), P(c1.x, c1.lo, 0));
    /* wind every face outward: flip all if the volume comes out negative */
    let vol = 0;
    for (let k = 0; k < pos.length; k += 9) vol += pos[k] * (pos[k + 4] * pos[k + 8] - pos[k + 5] * pos[k + 7]) - pos[k + 1] * (pos[k + 3] * pos[k + 8] - pos[k + 5] * pos[k + 6]) + pos[k + 2] * (pos[k + 3] * pos[k + 7] - pos[k + 4] * pos[k + 6]);
    if (vol < 0) for (let k = 0; k < pos.length; k += 9) for (let m = 0; m < 3; m++) { const t = pos[k + 3 + m]; pos[k + 3 + m] = pos[k + 6 + m]; pos[k + 6 + m] = t; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    grp.add(new THREE.Mesh(g, mat));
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
/* Round holes as flat facets: as many round a full circle as keep each flat within
 * FACET_TOL mm of the true circle (sagitta r (1 - cos(pi / n))), n = pi / acos(1 - tol / r),
 * even, 12 at least; a hole's corners sit at r / cos(pi / n), so its flats touch the true
 * radius and it is never undersize. A fixed tolerance, not the tool's width: printers and
 * mills place a point far finer than their nozzle or bit is wide. */
const FACET_TOL = 0.01, FACETS_MIN = 12, FACETS_MAX = 2000;
function facetsFor(r) {
  if (!(r > FACET_TOL)) return FACETS_MIN;
  const n = Math.ceil(Math.PI / Math.acos(1 - FACET_TOL / r));
  return Math.min(FACETS_MAX, Math.max(FACETS_MIN, n + (n % 2)));
}
/* corner points of a hole's arc, centre (cx, cy), radius r, from angle a0 to a1 (the
 * facets of the full circle that span it; corners at r / cos(pi / n)) */
function holeArc(cx, cy, r, a0, a1) {
  const n = facetsFor(r), R = r / Math.cos(Math.PI / n), k = Math.max(1, Math.round(Math.abs(a1 - a0) / (2 * Math.PI / n)));
  return Array.from({length: k + 1}, (_, i) => { const a = a0 + (a1 - a0) * i / k; return [cx + R * Math.cos(a), cy + R * Math.sin(a)]; });
}
/* a wall's middle round its shaft's half hole: in the wall's own plane (u along the wall,
 * v up from the split), the rectangle |u| <= w, 0 <= side v <= Yin less the half hole of
 * radius r, extruded through the wall along n from the inner face at A. The hole's corners
 * lie on its circle (holeArc), so the bore is round, not stepped. */
function wallHole(A, t, n, r, w, Yin, side, tw, mat) {
  const s = new THREE.Shape(), y = side * Yin, arc = holeArc(0, 0, r, Math.PI, 0).map(([u, v]) => [u, side * Math.abs(v)]);
  s.moveTo(w, 0); s.lineTo(w, y); s.lineTo(-w, y); s.lineTo(-w, 0);
  for (const [u, v] of arc) s.lineTo(u, v);
  s.lineTo(w, 0);
  const g = new THREE.ExtrudeGeometry(s, {depth: tw, bevelEnabled: false});
  /* u, v, depth -> t, y, n; a left-handed frame mirrors the faces, so turn u round */
  const flip = t[0] * n[1] - t[1] * n[0] > 0 ? 1 : -1;
  g.applyMatrix4(new THREE.Matrix4().set(flip * t[0], 0, n[0], A[0], 0, 1, 0, 0, flip * t[1], 0, n[1], A[1], 0, 0, 0, 1));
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
      /* the ends as plain prisms; the middle, round the bore, as wallHole */
      const tl = Math.hypot(Cn[0] - Cp[0], Cn[1] - Cp[1]), t = [(Cn[0] - Cp[0]) / tl, (Cn[1] - Cp[1]) / tl];
      const Ain = scale(w.n, w.dIn), Aout = scale(w.n, w.dIn + P.tw);
      const room = Math.min(...[Cp, Cn].map(c => Math.abs((c[0] - Ain[0]) * t[0] + (c[1] - Ain[1]) * t[1])));
      const hw = Math.min(room - 0.01, B.bore + Math.max(0.5, 0.25 * B.bore));
      grp.add(prismY([Cp, add2(Ain, scale(t, -hw)), add2(Aout, scale(t, -hw)), Ao], ...span(0, P.Yin), mat));
      grp.add(prismY([add2(Ain, scale(t, hw)), Cn, Bo, add2(Aout, scale(t, hw))], ...span(0, P.Yin), mat));
      grp.add(wallHole(Ain, t, w.n, B.bore, hw, P.Yin, side, P.tw, mat));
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
  /* guard walls; the output shaft's hole through the output's (and idler d's), round as
   * the walls' (the shaft's axis is t . p = 0, across the guard along n): the ends either
   * side of a band round the axis as plain prisms, the band as wallHole */
  if (PR) for (const gw of PR.guards) {
    if (gw.poly.length < 3) continue;
    if (!gw.hole) { grp.add(prismY(gw.poly, ...span(0, P.Yin), mat)); continue; }
    const t = [-gw.n[1], gw.n[0]], along = p => p[0] * gw.n[0] + p[1] * gw.n[1], across = p => p[0] * t[0] + p[1] * t[1];
    const reach = Math.min(...gw.poly.map(across).map(Math.abs).filter(x => x > 1e-9).concat([Infinity]));
    const hw = Math.min(gw.hole / Math.cos(Math.PI / facetsFor(gw.hole)) + Math.max(0.5, 0.25 * gw.hole), 0.98 * reach);
    const band = root.gbox.bevelHousing.clip(root.gbox.bevelHousing.clip(gw.poly, t, hw), [-t[0], -t[1]], hw);
    const d0 = Math.min(...band.map(along)), d1 = Math.max(...band.map(along));
    for (const q of bandOut(gw.poly, t, -hw, hw)) grp.add(prismY(q, ...span(0, P.Yin), mat));
    grp.add(wallHole([gw.n[0] * d0, gw.n[1] * d0], t, gw.n, gw.hole, hw, P.Yin, side, d1 - d0, mat));
  }
  for (const key of Object.keys(P.bosses)) {
    const B = P.bosses[key], F = root.gbox.bevelHousing.frameOf(B.u), sh = new THREE.Shape();
    const a0 = side > 0 ? 0 : Math.PI;
    /* outside: corners on rbo; the bore: a hole's corners (holeArc) */
    const no = facetsFor(B.rbo), ko = no / 2, inner = holeArc(0, 0, B.bore, a0 + Math.PI, a0);
    sh.moveTo(B.rbo * Math.cos(a0), B.rbo * Math.sin(a0));
    for (let i = 1; i <= ko; i++) sh.lineTo(B.rbo * Math.cos(a0 + Math.PI * i / ko), B.rbo * Math.sin(a0 + Math.PI * i / ko));
    for (const [x, y] of inner) sh.lineTo(x, y);
    const g = new THREE.ExtrudeGeometry(sh, {depth: B.sOut - B.sIn, bevelEnabled: false});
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
const api = {virtualPitch, toothLoop, rayRadius, gearRings, sleevedRings, ringsMesh, tube, gearMesh, basisOf, shaftMesh, prismY, bandOut, housingHalf, screwMeshes, facetsFor, holeArc, wallHole, FACET_TOL, FACETS_MIN};
root.gbox = root.gbox || {};
root.gbox.bevelSolids = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
