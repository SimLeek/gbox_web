/* node --test tests/ : the landing page (index.html) and its split ring pop up */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const {load} = require("./page_shim.js");
const ROOT = path.join(__dirname, "..");
const LANDING = path.join(ROOT, "index.html"), VIEWER = path.join(ROOT, "split_ring_viewer.html");
const scriptsOf = html => Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g), m => m[1]);

test("the pop up loads the same scripts, in the same order, as split_ring_viewer.html", () => {
  const landing = fs.readFileSync(LANDING, "utf8");
  const template = /<template id="split-ring-scripts">([\s\S]*?)<\/template>/.exec(landing);
  assert.ok(template, "index.html has the split ring script list");
  assert.deepEqual(scriptsOf(template[1]), scriptsOf(fs.readFileSync(VIEWER, "utf8")));
  for (const src of scriptsOf(template[1]).filter(s => !/^https:/.test(s))) assert.ok(fs.existsSync(path.join(ROOT, src.split("?")[0])), src);
});

test("each Open button has its dialog, error bar, host and designer entry", () => {
  const landing = fs.readFileSync(LANDING, "utf8");
  const names = Array.from(landing.matchAll(/data-open="([^"]+)"/g), m => m[1]);
  assert.ok(names.length >= 1);
  for (const name of names) {
    for (const id of [name, name + "-err", name + "-host", name + "-scripts"]) assert.match(landing, new RegExp('id="' + id + '"'), id);
    assert.match(landing, new RegExp('"' + name + '": \\{scripts: "' + name + '-scripts"'), name + " in designers");
  }
});

test("the designer mounts from the landing page's script list and sizes the default design", () => {
  const {ctx, els} = load(LANDING);
  const S = ctx.splitRing.strength();
  assert.ok(Math.abs(S.result.worst.sf - 1.5) < 2e-3, "worst " + S.result.worst.sf);
  assert.match(els.strength.innerHTML, /Ring 1 wall/);
});

test("the designer's style is scoped to its shadow root", () => {
  const {css, html} = require("../split_ring/split_ring_markup.js");
  assert.doesNotMatch(css, /:root|(^|[^-\w])(html|body)\s*[{,]/, "no page-wide selectors");
  assert.match(css, /:host\{/);
  assert.match(html, /id="pageerr"/, "the designer keeps its own red error bar");
});
