/* Runs the viewer's script in node with a tiny stand-in for the page, so the size
 * and strength wiring can be tested without a browser. With {libraries: true}, the
 * page's CDN scripts (three.js and its STL exporter, fflate, Clipper) load from node_modules
 * at the same version, so the 3D parts and the STL zip can be tested too (no WebGL:
 * nothing is drawn). */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
/* a jsdelivr npm address to the same file in node_modules, refusing another version */
function npmFile(url) {
  const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/([^@/]+)@([^/]+)\/(.+)$/.exec(url);
  if (!m) throw new Error("not a jsdelivr npm address: " + url);
  const dir = path.join(__dirname, "..", "node_modules", m[1]);
  const have = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
  if (have !== m[2]) throw new Error(m[1] + " " + m[2] + " on the page, " + have + " in node_modules");
  return path.join(dir, m[3]);
}
function load(file, saved, beforeMain, options) {
const libraries = options && options.libraries;
const html = fs.readFileSync(file, "utf8"), dir = path.dirname(file);
const els = {};
function el(id) {
  if (els[id]) return els[id];
  const cl = new Set();
  return els[id] = {id, value: "", checked: false, type: "text", textContent: "", innerHTML: "", hidden: false, title: "", placeholder: "", dataset: {}, style: {},
    classList: {add: c => cl.add(c), remove: c => cl.delete(c), toggle: (c, on) => on ? cl.add(c) : cl.delete(c), contains: c => cl.has(c)},
    attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, listeners: {}, addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
    fire(t) { for (const f of this.listeners[t] || []) f({preventDefault() {}}); }, scrollIntoView() {}, remove() {}, prepend() {}, querySelectorAll: () => [],
    get clientWidth() { return 800; }, get clientHeight() { return 600; }};
}
for (const m of html.matchAll(/<input id="([^"]+)"([^>]*)>/g)) {
  const e = el(m[1]), v = /value="([^"]*)"/.exec(m[2]), t = /type="([^"]+)"/.exec(m[2]);
  if (v) e.value = v[1]; if (t) e.type = t[1]; if (/ checked/.test(m[2])) e.checked = true;
}
const ctx = {console, Math, Number, String, Object, Array, JSON, BigInt, isFinite, Error, Set, Map, performance,
  document: {getElementById: el, querySelector: sel => { const m = /data-f="([^"]+)"/.exec(sel); return el("lock-" + m[1]); }},
  localStorage: {getItem: () => saved || null, setItem: (k, v) => { ctx.saved = v; }},
  matchMedia: () => ({matches: false}), requestAnimationFrame: () => {}, devicePixelRatio: 1,
  navigator: {userAgent: "node", appName: "Netscape"}};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const m of html.matchAll(/<script src="([^"?]+)(?:\?v=[0-9a-f]*)?"><\/script>/g)) {
  if (/^(lib|split_ring)\//.test(m[1])) vm.runInContext(fs.readFileSync(path.join(dir, m[1]), "utf8"), ctx, {filename: m[1]});
  else if (libraries) vm.runInContext(fs.readFileSync(npmFile(m[1]), "utf8"), ctx, {filename: m[1]});
}
if (beforeMain) beforeMain(ctx);  /* e.g. take a function out, as an old cached script would lack it */
const main = html.split("<script>")[1].split("</script>")[0];
vm.runInContext(main, ctx, {filename: "main"});
return {ctx, el, els};
}
module.exports = {load, npmFile};
