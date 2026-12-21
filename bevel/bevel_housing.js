/* Bevel only: the housing, a literal box split in two halves on the plane that holds every
 * gear axis, so each shaft's bearing is a half bore in each half and the gears drop into
 * one half before the other closes over them. No DOM, so node tests can load it.
 *
 *   walls    one per gear axis direction, square to it (any shaft angle gives a
 *            parallelogram; 90 deg a rectangle). The pair has a boss on the input and
 *            output walls; the box (four gears) on all four.
 *   bosses   a tube through the wall round each gear's hub: its bore is the hub's plain
 *            bearing, its inner end the thrust face (bevel teeth push each gear away from
 *            the cone apex, so that end takes the thrust). Long enough for a bearing about
 *            as long as the hub is wide. Its wall carries the hub's load, not the box's:
 *            2 smallest walls, thicker where the hub's push would pull it apart.
 *   corners  where two walls meet, a screw down through the wall: from the top half's
 *            outer face a driver hole (wide enough for the head and the screwdriver) down
 *            to the screw's head, then the screw's own clearance hole to the split, and in
 *            the bottom half its tapped hole or heat-set insert. The screw is centred on
 *            the split: half its length in each half. The walls are as thick as the driver
 *            hole and the insert need, plus a screw edge each side.
 * Every size is in mm. The cone apex is the origin, the split plane is y = 0, and every
 * gear axis lies in it (x, z).
 *
 * The screws pull the halves together against what the hubs push across the split: the
 * tooth force along each gear's turning direction crosses y = 0, so it presses one hub
 * into one half's bore and pries the halves apart. Each screw takes an even share of the
 * largest such push, checked in tension (steel) and against its thread pulling out of the
 * plastic (bearing on the thread in the bottom half, as lib/screws.js does for shear
 * joints). */
