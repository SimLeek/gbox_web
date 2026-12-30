/* Joint only: the oval joint's parts as mesh solids (lib/kernel.js, manifold-3d), from what
 * joint_calc.js design() returns. The page builds them in CAD (joint_cad.js, the same parts
 * exact, with STEP); this build stays for the tests, which check clearances with it, and as
 * the reference the CAD parts are checked against (perf/cad_check.js). Each part is built
 * from primitives joined and cut (CSG):
 *   head:   the oval tube with its half-ellipsoid dome (one profile turned round z, then
 *           squeezed in y to the oval), less the tube's bore above the dome (none when the
 *           wall fills it) and the anchors' holes cut into its side;
 *   socket: the same oval tube up to the rim, less the socket's hollow (the running
 *           ellipsoid grown by the gap), the bore under its floor (sized to bend) and the
 *           ties' anchor holes cut into its side;
 * No tabs: every screw and tie-in point is cut into a part's side.
 *   cap:    (with a cap) the shell between the socket's hollow and the running surface,
 *           up to the rim.
 *   sleeve: (with a sleeve) the elastomer band over the joint at rest, as joint_calc.js
 *           sleeveMesh gives it, less a clear hole for each clamp screw.
 * Curves are flats within lib/facets.js's FACET_TOL of the true surface. Outer surfaces
 * have their corners on the true surface (flats a hair inside); hollows and holes are grown
 * so their flats lie on or outside it (corners at r / cos(pi / n), or the semi-axes grown
 * by FACET_TOL), so nothing is ever undersize.
 * No DOM. */
