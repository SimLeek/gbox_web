/* Assembly guide for the STL zip: assembly.html, a page that opens in a browser.
 * No DOM, so node tests can load it.
 *
 * The order: inserts, planet linings and sleeves, the sun stack (sun 1, its pin, sun 2
 * turning on the pin, the cap), the carrier (pins in one plate, planets on the pins,
 * the other plate), the sun stack pushed into the carrier, ring 2 and ring 1 over the
 * planets, the housing sleeve, then the screws. Steps that the parts' sizes rule out
 * are changed, and each change is listed in red at the top (flags).
 *
 * Radii (mm, from the drawn outlines):
 *   sun1Tip, sun2Tip, capR    the sun stack's widest parts per stage
 *   plateIn, plateOut         carrier plate center hole and rim
 *   cd                        planet pin circle radius
 *   p1Tip, p2Tip              planet tip radii, stage 1 and 2
 *   ring1Tip, ring2Tip        ring tooth tips (smallest radius of the internal teeth)
 * A part passes a planet stage when it stays inside cd - planet tip, and a plate's
 * hole when it stays inside plateIn (CLEAR mm of room each).
 */
"use strict";
(function (root) {
  const CLEAR = 0.2;   /* least radial room to slide one part past another, mm */
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const mm = v => +(+v).toFixed(2) + "\u00a0mm";
  const dia = v => "\u2300" + mm(v);
  const times = " \u00d7 ";

  /* which way, if any, the finished sun stack slides into a finished carrier */
  function sunStackPath(r) {
    if (!r) return null;
    const gap1 = r.cd - r.p1Tip, gap2 = r.cd - r.p2Tip, top = Math.max(r.sun2Tip, r.capR || 0);
    if (top + CLEAR <= Math.min(r.plateIn, gap1) && r.sun1Tip + CLEAR <= r.plateIn) return "below";
    if (r.sun1Tip + CLEAR <= Math.min(r.plateIn, gap2) && top + CLEAR <= r.plateIn) return "above";
    return null;
  }

  /* a: {title, files: [{file, folder}], sun, carrier, planets, radii, housed, oiled, shaft}
   * (see the page's assemblyData). Returns {steps, bought, flags, html}. */
  function guide(a) {
    const steps = [], flags = [], bought = [];
    const has = f => (a.files || []).some(p => p.file === f);
    const where = f => { const p = (a.files || []).find(x => x.file === f); return p ? p.folder + "/" + p.file + ".stl" : null; };
    const file = f => { const w = where(f); return w ? ' <code>' + esc(w) + "</code>" : ""; };
    const files = re => (a.files || []).filter(p => re.test(p.file)).map(p => p.folder + "/" + p.file + ".stl");
    const many = re => { const l = files(re); return l.length ? ' <code>' + esc(l.length > 2 ? l[0] + " \u2026 " + l[l.length - 1] : l.join(", ")) + "</code>" : ""; };
    const step = (title, text, part) => steps.push({title, text, part: part || ""});
    const r = a.radii, H = a.housed, P = a.planets || {n: 0}, S = a.sun, C = a.carrier;

    /* 1. inserts while the parts are empty */
    if (H && (H.ear.insert || H.out.insert)) {
      const list = [];
      if (H.ear.insert) list.push(H.ear.n + times + H.ear.name + " into ring 1's ears, from the top");
      if (H.out.insert) list.push(H.out.n + times + H.out.name + " into ring 2's top face");
      step("Inserts", "Heat-set " + list.join(", and ") + ". Flush, square.", file("ring_1") + (H.out.insert ? file("ring_2") : ""));
      if (H.out.insert) flags.push("Inserts go in first, not last: ring 2's top sits " + mm(H.endPlay) + " over the carrier, and the iron's heat can sag it onto the plate once the gears are in.");
    }
    /* 2. planets */
    if (P.lining) step("Planet linings", "Press a " + dia(P.lining.d) + " lining into each of the " + P.n + " planets" +
      (P.lining.fit < 0 ? " (press fit; warm the planet if it fights)" : P.lining.fit > 0 ? " (" + mm(P.lining.fit) + " loose: glue it)" : "") + ".", many(/^planet_\d+(_lining)?$/));
    if (P.needle) step("Planet bearings", "Press a " + esc(P.needle) + " needle bearing into each stage of each planet.", many(/^planet_\d+$/));
    if (P.sleeves) step("Planet sleeves", "Stretch a sleeve onto the " + P.sleeves.stages.map(s => "P" + s).join(" and ") + " gear of each planet, before the carrier.", many(/^planet_\d+_sleeve_/));

    /* 3. sun stack, and the carrier */
    const path = S && C && C.type === "pin" ? sunStackPath(r) : null;
    if (S) {
      const stack = "Hammer the sun pin (" + dia(S.pinD) + times + mm(S.pinLen) + ") into sun 1's top hole";
      if (!C || C.type !== "pin" || path) step("Sun stack", stack + ". Slide sun 2 on; it turns on the pin. Hammer the cap onto the pin's top.", file("sun_1") + file("sun_2") + file("sun_2_cap"));
      else step("Sun 1 and pin", stack + ".", file("sun_1"));
    }
    if (C && C.type === "pin") {
      const pins = "Hammer the " + C.n + " carrier pins (" + dia(C.pinD) + times + mm(C.pinLen) + ") into the bottom plate";
      const planets = "Slide each planet down a pin, P1 gear down";
      if (!S || path) {
        step("Carrier", pins + ". " + planets + ". Hammer the top plate on.", file("carrier_plate_bottom") + file("carrier_plate_top"));
        if (S) step("Sun stack into the carrier", "Push the sun stack " + (path === "below" ? "up through the bottom" : "down through the top") +
          " plate's hole, turning sun 2 till both suns mesh.");
      } else {
        const why = "the sun stack can't pass a finished carrier (sun 1 tip " + dia(2 * r.sun1Tip) + ", sun 2 tip " + dia(2 * r.sun2Tip) +
          ", plate hole " + dia(2 * r.plateIn) + ", room between planets " + dia(2 * Math.min(r.cd - r.p1Tip, r.cd - r.p2Tip)) + ")";
        step("Carrier round the suns", pins + ". Stand sun 1 in the middle. " + planets + ", meshing with sun 1. Drop sun 2 onto the pin, turning it till it meshes. Hammer the cap onto the pin. Hammer the top plate on.",
             file("carrier_plate_bottom") + file("sun_2") + file("sun_2_cap") + file("carrier_plate_top"));
        flags.push("The suns go in while the carrier is built, not after: " + why + ".");
      }
    } else if (C && C.type === "mid") {
      step("Carrier", "Fit each planet's axle through its hole in the carrier plate: P1 gear below, P2 gear above.", file("carrier_plate"));
      flags.push("Mid plate: each planet's gears sit on both sides of the plate, wider than its hole, so a one-piece planet can't go in. Print each planet in two halves and join them through the plate (glue or a pin).");
    }

    /* 4. rings */
    if (H) {
      const plate2 = r && r.plateOut + CLEAR > r.ring2Tip, plate1 = r && r.plateOut + CLEAR > r.ring1Tip;
      step("Ring 2", "Push the carrier up into ring 2 from below, turning it till the P2 gears mesh. The top plate passes ring 2's teeth into its pocket.", file("ring_2"));
      step("Ring 1", "Push ring 1 up from below over the P1 gears, turning it till they mesh. The bottom plate sits on ring 1's lip.", file("ring_1"));
      if (plate2) flags.push("The top plate (" + dia(2 * r.plateOut) + ") won't pass ring 2's teeth (" + dia(2 * r.ring2Tip) + "): this layout can't be put together. Report it.");
      if (plate1) flags.push("The bottom plate (" + dia(2 * r.plateOut) + ") won't pass ring 1's teeth (" + dia(2 * r.ring1Tip) + "): this layout can't be put together. Report it.");
      step("Housing sleeve", "Fit the " + H.segments + " sleeve segments round both rings: each lip in ring 2's groove, each foot on a ring 1 ear.", many(/^housing_sleeve_/));
      step("Ear screws", "Screw " + H.ear.n + times + H.ear.name + (H.ear.length ? times + H.ear.length + "\u00a0mm" : "") + " pan heads through the feet into the ears" + (H.ear.insert ? "' inserts" : "") + ".");
    } else if (has("ring_1") || has("ring_2")) step("Rings", "Slide ring 1 and ring 2 over the planets, turning each till it meshes.", file("ring_1") + file("ring_2"));
    if (a.oiled) step("Oil", "Oil the teeth and pins.");
    if (a.shaft) step("Input shaft", (a.shaft.pressed ? "Press" : "Slide") + " the " + esc(a.shaft.name) + " input shaft into sun 1 from below" + (H ? ", through ring 1's lip" : "") +
      (a.shaft.pressed ? "; the knurl cuts its own seat in the round hole, so press it straight, once." : "."));
    if (H) step("Load", "Bolt the load to ring 2's top: " + H.out.n + times + H.out.name + (H.out.insert ? " into the inserts" : "") +
      (H.out.through ? ". Screw tips at most " + mm(H.endPlay) + " past ring 2's top, or they rub the carrier." : ", no deeper than " + mm(H.out.depth) + " into ring 2."));

    /* bought parts */
    if (S) bought.push(["Sun pin", 1, dia(S.pinD) + times + mm(S.pinLen)]);
    if (C && C.type === "pin") bought.push(["Carrier pins", C.n, dia(C.pinD) + times + mm(C.pinLen)]);
    if (P.needle) bought.push(["Needle bearings", 2 * P.n, P.needle]);
    if (H) {
      bought.push(["Pan head screws, ears", H.ear.n, H.ear.name + (H.ear.length ? times + H.ear.length + "\u00a0mm" : "")]);
      if (H.ear.insert) bought.push(["Heat-set inserts, ears", H.ear.n, H.ear.name]);
      if (H.out.insert) bought.push(["Heat-set inserts, output", H.out.n, H.out.name]);
    }
    if (a.shaft) bought.push(["Input shaft", 1, a.shaft.name]);

    const html = page(a.title || "", steps, bought, flags);
    return {steps, bought, flags, html, sunStackPath: path};
  }

  function page(title, steps, bought, flags) {
    const css = "body{font:16px/1.45 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f}" +
      "h1{font-size:1.4rem}ol{padding-left:1.4rem}li{margin:.6rem 0}b{font-weight:600}code{font-size:.82em;color:#555;background:#f2f2f2;padding:1px 4px;border-radius:3px;margin-left:4px}" +
      ".err{background:#fbe3e4;border-left:4px solid #c62f35;padding:8px 12px;margin:1rem 0}.err p{margin:.3rem 0}" +
      "table{border-collapse:collapse;margin-top:.5rem}td,th{border-bottom:1px solid #ddd;padding:4px 10px;text-align:left}th{font-weight:600}" +
      "@media print{code{background:none}}";
    const flagHtml = flags.length ? '<div class="err">' + flags.map(f => "<p>" + esc(f) + "</p>").join("") + "</div>" : "";
    const stepHtml = "<ol>" + steps.map(s => "<li><b>" + esc(s.title) + ".</b> " + esc(s.text) + s.part + "</li>").join("") + "</ol>";
    const boughtHtml = bought.length ? "<h2>Bought parts</h2><table><tr><th>Part</th><th>Count</th><th>Size</th></tr>" +
      bought.map(b => "<tr><td>" + esc(b[0]) + "</td><td>" + b[1] + "</td><td>" + esc(b[2]) + "</td></tr>").join("") + "</table>" : "";
    return "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Assembly: split ring " + esc(title) + "</title><style>" + css + "</style></head><body>" +
      "<h1>Assembly: split ring " + esc(title) + "</h1>" + flagHtml + stepHtml + boughtHtml + "</body></html>\n";
  }

  const api = {CLEAR, guide, sunStackPath};
  root.gbox = root.gbox || {};
  root.gbox.splitAssembly = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
