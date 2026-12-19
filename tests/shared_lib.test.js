/* node --test tests/ : the shared lib/ pieces moved out of the split ring files, and the
 * speed and torque code working for a gearbox with other members than the split ring's */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const SR = require("../split_ring/split_ring_calc.js");
const SH = require("../split_ring/split_ring_housing.js");
const EP = require("../lib/epicyclic.js");
const CP = require("../lib/carrier_pins.js");
const SC = require("../lib/screws.js");
const MT = require("../lib/make_tools.js");
const GL = require("../lib/gear_losses.js");

test("split ring uses the lib/ code itself, not copies", () => {
  for (const [name, lib] of [["flow", EP], ["torques", EP], ["ratioOf", EP], ["meshLosses", EP], ["bearingLoads", CP], ["boreSpread", CP],
                             ["NEEDLES", CP], ["PIN_SIZES", CP], ["CARRIER", CP], ["windage", GL], ["churn", GL], ["pickTool", MT], ["smallestWallOf", MT]])
    assert.strictEqual(SR[name], lib[name], name);
  for (const name of ["SCREWS", "joint", "INSERTS", "screwEdgeOf"]) assert.strictEqual(SH[name], SC[name], name);
});

test("speeds and torques work for a one-stage planetary (sun, ring, carrier)", () => {
  const S = 12, P = 12, R = S + 2 * P, k = {s: -P / S, r: P / R, c: 0}, d = {inp: "s", fix: "r", out: "c"};
  assert.ok(Math.abs(1 / EP.ratioOf(k, d) - (1 + R / S)) < 1e-12, "sun in, ring held: 1 + R/S");
  const T = EP.torques(k, d, 1);
  assert.deepStrictEqual(Object.keys(T), ["s", "r", "c"]);
  assert.ok(Math.abs(T.c + 4) < 1e-12 && Math.abs(T.r - 3) < 1e-12, "carrier -4, ring 3 N*m");
  const lossless = EP.flow(k, d, {s: 1, r: 1});
  assert.ok(Math.abs(lossless.eff - 1) < 1e-12);
  const lossy = EP.flow(k, d, {s: 0.98, r: 0.99});
  assert.ok(lossy.eff > 0.96 && lossy.eff < 0.98, "about 0.98 x 0.99 here: " + lossy.eff);
});