"use strict";
(function (root) {
const FA = typeof module !== "undefined" ? require("../lib/facets.js") : root.gbox.facets;
const KN = typeof module !== "undefined" ? require("../lib/kernel.js") : root.gbox.kernel;
const JC = typeof module !== "undefined" ? require("./joint_calc.js") : root.gbox.joint;
const DEG = 180 / Math.PI;
/* points and vectors for manifold's binding, which takes them as arrays it tests with
 * instanceof Array: built with the page's own Array (Array.of), so code run in another
 * realm (the node tests' vm) passes them too */
const V = (...n) => Array.of(...n);

function build(w, S) {
  const {Manifold, CrossSection} = w, sc = KN.scope(), k = sc.keep, g = S.geo, tol = FA.FACET_TOL;
  const halfProfile = (A, C) => Math.max(6, Math.ceil(FA.facetsFor(Math.max(A, C)) / 2));
  /* an ellipsoid, semi-axes A (x), B (y), C (z), centre z = zc */
  const ellipsoid = (A, B, C, zc) => {
    const n = halfProfile(A, C), prof = [];
    for (let i = 0; i <= n; i++) { const t = Math.PI * i / n; prof.push(V(A * Math.sin(t), zc - C * Math.cos(t))); }
    return k(k(Manifold.revolve(k(new CrossSection([prof])), FA.facetsFor(A))).scale(V(1, B / A, 1)));
  };
  /* an oval prism from z0 to z1; hole: corners grown so its flats sit on the oval */
  const ovalPrism = (A, B, z0, z1, hole) => {
    const n = FA.facetsFor(Math.max(A, B)), f = hole ? 1 / Math.cos(Math.PI / n) : 1;
    const cs = k(k(CrossSection.circle(1, n)).scale(V(A * f, B * f)));
    return k(k(Manifold.extrude(cs, z1 - z0)).translate(V(0, 0, z0)));
  };
  /* the tube's radius in the x profile (the end and the tube share their oval's shape, so one
   * profile revolved and squeezed by b / a makes both) */
  const taX = g.ta !== undefined ? g.ta : g.a, tapered = g.bevelW > 0;
  /* the bevel's points (radius, along the limb) from the end to the tube, as the calc has them */
  const bevelAt = (z0, dir) => (g.bevel || []).map(([r, w]) => V(r, z0 + dir * w));
  const pushNew = (prof, q) => { const l = prof[prof.length - 1]; if (!l || Math.abs(l[0] - q[0]) > 1e-9 || Math.abs(l[1] - q[1]) > 1e-9) prof.push(q); };
  const revolveProfile = prof => k(k(Manifold.revolve(k(new CrossSection([prof])), FA.facetsFor(Math.max(g.a, taX)))).scale(V(1, g.b / g.a, 1)));
  /* the head's outer: a quarter ellipse up from the tip, the end's side past its anchors, a
   * taper to the tube, then the tube to zTop */
  const domedTube = () => {
    const n = Math.max(3, Math.ceil(halfProfile(g.a, g.c) / 2)), prof = [V(0, 0)];
    for (let i = 1; i <= n; i++) { const t = Math.PI / 2 * i / n; prof.push(V(g.a * Math.sin(t), g.c - g.c * Math.cos(t))); }
    if (tapered) { pushNew(prof, V(g.a, g.zEndTop)); for (const q of bevelAt(g.zEndTop, 1)) pushNew(prof, q); }
    pushNew(prof, V(taX, g.zTop)); prof.push(V(0, g.zTop));
    return revolveProfile(prof);
  };
  /* a round hole of diameter d along z, u (outward from the axis) or v (across), in the
   * frame turned to the anchor's angle, as the calc gives it; corners at r / cos(pi / n) so
   * it is never undersize */
  const hole = (e, h) => {
    const r = h.d / 2, n = FA.facetsFor(r), R = FA.holeRadius(r);
    let m;
    /* a half-circle tunnel of radius h.R in the u-z plane, from the face at u in and back:
     * a half ring turned into place (x -> along the limb, y -> inward), with a straight
     * stub out past the side at each end (longer where a bevel widens it) so the openings cut clean */
    if (h.axis === "arc") {
      /* (wide: a flat slot, h.d thick and h.wide across, for a sleeve's strap) */
      const section = h.wide > 0 ? k(k(CrossSection.square(V(h.d, h.wide), true)).translate(V(h.R, 0))) : k(k(CrossSection.circle(R, n)).translate(V(h.R, 0)));
      const ring = k(Manifold.revolve(section, FA.facetsFor(h.R + (h.wide > 0 ? h.d / 2 : R)), 180));
      /* (tilted: built about the side's point, pivot along u, then turned square to the side) */
      const u0 = h.tilt ? h.u - h.pivot : h.u;
      const place = V(0, 0, 1, 0, -1, 0, 0, 0, 0, -1, 0, 0, u0, h.v, h.z, 1);
      m = k(ring.transform(place));
      [-h.R, h.R].forEach((dz, i) => {
        const L = h.stubs ? h.stubs[i] : 1.5;
        let leg;
        /* (a sleeve strap's leg: its end follows the sleeve's wall across it, joint_calc.js strapEnds) */
        if (h.ends) {
          const prof = [V(0, -h.wide / 2)].concat(h.ends[i].map(([v, l]) => V(l, v)), [V(0, h.wide / 2)]);
          leg = k(k(Manifold.extrude(k(new CrossSection([prof])), h.d)).translate(V(u0 - 0.5, h.v, h.z + dz - h.d / 2)));
        } else if (h.wide > 0) leg = k(k(Manifold.cube(V(L, h.wide, h.d), true)).translate(V(u0 - 0.5 + L / 2, h.v, h.z + dz)));
        else leg = k(k(k(Manifold.cylinder(L, R, R, n)).rotate(V(0, 90, 0))).translate(V(u0 - 0.5, h.v, h.z + dz)));
        m = k(Manifold.union([m, leg]));
      });
      if (h.tilt) m = k(k(m.rotate(V(0, 0, h.tilt * DEG))).translate(V(h.pivot, 0, 0)));
      return k(m.rotate(V(0, 0, e.th * DEG)));
    }
    if (h.axis === "z") { const z0 = Math.min(h.z0, h.z1), z1 = Math.max(h.z0, h.z1); m = k(k(Manifold.cylinder(z1 - z0, R, R, n)).translate(V(h.u, h.v, z0))); }
    else if (h.axis === "u") m = k(k(k(Manifold.cylinder(h.u1 - h.u0, R, R, n)).rotate(V(0, 90, 0))).translate(V(h.u0, h.v, h.z)));
    else m = k(k(k(Manifold.cylinder(h.v1 - h.v0, R, R, n)).rotate(V(-90, 0, 0))).translate(V(h.u, h.v0, h.z)));
    if (h.round) {
      const ends = h.axis === "u" ? [V(h.u0, h.v, h.z), V(h.u1, h.v, h.z)] : h.axis === "z" ? [V(h.u, h.v, h.z0), V(h.u, h.v, h.z1)] : [V(h.u, h.v0, h.z), V(h.u, h.v1, h.z)];
      for (const p of ends) m = k(Manifold.union([m, k(k(Manifold.sphere(R, n)).translate(p))]));
    }
    return k(m.rotate(V(0, 0, e.th * DEG)));
  };
  const holesOf = ears => ears.flatMap(e => e.holes.map(h => hole(e, h)));
  const headAnchors = S.lines.map(l => l.ear).concat(S.ties.map(t => t.head));
  const socketAnchors = S.ties.map(t => t.base);

  /* a line's notch where it crosses an edge (the head's, at the dome's base; the rim's outer
   * edge): a round slot in the plane of the line, as wide as its hole and half as deep, so
   * the line can't slide round the edge. Not with a sleeve: the lines ride over it */
  const notches = z => (S.sleeve ? [] : S.lines.map(l => {
    const d = S.holes.line, R = d / 2, n = FA.facetsFor(R), r = JC.ovalRadius(g.a, g.b, l.th);
    const dth = 1e-4, r1 = JC.ovalRadius(g.a, g.b, l.th + dth);
    const tangent = Math.atan2(r1 * Math.sin(l.th + dth) - r * Math.sin(l.th), r1 * Math.cos(l.th + dth) - r * Math.cos(l.th));
    return k(k(k(k(Manifold.cylinder(d, R, R, n, true)).rotate(V(0, 90, 0))).rotate(V(0, 0, tangent * DEG))).translate(V(r * Math.cos(l.th), r * Math.sin(l.th), z)));
  }));
  const bore = g.headSolid ? [] : [ovalPrism(g.boreA, g.boreB, g.c, g.zTop + 1, true)];
  const head = k(Manifold.difference([domedTube()].concat(bore, holesOf(headAnchors), notches(g.c))));

  /* with a sleeve, the rim's outer edge is rounded (joint_calc.js rimRound): the sleeve wraps it */
  /* the socket's outer: the tube from zBot, a taper to the end below its anchors, the end's
   * side up to the rim, its outer edge square or rounded */
  const socketOuter = rr => {
    const prof = [V(0, g.zBot), V(taX, g.zBot)];
    if (tapered) { for (const q of bevelAt(g.zEndBot, -1).reverse()) pushNew(prof, q); }
    if (rr > 0) {
      const n = Math.max(4, Math.ceil(FA.facetsFor(rr) / 4));
      for (let i = 0; i <= n; i++) { const t = Math.PI / 2 * i / n; pushNew(prof, V(g.a - rr + rr * Math.cos(t), g.hs - rr + rr * Math.sin(t))); }
    } else pushNew(prof, V(g.a, g.hs));
    prof.push(V(0, g.hs));
    return revolveProfile(prof);
  };
  let socket = S.sleeve ? socketOuter(JC.rimRound(S.sleeve)) : tapered ? socketOuter(0) : ovalPrism(g.Ao, g.Bo, g.zBot, g.hs);
  const hollow = ellipsoid(g.a + g.gap + tol, g.b + g.gap + tol, g.c + g.gap + tol, g.c);
  socket = k(Manifold.difference([socket, hollow].concat(g.headSolid || !(g.boreA > 0) ? [] : [ovalPrism(g.boreA, g.boreB, g.zBot - 1, -g.gap - g.floor, true)], holesOf(socketAnchors), notches(g.hs))));

  let cap = null;
  if (S.cap && g.tc > 0) {
    const shell = ellipsoid(g.a + g.gap, g.b + g.gap, g.c + g.gap, g.c), run = ellipsoid(g.a + g.gc + tol, g.b + g.gc + tol, g.c + g.gc + tol, g.c);
    const below = k(k(Manifold.cube(V(4 * g.Ao, 4 * g.Bo, g.hs + g.gap + 1))).translate(V(-2 * g.Ao, -2 * g.Bo, -g.gap - 1)));
    cap = k(Manifold.difference([k(Manifold.intersection([shell, below])), run]));
  }
  let sleeve = null;
  if (S.sleeve) {
    const sm = JC.sleeveMesh(S, {R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0]});
    sleeve = k(new Manifold(new w.Mesh({numProp: 3, vertProperties: Float32Array.from(sm.positions), triVerts: Uint32Array.from(sm.triangles)})));
    /* a strap clamp: the sleeve's own strap through the U, printed in place with it */
    const straps = S.ties.flatMap(cl => [cl.head, cl.base]).filter(an => an.strap).map(an => hole(an, an.strap));
    /* (its legs end inside the sleeve's wall, joint_calc.js toWall: joined as they are) */
    if (straps.length) sleeve = k(Manifold.union([sleeve].concat(straps)));
    /* a screw's clear hole through the sleeve at each screw clamp, square to the side */
    const holes = [];
    for (const cl of S.ties) for (const an of [cl.head, cl.base]) {
      if (!an.screw) continue;
      const clear = an.screw.d + 0.3, rr = FA.holeRadius(clear / 2), n = FA.facetsFor(clear / 2);
      holes.push(k(k(k(k(Manifold.cylinder(S.sleeve.t + 3 + Math.max(0, (an.rTop || an.r) - an.r), rr, rr, n)).rotate(V(0, 90, 0))).translate(V(an.r - 1, 0, an.zScrew))).rotate(V(0, 0, an.th * DEG))));
    }
    sleeve = k(Manifold.difference([sleeve].concat(holes)));
  }
  const out = {head: KN.meshOf(head), socket: KN.meshOf(socket), cap: cap ? KN.meshOf(cap) : null, sleeve: sleeve ? KN.meshOf(sleeve) : null,
               volumes: {head: head.volume(), socket: socket.volume(), cap: cap ? cap.volume() : 0, sleeve: sleeve ? sleeve.volume() : 0},
               genus: {head: head.genus(), socket: socket.genus(), sleeve: sleeve ? sleeve.genus() : 0}};
  sc.free();
  return out;
}
/* the same with the kernel loaded first: what a worker of lib/jobs.js runs (it loads its own) */
const buildLoaded = S => KN.load().then(w => build(w, S));
const api = {build, buildLoaded};
root.gbox = root.gbox || {};
root.gbox.jointSolids = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
