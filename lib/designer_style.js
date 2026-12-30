/* Style shared by every gearbox designer page (split ring, planetary). Each page puts it in
 * its shadow root with its own markup, so the pages look alike and their ids stay apart.
 * Moved out of split_ring_markup.js unchanged. */
"use strict";
(function (root) {
const css = `:host{display:block;color-scheme:light dark;--bg:light-dark(#ffffff,#101418);--ink:light-dark(#101418,#eef1f4);--soft:light-dark(#5b6570,#a3adb8);--line:light-dark(#dfe3e7,#2a3138);--panel:light-dark(#f4f6f8,#171d23);--yel:#ffd84a;--bad:light-dark(#c62f35,#ff6b70);--ok:light-dark(#1f7a4a,#5fd396);--view:light-dark(#e9ecef,#0b0f13)}
:host([data-theme=light]){color-scheme:light}:host([data-theme=dark]){color-scheme:dark}
*{box-sizing:border-box;min-width:0}
:host{background:var(--bg);color:var(--ink);font:16px/1.55 Manrope,system-ui,sans-serif;overflow-x:clip}
.band{padding-block:clamp(20px,3vw,40px);padding-left:max(4vw,16px,env(safe-area-inset-left,0px));padding-right:max(4vw,16px,env(safe-area-inset-right,0px))}
.wrap{max-width:1240px;margin:0 auto}
header .wrap{display:flex;flex-wrap:wrap;gap:16px 32px;align-items:end;justify-content:space-between}
h1{font-size:clamp(30px,4vw,44px);line-height:1.05;margin:0 0 6px;font-weight:700}
h2{font-size:24px;line-height:1.15;margin:0 0 12px}
p{margin:0 0 10px;max-width:68ch}
.sub{color:var(--soft)}
.slab{background:var(--yel);color:#101418;padding:14px 20px;border-radius:4px}
.slab b{display:block;font-size:clamp(32px,4.4vw,48px);line-height:1}
.slab span{font-size:14px}
main{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;max-width:1240px;margin:0 auto}
@media(max-width:900px){main{grid-template-columns:minmax(0,1fr)}}
#view{position:relative;background:var(--view);border-radius:6px;height:min(72vh,640px);min-height:340px;overflow:hidden;touch-action:none}
#view canvas{display:block;width:100%;height:100%}
#hud{position:absolute;left:12px;bottom:10px;font-size:13px;color:var(--soft);pointer-events:none}
#loading{position:absolute;inset:0;display:grid;place-items:center;color:var(--soft)}
aside{display:grid;gap:14px;align-content:start}
fieldset{border:1px solid var(--line);border-radius:6px;padding:12px;margin:0;display:grid;gap:10px}
legend{font-weight:700;padding:0 6px}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(70px,1fr));gap:8px}
label{display:grid;gap:3px;font-size:14px;color:var(--soft)}
.vctl{display:grid;gap:8px;margin-top:8px}
.chips{display:flex;flex-wrap:wrap;gap:4px 14px}.chips label{display:inline-flex;gap:4px;align-items:center}
input,select,button{font:inherit;font-size:16px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:4px;min-height:44px;padding:6px 8px;width:100%}
input[type=range]{padding:0;border:0;background:none;accent-color:#c99a00}
input[type=checkbox]{width:22px;min-height:22px;accent-color:#c99a00}
label.chk{display:flex;align-items:center;gap:8px;color:var(--ink)}
button{cursor:pointer;font-weight:600}
button.go{background:var(--yel);color:#101418;border-color:#e0b800}
:focus-visible{outline:3px solid #c99a00;outline-offset:2px}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.hrow{display:flex;align-items:center;gap:12px}.hrow button{width:auto;padding:6px 16px}
.hgrid{display:grid;grid-template-columns:auto 1fr 1fr;gap:6px 8px;align-items:center;font-size:14px;color:var(--soft)}.hgrid b{color:var(--ink);font-weight:600}.hgrid input[type=checkbox]{justify-self:start}
.lower{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:28px;max-width:1240px;margin:0 auto}
@media(max-width:900px){.lower{grid-template-columns:minmax(0,1fr)}}
.search{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:12px;align-items:end}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line);white-space:nowrap}
th{font-size:13px;color:var(--soft);font-weight:600}
td button{min-height:36px;width:auto;padding:4px 12px}
ul.checks{list-style:none;margin:0;padding:0}
ul.checks li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;padding:9px 0;border-bottom:1px solid var(--line)}
ul.checks li span:last-child{text-align:right;font-weight:600}
.good{color:var(--ok)}.bad{color:var(--bad)}.mid{color:light-dark(#8a6300,#ffd84a)}
.lk{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px}
.lk button{width:auto;font-size:13px;padding:4px 8px}
button.lock{font-size:18px;min-width:48px;background:color-mix(in srgb,#1f8a4c 22%,var(--bg));border-color:color-mix(in srgb,#1f8a4c 60%,var(--bg))}
button.lock[aria-pressed=true]{background:color-mix(in srgb,#c62f35 22%,var(--bg));border-color:color-mix(in srgb,#c62f35 60%,var(--bg))}
.tip{text-decoration:underline dotted;text-underline-offset:3px;cursor:help}
.err{padding:8px 10px;border-radius:4px;background:color-mix(in srgb,var(--bad) 16%,var(--bg));color:var(--ink);font-size:14px}
.err[hidden],label[hidden],.row[hidden],div[hidden]{display:none}
.busy{position:sticky;top:0;z-index:5;margin:0 0 6px;border-radius:4px;overflow:hidden;background:color-mix(in srgb,var(--ok) 16%,var(--bg));font-size:14px;font-weight:600}
.busy i{position:absolute;inset:0 auto 0 0;width:0;background:color-mix(in srgb,var(--ok) 55%,var(--bg));transition:width .15s linear}
.busy span{position:relative;display:block;padding:5px 12px}
label.chk:has(input:disabled){opacity:.4}label.wide{display:block}label.wt{grid-column:1/-1}.hold{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px}.wtrow{display:flex;align-items:center;gap:6px}.wtrow input{flex:1}.wtrow output{min-width:3em;text-align:right;font-variant-numeric:tabular-nums}
label.wide select{width:100%;font-variant-numeric:tabular-nums}
.bar{display:block;position:relative;height:8px;border-radius:4px;background:var(--line);margin:4px 0 2px;overflow:hidden}
.bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px}
.bar i.good{background:var(--ok)}.bar i.mid{background:#d9a400}.bar i.bad{background:var(--bad)}
.bar b{position:absolute;top:0;bottom:0;width:2px;background:var(--ink)}
input.badin{border-color:var(--bad)}
details{font-size:14px}details summary{cursor:pointer;color:var(--soft);min-height:32px}
ul.checks li small{display:block;color:var(--soft);font-weight:400}
.note{font-size:14px;color:var(--soft)}label.fine{grid-column:1/-1}.finebox{display:flex;align-items:center;gap:8px;min-height:38px}.finebox input{flex:none;width:22px}
#msg{min-height:1.5em}
.warn{margin-top:10px;padding:10px 12px;border-radius:6px;border:1px solid var(--bad);display:grid;gap:8px}
.warn[hidden]{display:none}
.warn span{color:var(--bad);font-weight:600}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}`;
const api = {css};
root.gbox = root.gbox || {};
root.gbox.designerStyle = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
