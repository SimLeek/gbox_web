/* Dev only: the real pages in headless Chrome, as integration tests of the green bar and the
 * workers. Needs playwright-core and a Chrome or Chromium: set PLAYWRIGHT_CORE (the
 * package's path, if not installed here) and CHROME (the browser's path). The CDN scripts
 * load from node_modules at the page's versions (as the node tests do), so it runs offline.
 *   node perf/browser.js joint            sizes the default joint, sleeve, PETG; times each
 *   node perf/browser.js joint shots      the same, and pictures of the bar in perf/shots/
 * Serves the repo on 127.0.0.1:8765 while it runs. */
"use strict";
const path = require("path"), fs = require("fs"), http = require("http");
const {npmFile} = require("../tests/page_shim.js");
const {chromium} = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const ROOT = path.join(__dirname, ".."), PORT = 8765, SHOTS = path.join(__dirname, "shots");
const TYPES = {".html": "text/html", ".js": "application/javascript", ".png": "image/png", ".wasm": "application/wasm", ".json": "application/json"};
const type = f => TYPES[path.extname(f)] || "application/octet-stream";
function serve() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const f = path.join(ROOT, decodeURIComponent(req.url.split(/[?#]/)[0]));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, {"content-type": type(f)}); fs.createReadStream(f).pipe(res);
    }).listen(PORT, "127.0.0.1", () => resolve(server));
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* fn(shadowRoot, arg) run in the page, in the designer that the dialog name opened */
async function evalIn(page, name, fn, arg) {
  return page.evaluate(([n, src, a]) => (0, eval)("(" + src + ")")(document.getElementById(n + "-host").shadowRoot, a), [name, fn.toString(), arg]);
}
/* how long until the bar is gone, and what it said on the way */
async function untilIdle(page, name, limitMs) {
  const t0 = Date.now(), said = [];
  await sleep(30);
  for (;;) {
    const s = await evalIn(page, name, r => { const b = r.getElementById("busy"); return b && !b.hidden ? b.textContent : null; });
    if (s && said[said.length - 1] !== s) said.push(s);
    if (!s) return {ms: Date.now() - t0, said};
    if (Date.now() - t0 > limitMs) return {ms: Date.now() - t0, said, timedOut: true};
    await sleep(40);
  }
}
async function main() {
  const [what = "joint", shots] = process.argv.slice(2);
  const server = await serve();
  const browser = await chromium.launch({executablePath: process.env.CHROME, args: ["--no-sandbox"], headless: true});
  const ctx = await browser.newContext({viewport: {width: 1300, height: 900}});
  await ctx.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\//, r => {
    let f; try { f = npmFile(r.request().url().split("?")[0]); } catch (e) { return r.abort(); }
    r.fulfill({body: fs.readFileSync(f), contentType: type(f), headers: {"access-control-allow-origin": "*"}});
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); if (process.env.DEBUG) console.log("console:", m.text().slice(0, 200)); });
  if (process.env.DEBUG) page.on("pageerror", e => console.log("pageerror:", e.message));
  if (shots) fs.mkdirSync(SHOTS, {recursive: true});
  const shot = async (file, wait) => { if (!shots) return; if (wait) await sleep(wait); await page.screenshot({path: path.join(SHOTS, file)}); };
  if (process.env.EXTRA) require(process.env.EXTRA);
  const runs = await require("./browser_cases.js")[what]({page, evalIn, untilIdle, shot, sleep, base: "http://127.0.0.1:" + PORT + "/"});
  for (const r of runs) console.log(r.name.padEnd(30) + String(r.ms).padStart(7) + " ms  " + (r.timedOut ? "TIMED OUT " : "") + (r.said || []).slice(0, 4).join(" -> "));
  if (errors.length) console.log("page errors:\n  " + errors.join("\n  "));
  await browser.close(); server.close();
}
main().catch(e => { console.error(e); process.exit(1); });
