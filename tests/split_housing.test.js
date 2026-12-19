/* node --test tests/*.test.js : the housed layout (split_ring/split_ring_housing.js) and its page view */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const SH = require("../split_ring/split_ring_housing.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

test("ring 2 stuck: ring 1 and ring 2 torques balance the input", () => {
  const k = {s1: 1, r1: -12 / 32, s2: 0, r2: -(22 / 14) * (8 / 32)};   /* any distinct k values */
  const T = SH.stallTorques(k, 2);
  assert.ok(Math.abs(T.r1 + T.r2 + 2) < 1e-12, "sum " + (T.r1 + T.r2));
});

test("screw joint: shear and plastic bearing, SF is the lower", () => {
  const s = SH.SCREWS.find(x => x.name === "M3") || SH.SCREWS.find(x => x.name === "M3");
  const j = SH.joint(s, 6, 26.6, 5, 4.5, 46.2e6);   /* r and Lb in mm, T in N*m */
  assert.ok(Math.abs(j.F - 5 / (6 * 0.0266)) / j.F < 1e-9, "F " + j.F);
  assert.ok(Math.abs(j.sfShear - 0.577 * 640e6 / (j.F / (s.As * 1e-6))) / j.sfShear < 1e-3, "shear SF " + j.sfShear);
  assert.ok(Math.abs(j.sfBear - 46.2e6 / (j.F / (s.d * 4.5e-6))) / j.sfBear < 1e-9, "bearing SF " + j.sfBear);
  assert.equal(j.sf, Math.min(j.sfShear, j.sfBear));
});

test("page: housed model only for sun 1 in, ring 1 held, ring 2 out", () => {
  const {ctx, els} = load(PAGE);
  const D = ctx.splitRing.design(), S = ctx.splitRing.strength();
  assert.equal(els.min.value + els.mfix.value + els.mout.value, "s1r1r2", "default drive");
  assert.ok(D.HZ, "housed");
  assert.ok(D.HZ.screws.ear.sf >= S.params.target - 1e-9 && D.HZ.screws.out.sf >= S.params.target - 1e-9, "screws reach target");
  assert.equal(D.HZ.screws.out.n, 6);
  assert.match(els.strength.innerHTML, /Ring 1 ear screws/);
  assert.match(els.strength.innerHTML, /Output screws/);
  assert.match(els.checks.innerHTML, /Housing.*complete configuration/);
  els.mout.value = "s2"; els.mout.fire("change");
  const D2 = ctx.splitRing.design();
  assert.ok(!D2.HZ, "not housed for ring 2 not the output");
  assert.match(els.checks.innerHTML, /not modeled for this drive/);
  assert.doesNotMatch(els.strength.innerHTML, /Output screws/);
});

test("ring 2 turning with ring 1 gives no stall torques instead of dividing by 0", () => {
  assert.equal(SH.stallTorques({s1: -1, r1: 0.25, s2: -1, r2: 0.25}, 2), null);
});

test("a joint with no thread holds nothing, unless there is no load", () => {
  const s = SH.SCREWS.find(x => x.name === "M3");
  assert.equal(SH.joint(s, 4, 30, 0, 0, 46.2e6).sfBear, Infinity);
  assert.equal(SH.joint(s, 4, 30, 1, 0, 46.2e6).sfBear, 0);
});

const G0 = {S1: 12, P1: 8, S2: 22, P2: 14, N: 4, m1: 2, m2: 2 * 20 / 36, pinCircleRadius: 20, h: 8, t: 3, pin: 3};

test("base: missing shifts are 0, missing inputs and a small hub are problems", () => {
  const b = SH.base(G0);
  for (const [k, v] of Object.entries(b)) if (typeof v === "number") assert.ok(Number.isFinite(v), k + " " + v);
  assert.deepEqual(b.problems, []);
  const bad = SH.base(Object.assign({}, G0, {pin: undefined}));
  assert.match(bad.problems.join(" "), /missing or not above 0: pin/);
  const tiny = SH.base(Object.assign({}, G0, {S1: 3, S2: 3}));
  assert.equal(tiny.hubRadius, 0);
  assert.match(tiny.problems.join(" "), /Sun 1 hub radius .* under the smallest wall/);
});

test("smallest wall and screw edge come from the user, not a constant", () => {
  const thin = SH.base(Object.assign({}, G0, {limits: {smallestWall: 0.2}})), thick = SH.base(Object.assign({}, G0, {limits: {smallestWall: 1.6}}));
  assert.ok(Math.abs(SH.minWall(thick) - SH.minWall(thin) - 1.4) < 1e-12, "groove keeps the smallest wall under it");
  assert.equal(SH.base(G0).limits.smallestWall, SH.DEFAULTS.smallestWall);
  const s = SH.SCREWS.find(x => x.name === "M4");
  for (const edge of [1, 3]) {
    const b = SH.base(Object.assign({}, G0, {limits: {screwEdge: edge}})), P = SH.place(b, 3, s, s);
    assert.ok(Math.abs(P.earTipRadius - P.earScrewRadius - Math.max(s.dk / 2, s.clr / 2 + edge)) < 1e-12, "ear tip");
    assert.ok(P.earWidth >= s.clr + 2 * edge, "ear width");
  }
  const far = SH.place(SH.base(Object.assign({}, G0, {limits: {screwEdge: 30}})), 3, s, s);
  assert.deepEqual(SH.fitOutput(far, s), ["inner edge", "outer edge", "the next hole"]);
});

test("ears: too wide for the segment, hole in the sleeve wall, head on the sleeve", () => {
  const s = SH.SCREWS.find(x => x.name === "M3"), P = SH.place(SH.base(G0), 3, s, s);
  assert.deepEqual(SH.fitEar(P, s), []);
  assert.deepEqual(SH.fitEar(Object.assign({}, P, {earWidth: 1e3, earScrewRadius: P.sleeveOuterRadius}), s),
                   ["ear wider than its sleeve segment", "hole cuts into the sleeve wall", "head hits the sleeve"]);
});

test("page: housing problems show in the red bar over Size and strength", () => {
  const {ctx, els} = load(PAGE);
  ctx.splitRing.strength();
  assert.ok(els.sizeerr.hidden, "no problems by default");
  els.sedge.value = "40"; els.sedge.fire("change");
  assert.ok(!els.sizeerr.hidden);
  assert.match(els.sizeerr.textContent, /Output holes .* within 40 mm/);
  els.swall.value = "3"; els.swall.fire("change");
  assert.ok(ctx.splitRing.strength().params.t >= 3 - 1e-9, "wall at least the smallest wall");
});

const loadWith = saved => load(PAGE, saved ? JSON.stringify(Object.assign({mv: 2}, saved)) : null);

test("holes: inserts change the hole and the bearing; depth counts from the screw's entry; through takes the part", () => {
  const M3 = SH.SCREWS.find(x => x.name === "M3"), lim = SH.DEFAULTS;
  const tap = SH.holeOf(M3, SH.HOLE_DEFAULTS.out, lim, 4.5, 0, SH.topPart);
  assert.deepEqual([tap.kind, tap.d, tap.depth, tap.bearD, tap.through], ["tap", M3.tap, 4.5, M3.d, false]);
  assert.equal(tap.part, Math.max(5, 4.5 + SH.FLOOR), "blind hole keeps a floor");
  const ins = SH.holeOf(M3, {insert: true, xy: 0.2, depth: 3 + SH.INSERTS.M3.L + 1}, lim, 4.5, 3, SH.earPart);
  assert.equal(ins.kind, "insert");
  assert.ok(Math.abs(ins.d - (SH.INSERTS.M3.hole + 0.2)) < 1e-12, "d " + ins.d);
  assert.ok(Math.abs(ins.depth - (SH.INSERTS.M3.L + 1)) < 1e-12, "depth in the ear " + ins.depth);
  assert.ok(Math.abs(ins.fromEntry - (3 + SH.INSERTS.M3.L + 1)) < 1e-12, "depth from the foot top " + ins.fromEntry);
  assert.ok(ins.part >= ins.depth + SH.FLOOR - 1e-12, "ear grows to hold the blind hole");
  assert.equal(ins.bearD, SH.INSERTS.M3.hole);
  assert.ok(ins.wall >= SH.INSERTS.M3.wall);
  const proud = SH.holeOf(M3, {insert: true, xy: 0, depth: 3 + SH.INSERTS.M3.L - 1}, lim, 4.5, 3, SH.earPart);
  assert.ok(proud.depth < proud.engage, "stands proud");
  const thru = SH.holeOf(M3, {insert: false, xy: 0, through: true, depth: 1}, lim, 4.5, 3, SH.earPart);
  assert.ok(thru.through && thru.depth === thru.part && thru.thread === 4.5, "through ignores depth");
  const M10 = SH.SCREWS.find(x => x.name === "M10");
  if (M10) assert.equal(SH.holeOf(M10, {insert: true, xy: 0}, lim, 15), null, "no M10 insert");
});

test("screw length: shortest stock length that covers the part and the thread", () => {
  assert.equal(SH.screwLength(3, 3), 6);
  assert.equal(SH.screwLength(4, 4.5), 10);
  for (const L of SH.LENGTHS) assert.ok(SH.screwLength(L - 3, 3) === L || SH.screwLength(L - 3, 3) < L);
});

test("page: shallow holes get a red-bar problem; defaults have none", () => {
  let {ctx} = load(PAGE);
  let H = ctx.splitRing.design().HZ;
  assert.ok(!H.problems.some(p => /proud|deepen|bottoms|Through all/.test(p)), "defaults clean: " + H.problems.join(" "));
  assert.ok(H.layout.earHole.through && !H.layout.outHole.through, "ears through, output blind by default");
  ({ctx} = loadWith({oins: true, odep: "2", soft: {odep: true}}));
  H = ctx.splitRing.design().HZ;
  assert.ok(H.problems.some(p => /Output.*proud.*Through all/.test(p)), H.problems.join(" "));
  /* ear hole stopping inside the sleeve foot misses ring 1's ear */
  ({ctx} = loadWith({ethru: false, edep: "1", soft: {edep: true}}));
  H = ctx.splitRing.design().HZ;
  assert.ok(H.problems.some(p => /ear screws.*sleeve feet/.test(p)), H.problems.join(" "));
  /* into the ear, but not the whole thread */
  const foot = H.layout.footThickness;
  ({ctx} = loadWith({ethru: false, edep: String(foot + 1), soft: {edep: true}}));
  H = ctx.splitRing.design().HZ;
  assert.ok(H.problems.some(p => /ear screws: 1 of .* mm thread holds; deepen to/.test(p)), H.problems.join(" "));
  /* through all takes the depth out of play */
  ({ctx} = loadWith({ethru: true, edep: "1", soft: {edep: true}}));
  H = ctx.splitRing.design().HZ;
  assert.ok(!H.problems.some(p => /ear screws/.test(p)), H.problems.join(" "));
});

test("page: output through all goes through ring 2's top", () => {
  const {ctx} = loadWith({othru: true});
  const P = ctx.splitRing.design().HZ.layout;
  assert.ok(P.outHole.through && Math.abs(P.outputHoleDepth - P.topThickness) < 1e-12, "through the top");
});

test("page: hole box hides insert boxes for CNC, the lining row unless lined, the screws unless housed", () => {
  let {els} = load(PAGE);
  assert.equal(els.eins.hidden, false); assert.equal(els.screwgrid.hidden, false); assert.equal(els.lholebox.hidden, false, "lined by default");
  ({els} = loadWith({lint: "0"}));
  assert.equal(els.lholebox.hidden, true, "no lining");
  ({els} = loadWith({make: "cnc"}));
  assert.equal(els.eins.hidden, true); assert.equal(els.oins.hidden, true);
  ({els} = loadWith({lin: "Brass C360", lint: "0.5"}));
  assert.equal(els.lholebox.hidden, false);
  els.mout.value = "s2"; els.mout.fire("change");
  assert.equal(els.screwgrid.hidden, true);
});

test("page: pins, holes and the sun pin line up across parts", () => {
  for (const saved of [undefined, {s1: "12", p1: "8", s2: "22", p2: "14", n: "4", mv: 2}, {phole: "-0.1", soft: {phole: true}}, {make: "cnc"}, {lin: "Brass C360", lint: "0.5", lhole: "0.2", soft: {lhole: true}}]) {
    const {ctx} = loadWith(saved), D = ctx.splitRing.design(), F = D.fit, tag = JSON.stringify(saved || {});
    if (!saved) assert.ok(D.HZ && F.sun && F.sun.hub && F.sun.hub.land, "the default is housed, with a hub and its land");
    const C = F.carrier;
    assert.ok(C, "carrier plan " + tag);
    C.pins.forEach((p, i) => {
      const h = C.holes[i];
      assert.ok(Math.abs(p.x - h.x) < 1e-9 && Math.abs(p.y - h.y) < 1e-9, "pin over hole " + tag);
      assert.ok(Math.abs(p.z0 - C.plates[0].z0) < 1e-9 && Math.abs(p.z1 - C.plates[1].z1) < 1e-9, "pin spans both plates " + tag);
      assert.ok(Math.abs(h.r - Math.max(0.05, p.r + D.holes.pin / 2)) < 1e-9, "press hole " + tag);
    });
    if (C.land) {
      assert.ok(C.land.up < 0.5, "land under the end play " + tag);
      if (F.planet.lining) assert.ok(C.land.rl <= F.planet.lining + 1e-9, "land inside the lining " + tag);
    }
    const S = F.sun;
    assert.ok(S, "sun plan " + tag);
    assert.ok(Math.abs(S.pin.z0 - S.sun1Hole.z0) < 1e-9 && Math.abs(S.pin.z1 - S.cap.z1) < 1e-9, "sun pin from sun 1 hole to cap top " + tag);
    assert.ok(S.sun2Bore.r > S.pin.r, "sun 2 turns on the pin " + tag);
    assert.ok(S.cap.z0 > S.sun2Bore.z1, "cap above sun 2 " + tag);
    if (S.land) assert.ok(S.cap.z0 + S.land.up > S.sun2Bore.z1, "cap land clears sun 2 " + tag);
    if (D.HZ) {
      /* the hub mirrors the cap: clear of sun 2, only its land reaching up toward it */
      const B = S.hub;
      assert.ok(B && B.z1 < S.sun2Bore.z0 - 0.4, "hub top clear of sun 2 " + tag);
      if (B.land) {
        assert.ok(B.land.up > 0 && B.land.z === B.z1 && B.z1 + B.land.up < S.sun2Bore.z0, "hub land clears sun 2 " + tag);
        assert.ok(B.land.rl < B.rOut && B.land.rl > S.sun2Bore.r, "land under sun 2's face, past its bore " + tag);
      }
      assert.ok(Math.abs(S.sun1Hole.z1 - (B.z1 + (B.land ? B.land.up : 0))) < 1e-9, "pin hole through the hub " + tag);
    }
  }
});

test("page: hole setting problems show in Holes and STL, not Size and strength", () => {
  const {ctx, els} = load(PAGE);
  ctx.splitRing.strength();
  assert.ok(els.holeerr.hidden, "no problems by default");
  els.odep.value = "0.5"; els.odep.fire("change");
  assert.ok(!els.holeerr.hidden);
  assert.match(els.holeerr.textContent, /Output screws: .* deepen to/);
  assert.doesNotMatch(els.sizeerr.textContent, /Output screws: .* deepen to/);
});
