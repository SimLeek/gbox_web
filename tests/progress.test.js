/* lib/progress.js: the green bar's fractions, and work that goes on after an await */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const PR = require("../lib/progress.js");

test("progress: a job that returns a promise ends at 100% only when its resumed work ends", async () => {
  const seen = [];
  let finish;
  const waiting = new Promise(r => { finish = r; });
  const out = PR.track(() => {
    const resume = PR.resume();
    return waiting.then(() => resume(() => { PR.part(0, 0.5, () => 0); PR.part(0.5, 1, () => 0); return "built"; }));
  }, f => seen.push(f));
  assert.ok(!seen.includes(1), "no 100% while the library loads: " + seen.join(" "));
  finish();
  assert.equal(await out, "built");
  assert.equal(seen[seen.length - 1], 1);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], "never back: " + seen.join(" "));
});

test("progress: plain work ends at 100% at once", () => {
  const seen = [];
  PR.track(() => { PR.step(1, 4); return 3; }, f => seen.push(f));
  assert.equal(seen[seen.length - 1], 1);
});
