/* Tooth tips and the core under a planet sleeve: the tip and root lands stay on their
 * circles, and the core sits exactly the shell's thickness inside the tooth everywhere,
 * so no flank gets a spike (shell too thin) or a notch (shell too thick). */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const MS = require("../lib/made_shape.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");
const METHODS = ["print", "cnc", "print+cnc"], DEG = Math.PI / 180;

function nearest(P, x, y) {
  let best = Infinity;
  for (let k = 0; k < P.length; k++) {
    const p = P[k], q = P[(k + 1) % P.length], ex = q[0] - p[0], ey = q[1] - p[1];
    const t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (y - p[1]) * ey) / (ex * ex + ey * ey)));
    best = Math.min(best, Math.hypot(x - p[0] - t * ex, y - p[1] - t * ey));
  }
  return best;
}
function inside(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}
/* how far the core's edge strays from d inside the tooth (mm): thinnest and thickest
 * shell, along each core edge at 8 points; only near tooth 0 to keep it quick */
function shell(P, C, z) {
  let thin = Infinity, thick = 0;
  for (let i = 0; i < C.length; i++) {
    const a = C[i], b = C[(i + 1) % C.length];
    if (Math.abs(Math.atan2(a[1], a[0])) > 1.5 * 2 * Math.PI / z) continue;
    for (let s = 0; s < 8; s++) {
      const x = a[0] + (b[0] - a[0]) * s / 8, y = a[1] + (b[1] - a[1]) * s / 8, q = nearest(P, x, y);
      thin = Math.min(thin, q); thick = Math.max(thick, q);
    }
  }
  return {thin, thick};
}
const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
function crossings(C) {
  let n = 0;
  for (let i = 0; i < C.length; i++) for (let j = i + 2; j < C.length; j++) {
    if (i === 0 && j === C.length - 1) continue;
    const a = C[i], b = C[(i + 1) % C.length], c = C[j], e = C[(j + 1) % C.length];
    if (Math.max(a[0], b[0]) < Math.min(c[0], e[0]) || Math.max(c[0], e[0]) < Math.min(a[0], b[0])) continue;
    if (side(a, b, c) * side(a, b, e) < 0 && side(c, e, a) * side(c, e, b) < 0) n++;
  }
  return n;
}
/* gears as the planets are drawn: shifted, short or full addendum, made each way */
const CASES = [[13, 3.5, 0, 1], [17, 1.5, 0.3, 1], [20, 1, 0.5, 0.8], [25, 1, 0.3, 1], [39, 0.9, 0.7, 1]];

test("tooth tips and roots: the land is an arc of its circle, one degree a step, never a chord peaked at the middle", () => {
  for (const method of METHODS) for (const internal of [false, true]) for (const [z, m, x, ha] of CASES) {
    const G = MS.gear(z, m, internal, x, ha, method, 0.4, 0.1 * m), L = G.lobe, P = MS.outline(G, G.trim ? 12 : 7);
    for (const R of [L.hi, L.lo]) {
      const on = p => Math.abs(Math.hypot(p[0], p[1]) - R) < 1e-9 * R;
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[(i + 1) % P.length];
        if (!on(p) || !on(q)) continue;
        let da = Math.atan2(q[1], q[0]) - Math.atan2(p[1], p[0]);
        da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
        assert.ok(da <= DEG + 1e-9, method + (internal ? " ring " : " gear ") + z + " teeth: " + (da / DEG).toFixed(2) + " deg chord on the " + (R === L.hi ? "tip" : "root") + " circle");
      }
    }
    if (!internal && method !== "print") {
      /* drawn or milled: the top land runs from flank to flank on the tip circle */
      const top = P.filter(p => Math.abs(Math.hypot(p[0], p[1]) - L.hi) < 1e-9 * L.hi && Math.abs(Math.atan2(p[1], p[0])) < Math.PI / z);
      const span = Math.max(...top.map(p => Math.atan2(p[1], p[0]))) - Math.min(...top.map(p => Math.atan2(p[1], p[0])));
      assert.ok(Math.abs(span - 2 * L.half(L.hi)) < 1e-9, method + " " + z + " teeth: top land spans the whole tip");
    }
  }
});

test("sleeve core: d inside the tooth everywhere (no spike, no notch), tip on its circle, never crossing itself", () => {
  for (const method of METHODS) for (const [z, m, x, ha] of CASES) for (const d of [0.2, 0.4, 0.8]) {
    const G = MS.gear(z, m, false, x, ha, method, 0.4, 0.1 * m), L = G.lobe, P = MS.outline(G, G.trim ? 12 : 7), C = MS.erode(P, d);
    const what = method + " " + z + " teeth, " + d + " mm shell";
    const s = shell(P, C, z);
    assert.ok(s.thin > d - 5e-4, what + ": spike, shell " + s.thin.toFixed(4) + " mm");
    assert.ok(s.thick < d + 5e-4, what + ": notch, shell " + s.thick.toFixed(4) + " mm");
    assert.strictEqual(crossings(C), 0, what + ": crosses itself");
    /* the core's tip: on the circle d inside the tip circle where the land survives */
    const top = Math.max(...C.map(p => Math.hypot(p[0], p[1])));
    assert.ok(top < L.hi - d + 5e-4, what + ": core tip past the tip circle less d");
    if (method !== "print" && 2 * L.half(L.hi) * L.hi > 2 * d) assert.ok(top > L.hi - d - 5e-4, what + ": core tip short of its circle");
  }
});

