/* Dev only: what perf/browser.js does on each page. Each case returns rows {name, ms, said}:
 * how long the green bar stayed up, and what it said on the way */
"use strict";
const set = (id, value) => [id, value];
async function change(t, name, id, value) {
  await t.evalIn(t.page, name, (r, [i, v]) => { const e = r.getElementById(i); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("change")); }, set(id, value));
}
async function open(t, name) {
  /* (a query, so each case loads the page again rather than only moving its hash) */
  await t.page.goto(t.base + "index.html?" + name + "#" + name, {waitUntil: "load"});
  for (let k = 0; k < 600; k++) {
    const up = await t.page.evaluate(n => { const h = document.getElementById(n + "-host"); return !!(h && h.shadowRoot && h.shadowRoot.getElementById("busy")); }, name);
    if (up) return;
    await t.sleep(200);
  }
  throw new Error(name + " did not open");
}
module.exports = {
  async joint(t) {
    const rows = [];
    await open(t, "joint");
    await t.shot("joint_1_sizing.png", 400);
    rows.push(Object.assign({name: "open: size + 3D, cords"}, await t.untilIdle(t.page, "joint", 120000)));
    await t.shot("joint_2_done.png");
    await change(t, "joint", "hold", "sleeve");
    await t.shot("joint_3_sleeve.png", 1500);
    rows.push(Object.assign({name: "sleeve, Nylon"}, await t.untilIdle(t.page, "joint", 120000)));
    /* a change while it sizes: the old sizing stops and the new one starts */
    await change(t, "joint", "mat", "PETG (Ultimaker)");
    await t.sleep(1500);
    await change(t, "joint", "mat", "Aluminum 6061-T6 (milled)");
    await t.shot("joint_4_changed.png", 200);
    rows.push(Object.assign({name: "PETG cancelled by Al 6061"}, await t.untilIdle(t.page, "joint", 120000)));
    const mat = await t.evalIn(t.page, "joint", r => window.jointPage.strength() && window.jointPage.strength().p.mat);
    rows.push({name: "design shown is for", ms: 0, said: [String(mat)]});
    await change(t, "joint", "mat", "PETG (Ultimaker)");
    rows.push(Object.assign({name: "sleeve, PETG"}, await t.untilIdle(t.page, "joint", 300000)));
    /* the page answers while it sizes: a lock click in the middle */
    await change(t, "joint", "hold", "cords");
    await t.sleep(300);
    const t0 = Date.now();
    await t.evalIn(t.page, "joint", r => r.querySelector("button.lock").click());
    rows.push({name: "lock click while sizing", ms: Date.now() - t0, said: []});
    rows.push(Object.assign({name: "cords again"}, await t.untilIdle(t.page, "joint", 120000)));
    return rows;
  }
};
/* the other pages: each action timed in the page itself (they run on the page until they
 * get a job of their own) */
async function timed(t, name, api, calls) {
  const rows = [];
  await open(t, name);
  await t.untilIdle(t.page, name, 120000);
  for (const [label, call] of calls) {
    /* how long the page is blocked by the call itself, then how long until the bar is gone */
    const t0 = Date.now();
    const blocked = await t.page.evaluate(([a, c]) => { const t1 = performance.now(); const out = window[a][c](); return Promise.resolve(out).then(() => Math.round(performance.now() - t1)); }, [api, call]);
    const idle = await t.untilIdle(t.page, name, 120000);
    rows.push({name: name + ": " + label, ms: Date.now() - t0, said: ["page blocked " + blocked + " ms"].concat(idle.said.slice(0, 3))});
  }
  return rows;
}
module.exports.timings = async t => [].concat(
  await timed(t, "split-ring", "splitRing", [["refresh", "refresh"], ["optimize", "optimize"], ["search", "search"], ["STL zip", "exportStl"]]),
  await timed(t, "planetary", "planetaryPage", [["refresh", "refresh"], ["search", "search"], ["STL zip", "exportStl"]]),
  await timed(t, "bevel", "bevelPage", [["refresh", "refresh"], ["search", "search"], ["STL zip", "exportStl"]]));
/* pictures of the bar on each page, in perf/shots/ (run with "shots") */
module.exports.bars = async t => {
  const rows = [];
  const call = (api, fn) => t.page.evaluate(([a, c]) => { window[a][c](); }, [api, fn]);
  await open(t, "split-ring"); await t.untilIdle(t.page, "split-ring", 60000);
  await call("splitRing", "exportStl"); await t.shot("split_ring_stl.png", 600); rows.push(Object.assign({name: "split ring STL"}, await t.untilIdle(t.page, "split-ring", 60000)));
  await open(t, "planetary"); await t.untilIdle(t.page, "planetary", 60000);
  await call("planetaryPage", "search"); await t.shot("planetary_search.png", 250); rows.push(Object.assign({name: "planetary search"}, await t.untilIdle(t.page, "planetary", 60000)));
  await open(t, "bevel");
  await t.shot("bevel_sizing.png", 300); rows.push(Object.assign({name: "bevel sizing"}, await t.untilIdle(t.page, "bevel", 60000)));
  await open(t, "joint");
  await change(t, "joint", "hold", "sleeve");
  await t.shot("joint_sleeve_sizing.png", 2500); rows.push(Object.assign({name: "joint sleeve sizing"}, await t.untilIdle(t.page, "joint", 120000)));
  await t.shot("joint_sleeve_done.png");
  return rows;
};
