/* Long work kept off the page, with the green bar. Each designer page gets one runner:
 *
 *   const jobs = G.jobs.forPage(barElement, showError);
 *   jobs.run("size", "Sizing", {path: "joint.design", args: [p]}, S => ...);
 *   jobs.run("export", "STL files", function* () { ...; yield 0.5; ...; return list; }, list => ...);
 *
 * A {path, args} job runs gbox.<path>(...args) in a worker of the page's own pool
 * (workerpool, josdejong, Apache-2.0: lib/worker.js is the worker), its progress from
 * lib/progress.js; a generator runs on the page in steps, each yield its fraction done, with
 * a pause every 40 ms (SLICE_MS) so the page draws the bar and takes clicks. One job per slot: a new
 * one cancels the old (a worker job's worker is stopped at once and a fresh one started);
 * cancelAll() stops every slot, as any change of an input does. done(result) runs when it
 * finishes and isn't cancelled; an error goes to onError (else showError), a cancel nowhere
 * (in node, run returns what done or onError returned).
 *
 * Where there are no workers (node tests, a page opened from disk) jobs run inline: in node
 * at once, done before run returns (run then returns what done returned), so the tests read
 * results as before; in a browser after one pause, so the bar shows before the page blocks. */
"use strict";
(function (root) {
/* our own calc scripts, which the workers load; the page's own pieces stay out */
const OURS = /\/(lib|split_ring|planetary|bevel|joint)\/[a-z0-9_]+\.js(\?|#|$)/, PAGE_ONLY = /(_page|_markup|\/worker|\/designer_style)\.js/;
const WORKERPOOL = /\/workerpool@[^/]+\/dist\/workerpool(\.min)?\.js/, WORKER = /\/lib\/worker\.js/;
const hasWorkers = () => typeof root.Worker === "function" && !!root.workerpool && !!(root.location && /^https?:$/.test(root.location.protocol));
const nodeLike = () => typeof root.Worker !== "function";
const SLICE_MS = 40;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const later = f => (typeof root.setTimeout === "function" ? root.setTimeout(f, 0) : f());
/* a copy without functions (a worker can't take or send them); typed arrays, and objects
 * met twice, kept as they are */
function plain(v, seen) {
  seen = seen || new Map();
  if (v === null || typeof v !== "object") return typeof v === "function" ? undefined : v;
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer || v instanceof Map || v instanceof Set) return v;
  if (seen.has(v)) return seen.get(v);
  /* (an array's own named keys too, like a search's counts on its list) */
  const out = Array.isArray(v) ? new Array(v.length) : {};
  seen.set(v, out);
  for (const k of Object.keys(v)) { const x = v[k]; if (typeof x !== "function") out[k] = plain(x, seen); }
  return out;
}
function find(path) {
  let fn = root.gbox;
  for (const k of path.split(".")) fn = fn && fn[k];
  if (typeof fn !== "function") throw new Error("No function " + path + ".");
  return fn;
}
/* the page's pool, made on first use from the scripts it has loaded then */
function makePool() {
  const doc = root.document, srcs = doc && doc.querySelectorAll ? Array.from(doc.querySelectorAll("script[src]")).map(s => s.src) : [];
  const wp = srcs.find(u => WORKERPOOL.test(u)), self = srcs.find(u => WORKER.test(u));
  if (!wp || !self) return null;
  const list = [wp];
  for (const u of srcs) if (OURS.test(u) && !PAGE_ONLY.test(u) && !list.includes(u)) list.push(u);
  const cores = (root.navigator && root.navigator.hardwareConcurrency) || 4;
  /* one warm worker; up to three busy at once (sizing, its 3D parts, a search) */
  return root.workerpool.pool(self.split("#")[0] + "#" + encodeURIComponent(JSON.stringify(list)), {workerType: "web", minWorkers: 1, maxWorkers: Math.max(2, Math.min(3, cores - 1))});
}
function forPage(bar, showError) {
  let pool = null, poolTried = false, poolWorked = false;
  const running = new Map();    /* slot -> {label, f, sub, cancel} */
  const fail = e => { if (showError) showError(String((e && e.message) || e)); };
  function draw() {
    if (!bar) return;
    const rows = [...running.values()];
    bar.hidden = !rows.length;
    if (!rows.length) return;
    /* the bar fills with the least done; the text names each */
    const least = Math.min(...rows.map(r => r.f));
    const fill = bar.firstElementChild, text = bar.lastElementChild;
    if (fill && fill.style) fill.style.width = (100 * least).toFixed(1) + "%";
    const line = rows.map(r => r.label + ", " + Math.floor(100 * r.f) + "%" + (r.sub ? " (" + r.sub + ")" : "")).join(" | ");
    if (text) text.textContent = line; else bar.textContent = line;
    if (bar.setAttribute) bar.setAttribute("aria-valuenow", String(Math.floor(100 * least)));
  }
  function cancel(slot) {
    const r = running.get(slot);
    if (!r) return;
    running.delete(slot);
    r.cancel();
    draw();
  }
  function cancelAll() { for (const slot of [...running.keys()]) cancel(slot); }
  /* runs work in slot; see the top of this file */
  function run(slot, label, work, done, onError) {
    cancel(slot);
    const me = {label, f: 0, sub: "", cancelled: false, cancel: () => { me.cancelled = true; }};
    const live = () => !me.cancelled && running.get(slot) === me;
    const finish = out => { if (!live()) return undefined; running.delete(slot); draw(); return done ? done(out) : out; };
    const broke = e => { if (!live()) return undefined; running.delete(slot); draw(); return (onError || fail)(e); };
    const progress = (f, sub) => { if (!live()) return; me.f = Math.max(me.f, f); me.sub = sub || ""; draw(); };
    running.set(slot, me);
    if (typeof work === "function") {
      /* a generator, on the page */
      /* (a step may yield a promise instead: the runner waits for it, and hands back what
       * it gives; not in node, where every step runs at once) */
      const it = work();
      if (nodeLike()) { let s; try { do s = it.next(); while (!s.done); } catch (e) { return broke(e); } return finish(s.value); }
      draw();
      /* steps run back to back for up to SLICE_MS, then the page gets a turn (a pause per
       * step made a 20 part zip wait on 20 frames of the 3D view) */
      const step = (sent, failed) => {
        const t0 = now();
        for (;;) {
          if (!live()) { if (it.return) it.return(); return; }
          let s;
          try { s = failed ? it.throw(failed) : it.next(sent); } catch (e) { broke(e); return; }
          sent = undefined; failed = undefined;
          if (s.done) { finish(s.value); return; }
          if (s.value && typeof s.value.then === "function") { s.value.then(v => step(v), e => step(undefined, e || new Error("failed"))); return; }
          if (typeof s.value === "number") progress(s.value);
          if (now() - t0 >= SLICE_MS) break;
        }
        later(() => step());
      };
      later(() => step());
      return undefined;
    }
    const inline = () => {
      try { return finish(root.gbox.progress.track(() => find(work.path)(...(work.args || [])), progress)); } catch (e) { return broke(e); }
    };
    if (nodeLike()) return inline();
    if (!poolTried) { poolTried = true; try { pool = hasWorkers() ? makePool() : null; } catch (e) { pool = null; } }
    draw();
    if (!pool) { later(() => { if (live()) inline(); }); return undefined; }
    const task = pool.exec("run", [work.path, plain(work.args || [])], {on: m => progress(m.f, m.label)});
    me.cancel = () => { me.cancelled = true; task.cancel(); };
    task.then(out => { poolWorked = true; finish(out); }, e => {
      if (me.cancelled || (e && /Cancel/.test(e.name || ""))) return;
      /* the workers never ran (blocked, or a script didn't load): work on the page instead */
      if (!poolWorked) { pool = null; inline(); return; }
      broke(e);
    });
    return undefined;
  }
  return {run, cancel, cancelAll, busy: slot => running.has(slot), workers: () => !!pool};
}
const api = {forPage, plain};
root.gbox = root.gbox || {};
root.gbox.jobs = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