test("sleeve core: a point is in the core just when it is in the tooth and d or more from its edge", () => {
  for (const method of METHODS) for (const [z, m, x, ha] of [CASES[0], CASES[2], CASES[4]]) {
    const d = 0.4, G = MS.gear(z, m, false, x, ha, method, 0.4, 0.1 * m), L = G.lobe, P = MS.outline(G, G.trim ? 12 : 7), C = MS.erode(P, d);
    const step = m / 40, half = Math.PI / z;
    let wrong = 0;
    for (let R = L.lo - d - m / 4; R <= L.hi; R += step) for (let a = -half; a <= half; a += step / R) {
      const px = R * Math.cos(a), py = R * Math.sin(a), q = nearest(P, px, py);
      if (Math.abs(q - d) < 2e-3) continue;
      if ((inside(P, px, py) && q > d) !== inside(C, px, py)) wrong++;
    }
    assert.strictEqual(wrong, 0, method + " " + z + " teeth: points on the wrong side of the core");
  }
});

test("the shell check catches a core made by moving each point along its own normal", () => {
  /* the old way: corners rounder than d turn inside out, then get cut back */
  const naive = (P, d) => {
    let area = 0; const n = P.length;
    for (let i = 0; i < n; i++) area += P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1];
    const sg = area > 0 ? 1 : -1;
    return P.map((p, i) => { const a = P[(i + n - 1) % n], b = P[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty); return [p[0] - sg * d * ty / L, p[1] + sg * d * tx / L]; });
  };
  let caught = 0;
  for (const method of METHODS) {
    const G = MS.gear(17, 1.5, false, 0.3, 1, method, 0.4, 0.15), P = MS.outline(G, G.trim ? 12 : 7), s = shell(P, naive(P, 0.8), 17);
    if (s.thin < 0.8 - 5e-4 || s.thick > 0.8 + 5e-4) caught++;
  }
  assert.strictEqual(caught, 3);
});

test("page: the sleeved planets' cores pass for print, CNC and print then CNC, sleeve on P1, P2 or both", () => {
  const vec = function (x, y) { this.x = x; this.y = y; };
  for (const make of METHODS) for (const sideOn of ["P1", "P2", "both"]) {
    const {ctx, els} = load(PAGE, null, c => { c.THREE = {Vector2: vec}; });
    els.make.value = make; els.make.fire("change");
    els.slv.checked = true; els.slv.fire("change");
    els.slvside.value = sideOn; els.slvside.fire("change");
    const D = ctx.splitRing.design();
    assert.ok(D.sleeve && D.sleeve.t > 0, make + " " + sideOn + ": a sleeve");
    assert.deepStrictEqual(Array.from(D.sleeve.stages).sort(), sideOn === "both" ? [1, 2] : [sideOn === "P1" ? 1 : 2], make + " " + sideOn);
    const SLV = ctx.splitRing.strength().result.sleeve;
    for (const st of D.sleeve.stages) {
      const z = st === 1 ? D.P1 : D.P2, m = st === 1 ? D.m1 : D.m2, x = D.sh.x[st === 1 ? "p1" : "p2"], ha = D.sh.ha[st === 1 ? "p1" : "p2"];
      /* the shell grows by the larger squeeze of its two meshes */
      const g = D.sleeve.grow[st], own = (st === 1 ? ["s1", "r1"] : ["r2", "s2"]).filter(k => SLV.meshes[k]).map(k => SLV.meshes[k].d0);
      assert.ok(g > 0 && Math.abs(g - Math.max(...own)) < 1e-12, make + " " + sideOn + " P" + st + ": grows by its larger squeeze, " + g + " mm");
      const outer = ctx.sleeveOuter(z, m, x, ha, g), core = ctx.coreOf(z, m, x, ha, outer, D.sleeve.t, g);
      const s = shell(outer.map(p => [p.x, p.y]), core.map(p => [p.x, p.y]), z), d = D.sleeve.t;
      assert.ok(s.thin > d - 5e-4 && s.thick < d + 5e-4, make + " " + sideOn + " P" + st + ": shell " + s.thin.toFixed(4) + ".." + s.thick.toFixed(4) + " mm, want " + d);
      /* near the pitch circle each flank stands the squeeze plus the drawn backlash's half
       * (normal) out past the rigid tooth, which the mates are cut to */
      const rigid = ctx.outline(z, m, false, x, ha).map(p => [p.x, p.y]), rp = m * z / 2, want = g + 0.1 * m / 2 * Math.cos(20 * DEG);
      const near = outer.filter(p => Math.abs(Math.hypot(p.x, p.y) - rp) < 0.15 * m && Math.abs(Math.atan2(p.y, p.x)) < 1.5 * 2 * Math.PI / z);
      assert.ok(near.length > 2, "flank points near the pitch circle");
      for (const p of near) {
        assert.ok(!inside(rigid, p.x, p.y), "outside the rigid tooth");
        assert.ok(Math.abs(nearest(rigid, p.x, p.y) - want) < 3e-3, make + " " + sideOn + " P" + st + ": flank out " + nearest(rigid, p.x, p.y).toFixed(4) + " mm, want " + want.toFixed(4));
      }
    }
  }
});
