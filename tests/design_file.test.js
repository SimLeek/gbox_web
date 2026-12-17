/* node --test tests/ : the design file in the STL zip (split_ring/split_ring_report.js) */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const RP = require("../split_ring/split_ring_report.js");
const {load} = require("./page_shim.js");
const PAGE = path.join(__dirname, "..", "split_ring_viewer.html");

test("design file: result rows keep nested labels, units and pass or fail", () => {
  const html = '<li><span><span class="tip" title="why">Pin</span></span><span>2.5 mm<br><small>fits 2 to 3 mm</small></span></li>' +
    '<li><span>Mesh angle</span><span>21.3&deg;</span></li>' +
    '<li><span>Ring 1 wall</span><span><span class="bar"><i class="bad" style="width:100%"></i></span> 90 MPa of 60 MPa limit, <span class="bad">SF 0.67</span></span></li>' +
    '<li><span>Tip gap</span><span><span class="mid">0.3 mm</span></span></li>';
  assert.deepStrictEqual(RP.rows(html), [
    {label: "Pin", value: "2.5 mm; fits 2 to 3 mm", status: "ok"},
    {label: "Mesh angle", value: "21.3\u00b0", status: "ok"},
    {label: "Ring 1 wall", value: "90 MPa of 60 MPa limit, SF 0.67", status: "fail"},
    {label: "Tip gap", value: "0.3 mm", status: "warn"}]);
});

test("design file: JSON reads back, HTML escapes text and runs no script", () => {
  const r = RP.report({title: "16-8-15-8", exported: "2026-12-17T20:00:00.000Z", ratio: "167.87 : 1", errors: ["", "Bad <thing>"],
    fields: [{group: "Drive", label: "Input", value: "sun 1", auto: false}, {group: "Size and strength", label: "Module", value: "0.9 mm", auto: true}],
    checks: "<li><span>Exact ratio</span><span>2015/12</span></li>", strength: "", saved: {s1: "16"}});
  const back = JSON.parse(r.json);
  assert.equal(back.format, RP.FORMAT);
  assert.deepStrictEqual(back.errors, ["Bad <thing>"]);
  assert.deepStrictEqual(back.checks, [{label: "Exact ratio", value: "2015/12", status: "ok"}]);
  assert.ok(r.html.includes("Bad &lt;thing&gt;") && r.html.includes('class="err"'), "red bar, escaped");
  assert.ok(r.html.includes("0.9 mm \u{1F513}") && r.html.includes(">Drive<"), "auto marked, grouped");
  assert.ok(!/<script/i.test(r.html));
});

test("page: the design file holds every input, both result lists, and reloads the same design", () => {
  const {ctx, els} = load(PAGE);
  const d = ctx.splitRing.designData(), r = RP.report(d), data = JSON.parse(r.json);
  const ids = d.fields.map(f => f.label);
  for (const id of ["s1", "p1", "s2", "p2", "n", "min", "mfix", "mout", "rpm", "tin", "tout", "m1", "make"]) assert.ok(ids.includes(id), id);
  for (const id of ["spd", "fade", "expl"]) assert.ok(!ids.includes(id), "view control " + id);
  assert.equal(d.fields.find(f => f.label === "m1").auto, true);
  assert.equal(d.fields.find(f => f.label === "h").auto, false);
  assert.equal(d.fields.find(f => f.label === "s1").value, els.s1.value);
  assert.ok(data.checks.some(c => c.label === "Exact ratio"), "checks");
  assert.ok(data.strength.some(c => /Ring 1 wall/.test(c.label)), "strength");
  assert.ok(data.strength.every(c => ["ok", "warn", "fail"].includes(c.status)));
  assert.equal(data.ratio, els.bigratio.textContent);
  /* the saved block is the page's own saved state: loading it gives the same design */
  const again = load(PAGE, JSON.stringify(data.saved)).ctx.splitRing;
  const a = ctx.splitRing.design(), b = again.design();
  assert.deepStrictEqual([b.S1, b.P1, b.S2, b.P2, b.N], [a.S1, a.P1, a.S2, a.P2, a.N]);
  assert.ok(Math.abs(b.m1 - a.m1) < 1e-12, "same module");
});
