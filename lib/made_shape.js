/* The tooth shape a tool can actually make, for spur gears (20 deg involutes, profile
 * shifted). Shared by gearbox pages.
 *
 * A tool of radius r makes a morphological smoothing of the drawn shape A, with B a
 * disk of radius r:
 *   3D print (nozzle line width 2r): opening (A erode B) dilate B. Every outside corner
 *     of the material is rounded to radius r, and any part thinner than 2r is lost:
 *     tooth tips get shorter, inside corners (roots) stay sharp.
 *   CNC (end mill diameter 2r, axis along the gear axis): closing (A dilate B) erode B.
 *     Every inside corner keeps a fillet of at least radius r, and any gap narrower than
 *     2r stays filled: tooth roots rise, tips stay sharp.
 *   Print, then CNC the teeth: the drawn shape (finish cut with a small tool).
 *
 * A gear outline is a star: lobes between radii lo and hi, half width h(R) (angle) at
 * radius R. For an external gear a lobe is a tooth (material); for a ring the outline is
 * its hole, and a lobe is a tooth space. Opening the ring's material is closing its hole,
 * so each case is one of two operations on the star:
 *   "open":  round the lobe tips (disk inside the lobe)
 *   "close": fill the lobe bases (disk in the gap between lobes)
 * A disk of radius r rolls along the upper flank of the lobe centred on angle 0. Open:
 * centre C = P + r n (n into the lobe); the disk fits while |C| <= hi - r (inside the
 * tip circle) and angle(C) >= 0 (not past the lobe's centre line). Close: C = P - r n;
 * it fits while |C| >= lo + r and angle(C) <= pi / z (the gap's centre line). The flank
 * survives where the disk fits; the rest becomes arcs of the disk at the last fitting
 * place. The involute's own curvature radius sqrt(R^2 - rb^2) is under r only within
 * r^2 / (2 rb) of the base circle, which this leaves out.
 *
 * What the gear calculation needs from it (all mm):
 *   tip:  where the involute ends on the tip side (print shortens it)
 *   form: where the involute ends on the root side; a mating tip that reaches past it
 *         runs into the filled root (CNC). Infinity / base radius when nothing is filled. */
