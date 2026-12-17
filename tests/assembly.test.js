/* node --test tests/*.test.js : the assembly guide (split_ring/split_ring_assembly.js) */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const SA = require("../split_ring/split_ring_assembly.js");

/* a housed design with pin carrier, linings and inserts; radii in mm */
const base = radii => ({
  title: "16-8-15-8",
  files: ["sun_1", "sun_2", "sun_2_cap", "sun_2_pin", "ring_1", "ring_2", "carrier_plate_bottom", "carrier_plate_top", "planet_1", "planet_1_lining", "housing_sleeve_1"]
    .map(file => ({file, folder: /pin|lining/.test(file) ? "metal" : "printed"})),
  sun: {pinD: 2, pinLen: 17.5, capR: 4},
  carrier: {type: "pin", n: 3, pinD: 2, pinLen: 25},
  planets: {n: 3, lining: {d: 3.2, fit: 0}, needle: null, sleeves: {stages: [1]}},
  radii: Object.assign({sun1Tip: 9, sun2Tip: 8.5, capR: 4, plateIn: 14, plateOut: 22, cd: 13, p1Tip: 5, p2Tip: 5, ring1Tip: 23, ring2Tip: 23}, radii),
  housed: {ear: {n: 4, name: "M2", length: 8, insert: true}, out: {n: 6, name: "M2", insert: true, through: false, depth: 3}, segments: 4, endPlay: 0.5},
  oiled: true, shaft: null
});
const titles = g => g.steps.map(s => s.title);

test("assembly: suns that pass a finished carrier keep the given order", () => {
  /* room between planets 13 - 5 = 8 mm; suns 6 mm */
  const g = SA.guide(base({sun1Tip: 6, sun2Tip: 6}));
  assert.equal(g.sunStackPath, "below");
  assert.deepEqual(titles(g), ["Inserts", "Planet linings", "Planet sleeves", "Sun stack", "Carrier", "Sun stack into the carrier", "Ring 2", "Ring 1", "Housing sleeve", "Ear screws", "Oil", "Load"]);
  assert.ok(!g.flags.some(f => /suns go in/.test(f)), g.flags.join(" "));
});

test("assembly: suns too big for the room between planets go in while the carrier is built, flagged", () => {
  const g = SA.guide(base());
  assert.equal(g.sunStackPath, null);
  assert.ok(titles(g).includes("Carrier round the suns") && !titles(g).includes("Sun stack into the carrier"));
  assert.ok(g.flags.some(f => /suns go in while the carrier is built/.test(f)), g.flags.join(" "));
  assert.ok(g.html.includes('class="err"') && g.html.includes("<ol>"), "red bar and steps");
});

test("assembly: output inserts first, flagged; plates too big for the ring teeth flagged", () => {
  let g = SA.guide(base());
  assert.equal(titles(g)[0], "Inserts");
  assert.ok(g.flags.some(f => /Inserts go in first/.test(f)));
  g = SA.guide(base({ring2Tip: 21}));
  assert.ok(g.flags.some(f => /top plate .* won't pass ring 2's teeth/.test(f)), g.flags.join(" "));
});

test("assembly: mid plate flags one-piece planets; bought parts list pins, screws and inserts", () => {
  const a = base(); a.carrier = {type: "mid"}; a.housed = null;
  let g = SA.guide(a);
  assert.ok(g.flags.some(f => /Mid plate/.test(f)));
  g = SA.guide(base());
  const names = g.bought.map(b => b[0]);
  for (const n of ["Sun pin", "Carrier pins", "Pan head screws, ears", "Heat-set inserts, ears", "Heat-set inserts, output"]) assert.ok(names.includes(n), n);
  assert.ok(g.html.includes("printed/sun_1.stl"), "names the files");
  assert.ok(!/<script/i.test(g.html), "no script");
});
