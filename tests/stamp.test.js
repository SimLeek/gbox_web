/* node --test tests/ : every local script in the page carries its current content hash */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), path = require("path");
const {PAGES, ROOT, stamped} = require("../tools/stamp_scripts.js");

test("page scripts carry their current hash, so browsers never mix old and new copies (fix: npm run stamp)", () => {
  for (const p of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    assert.ok(/src="split_ring\/split_ring_calc\.js\?v=[0-9a-f]{10}"/.test(html), p + ": calc script has no hash");
    assert.equal(html, stamped(html), p + ": a script changed since its hash; run npm run stamp");
  }
});