(function (root) {
  "use strict";
  const ALPHA = 20 * Math.PI / 180;
  const inv = a => Math.tan(a) - a;
  const METHODS = ["print", "cnc", "print+cnc"];

  /* a star lobe: pitch radius rp, base radius rb, arc width s at rp, radii lo..hi, z lobes */
  function lobe(rp, rb, s, lo, hi, z) {
    const half = R => { R = Math.max(R, rb); return Math.max(s / (2 * rp) + inv(ALPHA) - inv(Math.acos(Math.min(1, rb / R))), 0); };
    const halfSlope = R => (R > rb ? -Math.sqrt(R * R - rb * rb) / (R * rb) : 0);  /* dh/dR */
    return {rp, rb, s, lo, hi, z, half, halfSlope, gapAngle: Math.PI / z};
  }
  const flankPoint = (L, R) => { const h = L.half(R); return [R * Math.cos(h), R * Math.sin(h)]; };
  /* unit normal of the upper flank at R, into the lobe (toward angle 0) */
  function inward(L, R) {
    const h = L.half(R), dh = L.halfSlope(R);
    const tx = Math.cos(h) - R * Math.sin(h) * dh, ty = Math.sin(h) + R * Math.cos(h) * dh, n = Math.hypot(tx, ty);
    let nx = ty / n, ny = -tx / n;
    if (nx * -Math.sin(h) + ny * Math.cos(h) > 0) { nx = -nx; ny = -ny; }
    return [nx, ny];
  }
  function diskAt(L, R, r, op) {
    const P = flankPoint(L, R), n = inward(L, R), sg = op === "open" ? 1 : -1;
    return {P, C: [P[0] + sg * r * n[0], P[1] + sg * r * n[1]]};
  }
  function fits(L, R, r, op) {
    const {C} = diskAt(L, R, r, op), d = Math.hypot(C[0], C[1]), a = Math.atan2(C[1], C[0]), e = 1e-12 * L.hi;
    return op === "open" ? d <= L.hi - r + e && a >= -1e-12 : d >= L.lo + r - e && a <= L.gapAngle + 1e-12;
  }
  /* where the flank ends under op with a tool of radius r. Open: the highest R the disk
   * fits at (scanning down from the tip); close: the lowest (scanning up from the base).
   * gone: nowhere fits (the lobe is thinner than the tool, or the gap narrower). */
  function trim(L, r, op) {
    if (!(r > 0) || (op !== "open" && op !== "close")) return null;
    const n = 64, at = i => (op === "open" ? L.hi - (L.hi - L.lo) * i / n : L.lo + (L.hi - L.lo) * i / n);
    let k = -1;
    for (let i = 0; i <= n; i++) if (fits(L, at(i), r, op)) { k = i; break; }
    if (k < 0) return {R: op === "open" ? L.lo : L.hi, gone: true, op, r};
    let good = at(k), bad = k > 0 ? at(k - 1) : at(k);
    for (let i = 0; i < 50 && Math.abs(good - bad) > 1e-12 * L.hi; i++) { const mid = (good + bad) / 2; if (fits(L, mid, r, op)) good = mid; else bad = mid; }
    const {P, C} = diskAt(L, good, r, op), a = Math.atan2(C[1], C[0]);
    const atCentre = op === "open" ? a < 1e-6 : a > L.gapAngle - 1e-6;
    return {R: good, P, C, gone: false, op, r, limit: atCentre ? "centre" : "edge"};
  }
  /* which operation a method does to a gear's star: external lobes are teeth, ring
   * lobes are spaces (the hole) */
  function opOf(method, internal) {
    if (method === "print") return internal ? "close" : "open";
    if (method === "cnc") return internal ? "open" : "close";
    return null;
  }
  /* one gear as made. z teeth, module m (mm), shift x and addendum ha (modules),
   * backlash bl (mm, taken off the tooth, added to the space), toolDiameter (mm). */
  function gear(z, m, internal, x, ha, method, toolDiameter, bl) {
    x = x || 0; ha = ha === undefined ? 1 : ha; bl = bl || 0;
    const rp = m * z / 2, rb = rp * Math.cos(ALPHA), sh = 2 * x * m * Math.tan(ALPHA);
    const s = Math.PI * m / 2 + sh + (internal ? bl / 2 : -bl / 2);
    const lo = internal ? rp - (ha - x) * m : rp - (1.25 - x) * m, hi = internal ? rp + (1.25 + x) * m : rp + (ha + x) * m;
    const L = lobe(rp, rb, s, lo, hi, z), op = opOf(method, internal), r = toolDiameter > 0 ? toolDiameter / 2 : 0;
    const t = op ? trim(L, r, op) : null;
    /* tip side of the involute: external at hi (open trims it), ring at lo (close trims it) */
    const tip = internal ? (t && op === "close" ? t.R : lo) : (t && op === "open" ? t.R : hi);
    /* root side: external at its base circle unless the root is filled (close), ring
     * unbounded unless its root is filled (open on its hole) */
    const form = internal ? (t && op === "open" ? t.R : Infinity) : (t && op === "close" ? Math.max(rb, t.R) : rb);
    return {lobe: L, internal: !!internal, op, trim: t, tip, form, gone: !!(t && t.gone), tipLoss: internal ? tip - lo : hi - tip,
      rootRise: t && !t.gone && (internal ? op === "open" : op === "close") ? (internal ? hi - t.R : t.R - lo) : 0};
  }
  /* widths a tool must pass (mm), on the drawn teeth: a nozzle must be narrower than the
   * tooth tip, an end mill narrower than the space at the root. Chords across the lobe
   * at its tip circle and across the gap at its base circle; for an external gear the
   * lobe is a tooth, for a ring it is a space. */
  function widths(G) {
    const L = G.lobe, lobeTip = 2 * L.hi * Math.sin(Math.min(L.half(L.hi), Math.PI / 2));
    const gapBase = 2 * L.lo * Math.sin(Math.max(0, Math.min(L.gapAngle - L.half(L.lo), Math.PI / 2)));
    const internal = !!G.internal;
    return {toothTip: internal ? gapBase : lobeTip, rootSpace: internal ? lobeTip : gapBase};
  }
  /* half a pitch of the outline in the lobe's frame, from the lobe's top (angle 0) down
   * its upper flank to the gap's centre line (angle pi / z): [[x, y], ...] */
  function halfPitch(G, flankSamples) {
    const L = G.lobe, t = G.trim && !G.trim.gone ? G.trim : null, pts = [];
    const push = (x, y) => pts.push([x, y]);
    const circleArc = (R, a0, a1, k) => { for (let i = 0; i <= k; i++) { const a = a0 + (a1 - a0) * i / k; push(R * Math.cos(a), R * Math.sin(a)); } };
    const diskArc = (C, r, A, B, k) => {
      const a0 = Math.atan2(A[1] - C[1], A[0] - C[0]);
      let d = Math.atan2(B[1] - C[1], B[0] - C[0]) - a0;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      for (let i = 0; i <= k; i++) { const a = a0 + d * i / k; push(C[0] + r * Math.cos(a), C[1] + r * Math.sin(a)); }
    };
    let top = L.hi, bottom = L.lo;
    if (t && t.op === "open") {
      const dC = Math.hypot(t.C[0], t.C[1]), aC = Math.atan2(t.C[1], t.C[0]);
      if (t.limit === "centre") diskArc(t.C, t.r, [dC + t.r, 0], t.P, 12);
      else { circleArc(L.hi, 0, aC, 2); diskArc(t.C, t.r, [L.hi * Math.cos(aC), L.hi * Math.sin(aC)], t.P, 10); }
      top = t.R;
    } else push(L.hi, 0);
    if (t && t.op === "close") bottom = t.R;
    const k = flankSamples || 7;
    for (let i = 0; i < k; i++) { const R = top - (top - bottom) * i / (k - 1), P = flankPoint(L, R); push(P[0], P[1]); }
    if (t && t.op === "close") {
      const dC = Math.hypot(t.C[0], t.C[1]), aC = Math.atan2(t.C[1], t.C[0]);
      if (t.limit === "centre") diskArc(t.C, t.r, t.P, [(dC - t.r) * Math.cos(aC), (dC - t.r) * Math.sin(aC)], 12);
      else { diskArc(t.C, t.r, t.P, [L.lo * Math.cos(aC), L.lo * Math.sin(aC)], 10); circleArc(L.lo, aC, L.gapAngle, 2); }
    } else circleArc(L.lo, L.half(L.lo), L.gapAngle, 2);
    return pts;
  }
  /* the whole outline, counter-clockwise, lobe 0 centred on angle 0: [[x, y], ...] */
  function outline(G, flankSamples) {
    const hp = halfPitch(G, flankSamples), pitch = hp.slice().reverse().map(([x, y]) => [x, -y]).concat(hp);
    const out = [], z = G.lobe.z, tol = 1e-9 * G.lobe.hi;
    for (let i = 0; i < z; i++) {
      const c = 2 * Math.PI * i / z, cs = Math.cos(c), sn = Math.sin(c);
      for (const [x, y] of pitch) {
        const q = [x * cs - y * sn, x * sn + y * cs], l = out[out.length - 1];
        if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > tol) out.push(q);
      }
    }
    if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= tol) out.pop();
    return out;
  }
  /* smallest wall a method makes reliably (mm): two printed lines; a cut wall is not
   * limited by the end mill, so 0.8 mm then */
  const smallestWall = (method, toolDiameter) => (method === "cnc" || !(toolDiameter > 0) ? 0.8 : 2 * toolDiameter);

  const api = {METHODS, lobe, trim, opOf, gear, widths, halfPitch, outline, smallestWall, flankPoint, inward};
  root.gbox = root.gbox || {};
  root.gbox.madeShape = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
