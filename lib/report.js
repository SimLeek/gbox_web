/* Design file for the STL zip: design/design.json and design/design.html, so the
 * page's inputs and results travel with the parts instead of living only in one
 * browser's storage. No DOM, so node tests can load it.
 *
 * Shared by every gearbox page; d.kind names the type. report(d) takes
 *   kind      "Split ring", "Planetary"; none: split ring
 *   title     tooth counts, "S1-P1-S2-P2"
 *   exported  ISO time
 *   ratio     the big ratio text
 *   fields    [{group, label, value, auto}]  every input as shown on the page
 *   checks, strength   the two result lists' HTML (<li><span>label</span><span>value</span></li>)
 *   errors    red bar texts
 *   saved     the page's saved state (the same object it keeps in localStorage)
 * and returns {data, json, html}.
 */
"use strict";
(function (root) {
  const FORMAT = "gbox_web split ring design", VERSION = 1;
  /* d.kind: the gearbox type's name, "Split ring" when none (the files made before the move) */
  const kindOf = d => d.kind || "Split ring";
  const formatOf = kind => "gbox_web " + kind.toLowerCase() + " design";
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const ENTITY = {amp: "&", lt: "<", gt: ">", quot: "\"", nbsp: " ", deg: "\u00b0", times: "\u00d7", middot: "\u00b7", plusmn: "\u00b1", minus: "\u2212"};

  /* page HTML to plain text */
  function text(html) {
    return String(html).replace(/<br\s*\/?>/gi, "; ").replace(/<[^>]*>/g, "")
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
      .replace(/&([a-z]+);/gi, (m, n) => ENTITY[n] !== undefined ? ENTITY[n] : m)
      .replace(/\s+/g, " ").trim();
  }

  /* a result list's HTML to [{label, value, status}]; status from the page's colors:
   * bad = fail, mid = warn, else ok */
  function rows(listHtml) {
    const out = [];
    for (const li of String(listHtml || "").matchAll(/<li>([\s\S]*?)<\/li>/g)) {
      const parts = [], tag = /<(\/?)span\b[^>]*>/g;
      let depth = 0, start = 0, m;
      while ((m = tag.exec(li[1]))) {
        if (!m[1]) { if (depth++ === 0) start = m.index + m[0].length; }
        else if (--depth === 0) parts.push(li[1].slice(start, m.index));
      }
      if (!parts.length) continue;
      const label = text(parts[0]), value = text(parts.slice(1).join(" "));
      if (!label && !value) continue;
      const status = /class="bad"/.test(li[1]) ? "fail" : /class="mid"/.test(li[1]) ? "warn" : "ok";
      out.push({label, value, status});
    }
    return out;
  }

  function report(d) {
    const data = {format: formatOf(kindOf(d)), version: VERSION, exported: d.exported || "", title: d.title || "", ratio: d.ratio || "",
                  errors: (d.errors || []).filter(Boolean), inputs: d.fields || [], checks: rows(d.checks), strength: rows(d.strength), saved: d.saved || {}};
    return {data, json: JSON.stringify(data, null, 2) + "\n", html: page(data, kindOf(d))};
  }

  function page(data, kind) {
    const css = "body{font:15px/1.4 system-ui,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f}" +
      "h1{font-size:1.4rem;margin-bottom:.2rem}h2{font-size:1.1rem;margin:1.6rem 0 .3rem}.ratio{font-size:1.6rem;font-weight:600}.when{color:#666}" +
      ".err{background:#fbe3e4;border-left:4px solid #c62f35;padding:8px 12px;margin:1rem 0}.err p{margin:.3rem 0}" +
      "table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:4px 8px;text-align:left;vertical-align:top}" +
      "th{font-weight:600;background:#f6f6f6}td:first-child{width:45%}.fail td{color:#c62f35}.warn td{color:#9a6a00}.g td{font-weight:600;background:#f6f6f6}";
    const table = list => "<table>" + list.map(r => '<tr class="' + r.status + '"><td>' + esc(r.label) + "</td><td>" + esc(r.value) + "</td></tr>").join("") + "</table>";
    let groups = "", last = null;
    for (const f of data.inputs) {
      if (f.group !== last) { groups += '<tr class="g"><td colspan="2">' + esc(f.group || "Other") + "</td></tr>"; last = f.group; }
      groups += "<tr><td>" + esc(f.label) + "</td><td>" + esc(f.value) + (f.auto ? " \u{1F513}" : "") + "</td></tr>";
    }
    return "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>" + esc(kind) + " " + esc(data.title) + "</title><style>" + css + "</style></head><body>" +
      "<h1>" + esc(kind) + " " + esc(data.title) + '</h1><div class="ratio">' + esc(data.ratio) + '</div><div class="when">' + esc(data.exported) + "</div>" +
      (data.errors.length ? '<div class="err">' + data.errors.map(e => "<p>" + esc(e) + "</p>").join("") + "</div>" : "") +
      "<h2>Inputs</h2><p class=\"when\">\u{1F513} auto</p><table>" + groups + "</table>" +
      "<h2>Checks</h2>" + table(data.checks) + "<h2>Strength</h2>" + table(data.strength) + "</body></html>\n";
  }

  const api = {FORMAT, VERSION, formatOf, text, rows, report};
  root.gbox = root.gbox || {};
  root.gbox.report = api;
  root.gbox.splitReport = api;   /* the name the split ring page used before the move */
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
