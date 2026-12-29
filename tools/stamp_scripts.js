/* Puts a content hash on each local script in the page (src="lib/x.js?v=abc123"), so a
 * browser fetches a script again whenever it changes instead of mixing an old cached
 * copy with a new page. Run after changing any script: npm run stamp. The node tests
 * fail while a hash is out of date. */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.join(__dirname, "..");
const PAGES = ["split_ring_viewer.html", "index.html"];
const SCRIPT = /<script src="((?:lib|split_ring|planetary|bevel|joint)\/[^"?]+\.js)(?:\?v=[0-9a-f]*)?"><\/script>/g;
const hashOf = file => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, file))).digest("hex").slice(0, 10);
const stamped = html => html.replace(SCRIPT, (m, file) => '<script src="' + file + "?v=" + hashOf(file) + '"></script>');
if (require.main === module) {
  for (const p of PAGES) {
    const file = path.join(ROOT, p), html = fs.readFileSync(file, "utf8"), out = stamped(html);
    if (out !== html) { fs.writeFileSync(file, out); console.log("stamped " + p); }
  }
}
module.exports = {PAGES, ROOT, stamped};