"use strict";
(function (root) {
  const U = root.gbox || {};
  const SC = typeof module !== "undefined" ? require("../lib/screws.js") : U.screws;
  const {SCREWS, INSERTS, LENGTHS, autoScrew, chosenScrew, screwNamed, screwEdgeOf, PLASTIC_YIELD, STEEL_YIELD, holeOf} = SC;
  /* clearances, mm: gear to wall, hub in its bore (diameter), gear back face to the boss's
   * thrust end, and how far the hub stands out of its boss */
  const L = {clear: 1, hubClear: 0.4, play: 0.3, hubProud: 0.5, tipRoom: 0.5};
  const DEFAULTS = {smallestWall: 0.8, screwEdge: null};
  const HOLE_DEFAULTS = {insert: false, xy: 0, through: false, depth: null};
  const AUTO_MIN_D = 2;
  const TAU = 2 * Math.PI;

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /* a gear's frame: axis u (from the apex toward the gear), e1 = y x u, e2 = y; so
   * (e1, y, u) is right handed and a point at radius r, angle phi, height h along the
   * axis is h u + r (cos phi e1 + sin phi y) */
  function frameOf(u) { return {u, e1: [u[2], 0, -u[0]], e2: [0, 1, 0]}; }
  const at = (F, r, phi, h) => [0, 1, 2].map(i => h * F.u[i] + r * (Math.cos(phi) * F.e1[i] + Math.sin(phi) * F.e2[i]));
  /* sample points of a gear's body (tips at both ends, back and front faces): what the
   * walls and the other bosses must clear */
  function bodyPoints(g) {
    const F = frameOf(g.u), b = g.body, out = [];
    for (let i = 0; i < 72; i++) {
      const p = TAU * i / 72;
      for (const [r, h] of [[b.rTip, b.hTip], [b.rTipIn, b.hTipIn], [b.rc, b.hPlane], [b.k * b.rc, b.hFront]]) out.push(at(F, r, p, h));
    }
    return out;
  }
  /* 2D (x, z) line meet: n1 . p = d1, n2 . p = d2 */
  function meet(n1, d1, n2, d2) {
    const det = n1[0] * n2[1] - n1[1] * n2[0];
    return [(d1 * n2[1] - d2 * n1[1]) / det, (n1[0] * d2 - n2[0] * d1) / det];
  }

  /* g: {gears: [{key, u, body, rh, bossWall}], t (wall), limits}; body as bevel_calc.js
   * geometry gives it, rh the hub radius, bossWall the boss wall its load needs (mm).
   * Returns walls, corners, bosses, heights and problems. */
  function layout(g) {
    const lim = Object.assign({}, DEFAULTS, g.limits || {}), tw = g.t, problems = [];
    const pts = g.gears.map(bodyPoints), all = [].concat(...pts);
    const bosses = {};
    for (const gr of g.gears) {
      /* the boss wall: what it carries, not the box wall (that grows for the screws'
       * driver holes): 2 smallest walls, or gr.bossWall (mm, the hub load's need) */
      const b = gr.body, bore = gr.rh + L.hubClear / 2, rbo = bore + Math.max(2 * lim.smallestWall, gr.bossWall || 0);
      bosses[gr.key] = {key: gr.key, u: gr.u, rh: gr.rh, bore, rbo, sIn: b.hPlane + L.play, thrustRi: bore, thrustRo: Math.min(rbo, b.rc)};
    }
    /* one wall per axis direction; each gear's own direction carries its boss */
    const dirs = [];
    const addDir = (n, key) => { const f = dirs.find(d => Math.abs(d.n[0] - n[0]) < 1e-9 && Math.abs(d.n[1] - n[1]) < 1e-9); if (f) { if (key) f.boss = key; } else dirs.push({n, boss: key || null}); };
    for (const gr of g.gears) { addDir([gr.u[0], gr.u[2]], gr.key); addDir([-gr.u[0], -gr.u[2]], null); }
    for (const w of dirs) {
      const n3 = [w.n[0], 0, w.n[1]];
      w.dIn = Math.max(...all.map(p => dot(p, n3))) + L.clear;
      if (w.boss) w.dIn = Math.max(w.dIn, bosses[w.boss].sIn);
      w.angle = Math.atan2(w.n[1], w.n[0]);
    }
    dirs.sort((p, q) => p.angle - q.angle);
    const n = dirs.length;
    if (n < 3) throw new Error("bevel housing: needs three wall directions or more");
    /* each wall runs between its neighbours' inner faces; where two walls meet, a corner
     * cell (their strips' overlap) holds a screw at its centre */
    for (let i = 0; i < n; i++) {
      const w = dirs[i], v = dirs[(i + 1) % n];
      w.cornerNext = meet(w.n, w.dIn, v.n, v.dIn); w.outerNext = meet(w.n, w.dIn + tw, v.n, v.dIn + tw);
      v.cornerPrev = w.cornerNext; v.outerPrev = w.outerNext;
      w.stripNext = meet(w.n, w.dIn + tw, v.n, v.dIn); v.stripPrev = meet(v.n, v.dIn + tw, w.n, w.dIn);
      w.cell = [w.cornerNext, w.stripNext, w.outerNext, v.stripPrev];
      w.screwAt = [(w.cornerNext[0] + w.outerNext[0]) / 2, (w.cornerNext[1] + w.outerNext[1]) / 2];
    }
    /* bosses through their walls: at least as long as the hub is wide */
    for (const w of dirs) if (w.boss) {
      const B = bosses[w.boss], out = w.dIn + tw;
      B.sOut = Math.max(out, B.sIn + Math.max(2 * B.rh, 3));
      B.L = B.sOut - B.sIn; B.land = B.L / 2; B.s1 = B.sIn + B.L / 4; B.s2 = B.sOut - B.L / 4;
      B.hubEnd = B.sOut + L.hubProud; B.wall = w;
      if (B.thrustRo <= B.thrustRi + 0.2) problems.push("The " + w.boss + " gear's back face is too small to take its thrust on the boss: a bigger module or more teeth.");
    }
    /* height of each half: every gear and boss inside */
    const Yin = Math.max(Math.max(...all.map(p => Math.abs(p[1]))) + L.clear, ...Object.values(bosses).map(B => B.rbo));
    const Ytop = Yin + tw;
    /* each boss clears the other gears' bodies by L.clear / 2: room = the nearest one's
     * distance from the boss's axis over (boss radius + L.clear / 2), so under 1 they hit */
    g.gears.forEach((gr, i) => {
      const B = bosses[gr.key];
      B.room = Infinity; B.nearest = null;
      for (let j = 0; j < g.gears.length; j++) {
        if (j === i) continue;
        for (const p of pts[j]) {
          const s = dot(p, gr.u), r = Math.hypot(p[0] - s * gr.u[0], p[1] - s * gr.u[1], p[2] - s * gr.u[2]);
          if (s > B.sIn - L.clear / 2 && s < B.sOut && r / (B.rbo + L.clear / 2) < B.room) { B.room = r / (B.rbo + L.clear / 2); B.nearest = g.gears[j].key; }
        }
      }
      if (B.room < 1) problems.push("The " + gr.key + " gear's boss reaches the " + B.nearest + " gear: a bigger module, more teeth or a smaller shaft.");
    });
    const outer = dirs.map(w => w.outerNext), inner = dirs.map(w => w.cornerNext);
    const area = poly => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const perim = poly => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
    const xs = outer.map(p => p[0]), zs = outer.map(p => p[1]);
    return {lim, tw, walls: dirs, outer, inner, bosses, Yin, Ytop, problems,
            width: Math.max(...xs) - Math.min(...xs), depth: Math.max(...zs) - Math.min(...zs), height: 2 * Ytop,
            volume: area(outer) * 2 * Ytop, area: 2 * area(outer) + perim(outer) * 2 * Ytop};
  }

  /* one screw in tension: n screws share Fsep (N); the thread holds threadLength mm */
  function tension(s, n, Fsep, threadLength, plasticYield, bearD) {
    const F = Math.abs(Fsep) / n, sfSteel = F > 0 ? STEEL_YIELD * s.As * 1e-6 / F : Infinity;
    const bear = threadLength > 0 ? F / ((bearD || s.d) * threadLength * 1e-6) : Infinity;
    const sfPull = threadLength > 0 ? (bear > 0 ? plasticYield / bear : Infinity) : (F > 0 ? 0 : Infinity);
    return {F, sfSteel, sfPull, sf: Math.min(sfSteel, sfPull), threadLength};
  }
  /* one corner screw of size s: its hole in the bottom half (lib/screws.js: tap drill or
   * insert), its length (the shortest standard one with its lower half as long as the
   * thread it needs), the driver hole (auto: the head plus 1 mm) and the wall it needs */
  function screwFit(P, s, spec, driver) {
    const hole = holeOf(s, spec, P.lim, 1.5 * s.d, 0);
    if (!hole) return null;
    const length = LENGTHS.find(l => l / 2 >= hole.engage - 1e-9) || null, drv = driver > 0 ? driver : s.dk + 1;
    const edge = screwEdgeOf(s, P.lim), wall = Math.max(drv + 2 * edge, hole.d + 2 * hole.wall, s.clr + 2 * edge);
    return {hole, length, half: length ? length / 2 : Infinity, driver: drv, wall, thread: length ? Math.min(length / 2, hole.engage) : 0,
            headRoom: drv >= s.dk};
  }
  /* P: layout(); Fsep (N); target; plasticYield (Pa); choice: {screw (name or null),
   * insert, driver (mm, null = auto)} */
  function design(P, Fsep, target, plasticYield, choice) {
    plasticYield = plasticYield || PLASTIC_YIELD; target = target || 1.5; choice = choice || {};
    const spec = Object.assign({}, HOLE_DEFAULTS, {insert: !!choice.insert}), problems = P.problems.slice(), notes = [];
    const tapped = Object.assign({}, spec, {insert: false}), n = P.walls.length;
    /* auto stays at M2 and up: smaller screws strip printed parts and are hard to find */
    const judge = (s, isTapped) => {
      if (!choice.screw && s.d < AUTO_MIN_D) return null;
      const f = screwFit(P, s, isTapped ? tapped : spec, choice.driver);
      if (!f || !f.length) return null;
      return {fits: f.half + L.tipRoom <= P.Ytop + 1e-9, sf: tension(s, n, Fsep, f.thread, plasticYield, f.hole.bearD).sf};
    };
    const locked = choice.screw ? screwNamed(choice.screw) : null;
    const pk = locked ? chosenScrew(judge, target, locked, spec.insert) : autoScrew(judge, target, spec.insert);
    const used = pk.tapped ? tapped : spec, f = screwFit(P, pk.s, used, choice.driver) || screwFit(P, pk.s, tapped, choice.driver);
    if (pk.stepped) notes.push("Box screws: " + pk.stepped.name + " does not fit, so " + pk.s.name + (pk.tapped ? " in tapped holes." : "."));
    else if (pk.tapped && spec.insert) notes.push("Box screws: " + (!pk.locked || INSERTS[pk.s.name] ? "no heat-set insert fits" : "no " + pk.s.name + " heat-set insert listed") + ", so tapped " + pk.s.name + " holes.");
    const j = tension(pk.s, n, Fsep, f.thread, plasticYield, f.hole.bearD);
    const screws = Object.assign({n, s: pk.s, hole: f.hole, length: f.length, half: f.half, driver: f.driver, wallNeeded: f.wall, at: P.walls.map(w => w.screwAt), locked: !!pk.locked}, j);
    if (!f.headRoom) problems.push("Driver hole " + (+f.driver.toFixed(2)) + " mm is narrower than the " + pk.s.name + " head (" + pk.s.dk + " mm): widen it.");
    if (P.tw < f.wall - 1e-9) problems.push("Box wall " + (+P.tw.toFixed(2)) + " mm is thinner than the " + (+f.wall.toFixed(2)) + " mm the " + pk.s.name + " screw and its " + (+f.driver.toFixed(2)) + " mm driver hole need: unlock the wall, or a smaller screw or driver hole.");
    if (!pk.fits) problems.push("Box screws (" + pk.s.name + ", " + f.length + " mm) reach past each half (" + (+P.Ytop.toFixed(2)) + " mm): a smaller screw.");
    else if (!pk.found) problems.push("Box screws: no size from M" + AUTO_MIN_D + " to " + SCREWS[SCREWS.length - 1].name + " reaches SF " + target + ".");
    else if (pk.locked && j.sf < target * (1 - 1e-9)) problems.push("Box screws: " + pk.s.name + " holds SF " + (+j.sf.toFixed(2)) + ", under the target " + target + ": a bigger screw, or unlock it.");
    return {layout: P, screws, hole: used, problems, notes, Fsep};
  }

  const api = {L, DEFAULTS, HOLE_DEFAULTS, AUTO_MIN_D, frameOf, at, bodyPoints, layout, screwFit, tension, design, PLASTIC_YIELD};
  root.gbox = root.gbox || {};
  root.gbox.bevelHousing = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
