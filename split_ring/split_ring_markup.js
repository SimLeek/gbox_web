/* Split ring only for now: its fieldsets move to lib/ as the planetary page takes them.
 *
 * The split ring designer's style and markup. split_ring_page.js puts them in a
 * shadow root, so the same designer opens in index.html's pop up and fills
 * split_ring_viewer.html, and its style and ids cannot clash with the page around it. */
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

const html = `<div id="pageerr" class="err" hidden></div>
<header class="band"><div class="wrap">
  <div>
    <h1>Split ring gearbox</h1>
    <p class="sub">Drag to orbit, scroll to zoom.</p>
  </div>
  <div class="slab" title="Input turns : output turns"><b id="bigratio">1433.25 : 1</b></div>
</div></header>

<main class="band" style="padding-block:0">
  <div>
    <div id="view"><div id="loading">Loading the 3D view</div><div id="hud"></div></div>
    <div class="btns" style="margin-top:10px">
      <button id="play" class="go" type="button">Play</button>
      <button id="reset" type="button">Reset angle</button>
    </div>
    <div class="vctl">
      <label>Input angle, degrees <input id="ang" type="range" min="0" max="3600" step="1" value="0"></label>
      <label><span class="tip" title="Input turns : seconds. Fast: 500:1. Slow: 1:500.">Input speed, turns : s</span><input id="spd" type="text" value="0.5" inputmode="decimal"></label>
      <label><span class="tip" title="Rings and sleeve">See-through</span> <input id="fade" type="range" min="0" max="1" step="0.05" value="0.35"></label>
      <label>Pull apart <input id="expl" type="range" min="0" max="1" step="0.05" value="0"></label>
      <div id="showparts" class="chips" aria-label="Show parts"></div>
    </div>
    <fieldset id="holefs" style="margin-top:12px"><legend>Holes and STL</legend>
      <div id="holeerr" class="err" hidden></div>
      <div class="hrow"><button id="stl" type="button" class="go" title="One STL file per part, as made, assembled at angle 0, in mm. Bought screws, inserts and needle bearings left out">&#x2B07; Download STL</button><span id="stlmsg" class="note"></span></div>
      <div id="stlerr" class="err" hidden></div>
      <div id="screwgrid" class="hgrid">
        <span></span><b class="tip" title="Ring 1 ears and the sleeve feet on them">Ears</b><b class="tip" title="Ring 2's top face">Output</b>
        <span class="tip" title="Metric screw size. Open lock = auto: the smallest that fits and reaches the target SF. A locked size that falls short shows here">Screw</span><span class="lk"><select id="escr" aria-label="Ear screws"></select><button type="button" class="lock" data-f="escr" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span><span class="lk"><select id="oscr" aria-label="Output screws"></select><button type="button" class="lock" data-f="oscr" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span>
        <span class="tip" title="Added to each screw hole's diameter. Below 0: tighter">XY, mm</span><input id="exy" type="text" value="0" inputmode="decimal" aria-label="Ear holes XY, mm"><input id="oxy" type="text" value="0" inputmode="decimal" aria-label="Output holes XY, mm">
        <span class="tip" title="Hole goes through the whole ear, or ring 2's whole top">Through all</span><input id="ethru" type="checkbox" checked aria-label="Ear holes through all"><input id="othru" type="checkbox" aria-label="Output holes through all">
        <span class="tip" title="From where the screw goes in: the sleeve foot's top (ears), ring 2's top (output). Open lock = auto: takes the whole thread or insert. Deeper makes the part thicker">Depth, mm</span><span class="lk"><input id="edep" type="text" value="" inputmode="decimal" aria-label="Ear hole depth, mm"><button type="button" class="lock" data-f="edep" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span><span class="lk"><input id="odep" type="text" value="" inputmode="decimal" aria-label="Output hole depth, mm"><button type="button" class="lock" data-f="odep" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span>
        <span id="inslab" class="tip" title="Brass heat-set inserts, CNC Kitchen standard sizes, in place of tapped holes. Prints only">Inserts</span><input id="eins" type="checkbox" aria-label="Heat-set inserts in the ears"><input id="oins" type="checkbox" aria-label="Heat-set inserts in the output face">
      </div>
      <div class="row">
        <label><span class="tip" title="Pin hole diameter minus pin diameter, for the sun pin (sun 1, cap) and the carrier pins (plates). Below 0: press fit. Open lock = auto: 0 for print (printed holes come out small), -0.01 for CNC (H7/p6)">Pin holes, mm</span><span class="lk"><input id="phole" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="phole" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label id="lholebox"><span class="tip" title="Planet hole minus lining diameter. Below 0: press or heat it in. Above 0: room for glue. Open lock = auto, as pin holes">Lining hole, mm</span><span class="lk"><input id="lhole" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="lhole" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label><span class="tip" title="Carrier plates and the sun 2 cap touch the planets and sun 2 only on a beveled land round the pin, this high. 0: flat faces. Open lock = auto">Face bevel, mm</span><span class="lk"><input id="bevel" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="bevel" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
      </div>
      <div id="shaftbox">
        <div class="row">
          <label><span class="tip" title="Shape of the motor shaft and its hole in sun 1's bottom face. Open lock = auto: the first allowed profile, in order, whose smallest standard size reaches the target SF. Under 20:1 or from 3000 rpm: self-centering ones first (trilobe, spline, serration, knurl), since shaft play shows at the output divided by the ratio. Otherwise the easiest to make first (D, double D, hex). SF: the lowest of holding, sun 1's hub bursting, and a printed shaft's twist">Input shaft</span><span class="lk"><select id="shp"><option value="round">Round</option><option value="d">D</option><option value="dd">Double D</option><option value="hex">Hex</option><option value="square">Square</option><option value="trilobe">Trilobe</option><option value="ptrilobe">Printable trilobe</option><option value="spline">Splined</option><option value="serrated">Serrated</option><option value="knurled">Knurled</option></select><button type="button" class="lock" data-f="shp" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label><span class="tip" title="Shaft diameter; across flats for hex and square. Open lock = auto: smallest standard size reaching the target SF that leaves 2 smallest walls of sun 1 under its root">Size, mm</span><span class="lk"><input id="shs" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="shs" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label id="shdbox"><span id="shdlab" class="tip" title="Flat depth (D, double D), lobe height (trilobe), spline module, or tooth pitch (serrated, knurled). Open lock = auto">Flat, mm</span><span class="lk"><input id="shd" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="shd" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        </div>
        <div class="row">
          <label><span class="tip" title="Hole depth into sun 1. Open lock = auto: down to 1 mm under the sun pin's hole">Depth, mm</span><span class="lk"><input id="shz" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="shz" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label><span class="tip" title="Hole minus shaft, mm. Open lock = auto: 0 for print, +0.01 for CNC. Knurled: hole is round at the knurl's root plus this, and the knurl cuts its seat">Shaft fit, mm</span><span class="lk"><input id="shf" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="shf" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        </div>
        <details><summary>Allowed shaft auto-profiles</summary><div class="hold"><label class="chk"><input id="shprint" type="checkbox"><span class="tip" title="The shaft is printed lying on a flat side, so the filament runs along it: no layer lines across it to split. Only D, double D, hex, square and printable trilobe have that side. Others: a lathe. Its twist is checked in the gear material">3DP, flat side down</span></label></div><div class="hold"><label class="chk"><input id="sha_round" type="checkbox" checked>Round</label><label class="chk"><input id="sha_d" type="checkbox" checked>D</label><label class="chk"><input id="sha_dd" type="checkbox" checked>Double D</label><label class="chk"><input id="sha_hex" type="checkbox" checked>Hex</label><label class="chk"><input id="sha_square" type="checkbox" checked>Square</label><label class="chk"><input id="sha_trilobe" type="checkbox" checked>Trilobe</label><label class="chk"><input id="sha_ptrilobe" type="checkbox" checked><span class="tip" title="A trilobe with a flat cut on each side, size / 4 wide, to lie on the print bed">Printable trilobe</span></label><label class="chk"><input id="sha_spline" type="checkbox" checked>Splined</label><label class="chk"><input id="sha_serrated" type="checkbox" checked>Serrated</label><label class="chk"><input id="sha_knurled" type="checkbox" checked>Knurled</label></div></details>
      </div>
      <p id="holemsg" class="note"></p>
    </fieldset>
  </div>
  <aside>
    <fieldset><legend>Find by ratio</legend>
      <div id="searcherr" class="err" hidden></div>
      <p class="note">Type a target ratio, like 500, 500:1, or 1/500</p>
      <form id="sform" class="search">
        <label><span class="tip" title="Input turns : output turns. Speed-up: 1:500. Start with - for backwards only.">Target</span><input id="tgt" type="text" value="500" inputmode="decimal"></label>
        <label>Planets<select id="sn"><option value="2">2</option><option value="3" selected>3</option><option value="4">4</option><option value="5">5</option><option value="6">6</option><option value="7">7</option><option value="8">8</option><option value="9">9</option><option value="10">10</option><option value="11">11</option><option value="12">12</option></select></label>
        <label><span class="tip" title="Round body across the sleeve; the ears stick out past it. Empty = no limit">Max diameter, mm</span><input id="dmax" type="text" value="" inputmode="decimal"></label>
        <label><span class="tip" title="Smallest nozzle (print) or end mill (CNC) you have. Resin (SLA/MSLA): its pixel or laser spot, about 0.02 to 0.085 mm. Sets the auto teeth range and smallest module">Min nozzle/bit, mm</span><input id="tool" type="text" value="0.4" inputmode="decimal"></label>
        <label class="fine"><span class="tip" title="Resin pixel or laser spot (print, 0.024 to 0.085 mm) or EDM wire (CNC, 0.02 to 0.33 mm) in place of Min nozzle/bit. Open lock = auto: on only when no nozzle or end mill fits">SLA/EDM</span><span class="lk"><span class="finebox"><input id="fine" type="checkbox"><span id="finenote" class="note"></span></span><button type="button" class="lock" data-f="fine" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label><span class="tip" title="Motor shaft into sun 1, the same as Size under Input shaft. Open lock = auto: 2 mm, the smallest standard size; the shaft is sized for the torque once you pick a result">Shaft, mm</span><span class="lk"><input id="sshs" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="sshs" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label><label><span class="tip" title="Sun 1&apos;s smallest root diameter, so the motor shaft fits with a wall round it. Results that can&apos;t reach it in the max diameter are left out. Open lock = auto: shaft (widest across) + shaft fit + 2 walls of 2 smallest walls each, as the shaft check needs">Sun 1 root min, mm</span><span class="lk"><input id="sroot" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="sroot" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span><span id="srootnote" class="note"></span></label><label><span class="tip" title="Open lock = auto: fewest teeth the tool makes without a much bigger module (print 12, CNC 9). Fewer need shifts that sharpen the tips">Teeth from</span><span class="lk"><input id="lo" type="number" min="3" step="1" value=""><button type="button" class="lock" data-f="lo" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label><span class="tip" title="Open lock = auto: 40, or with a max diameter, fewer if a sun or planet takes fewer at the smallest module (ring teeth = room / module - 2.5, after freecad.actuators)">Teeth to</span><span class="lk"><input id="hi" type="number" min="4" step="1" value=""><button type="button" class="lock" data-f="hi" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label>Sun 1 =<input id="fs1" type="number" min="3" step="1" placeholder="any"></label>
        <label><span class="tip" title="How many closest designs to list">Show</span><input id="cnt" type="number" min="1" max="200" step="1" value="10"></label>
        <label class="chk"><input id="neg" type="checkbox"><span class="tip" title="Also list outputs that turn backwards">Negatives OK</span></label>
        <div class="hold"><span class="tip" title="Parts the housing can hold still. Sun 1: through the motor shaft. Sun 2: the end cover holds it.">Can hold</span><label class="chk"><input id="hs1" type="checkbox">Sun 1</label><label class="chk"><input id="hs2" type="checkbox">Sun 2</label><label class="chk"><input id="hr1" type="checkbox" checked>Ring 1</label><label class="chk"><input id="hr2" type="checkbox" checked>Ring 2</label><label class="chk"><input id="hcar" type="checkbox" checked>Carrier</label></div>
        <label class="wt"><span class="tip" title="Left: closest ratio. Right: best eff% within 2%. Between: ranks by (1 - w) x % off + w x % lost. Eff% uses best shift and the friction under Size and strength">Rank by</span><span class="wtrow">Ratio<input id="wt" type="range" min="0" max="100" step="5" value="50">Eff%<output id="wtv">50%</output></span></label>
        <button class="go" type="submit">Search</button>
      </form>
      <div id="msg" class="note"></div>
      <label class="wide"><span class="tip" title="Ratio, error, teeth S1-P1-S2-P2, drive in/fixed/out, driven efficiency with best shift">Results</span><select id="res"></select></label>
    </fieldset>
    <fieldset><legend>Size and strength</legend>
      <div id="sizeerr" class="err" hidden></div>
      <div class="row">
        <button id="opt" type="button" class="go" title="Sets the unlocked module and face width for the best driven efficiency that passes every check. Locked sizes stay">Max efficiency</button>
      </div>
      <div id="optbox" hidden>
        <svg id="effchart" viewBox="0 0 300 150" width="100%" role="img" aria-label="Best efficiency for each outer diameter"></svg>
        <p class="note" id="optmsg"></p>
      </div>
      <div class="row">
        <label><span class="tip" title="Torque into the input gear">Input torque</span><span class="lk"><input id="tin" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="tin" aria-pressed="false" aria-label="Auto" title="Auto: sized to target">&#x1F513;</button></span></label>
        <label><span class="tip" title="Torque the load needs at the output">Output torque</span><span class="lk"><input id="tout" type="text" value="5 Nm" inputmode="decimal"><button type="button" class="lock" data-f="tout" aria-pressed="true" aria-label="Locked" title="Locked">&#x1F512;</button></span></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Tooth size, stage 1 (pitch diameter / teeth)">Module 1</span><span class="lk"><input id="m1" type="text" value="1 mm" inputmode="decimal"><button type="button" class="lock" data-f="m1" aria-pressed="false" aria-label="Auto" title="Auto: sized to target">&#x1F513;</button></span></label>
        <label><span class="tip" title="Across the bigger ring, wall included">Outer diameter</span><span class="lk"><input id="od" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="od" aria-pressed="false" aria-label="Auto" title="Auto: sized to target">&#x1F513;</button></span><span id="odcap" class="note" hidden></span></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Gear thickness, each stage">Face width</span><span class="lk"><input id="h" type="text" value="8 mm" inputmode="decimal"><button type="button" class="lock" data-f="h" aria-pressed="true" aria-label="Locked" title="Locked">&#x1F512;</button></span></label>
        <label><span class="tip" title="Ring thickness beyond the tooth roots">Wall</span><span class="lk"><input id="t" type="text" value="3 mm" inputmode="decimal"><button type="button" class="lock" data-f="t" aria-pressed="false" aria-label="Auto" title="Auto: sized to target">&#x1F513;</button></span></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Safety factor = limit / stress. 1.5 = 50% margin">Target SF</span><input id="tsf" type="text" value="1.5" inputmode="decimal"></label>
        <label><span class="tip" title="Worst planet's load vs an even share. 1 = even">Load sharing, x</span><input id="ks" type="text" value="1" inputmode="decimal"></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Print: the nozzle rounds tooth tips. CNC: the end mill fills tooth roots. Print, then CNC: as drawn, if the slicer adds material on outside corners only and the end mill trims it back">Made by</span><select id="make"><option value="print" selected>Print</option><option value="cnc">CNC</option><option value="print+cnc">Print, then CNC</option></select></label>
        <label id="nozzlebox"><span class="tip" id="nozzlelabel" title="Rounds outside corners to half of it. Resin (SLA/MSLA): lock its pixel or laser spot, about 0.02 to 0.085 mm. Open lock = auto">Nozzle, mm</span><span class="lk"><input id="nozzle" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="nozzle" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label id="millbox" hidden><span class="tip" id="milllabel" title="Fills inside corners to half of it. Open lock = auto">End mill, mm</span><span class="lk"><input id="mill" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="mill" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Thinnest wall your printer or CNC makes reliably. Open lock = auto: 2 nozzle lines, or 0.8 mm for CNC">Smallest wall, mm</span><span class="lk"><input id="swall" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="swall" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label><span class="tip" title="Least material between a screw hole and an edge or the next hole, for your tolerances. Open lock = auto: 2/3 of the screw size, at least the smallest wall">Screw edge, mm</span><span class="lk"><input id="sedge" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="sedge" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Input shaft speed under load. Sets tooth speed, losses and heat. 0 = off">Motor speed</span><input id="rpm" type="text" value="1000 rpm" inputmode="decimal"></label>
        <label><span class="tip" title="Tooth sliding friction. Dry plastic on plastic: 0.28 to 0.40 (VDI 2736). Oiled: about 0.04">Friction, &mu;</span><input id="mu" type="text" value="0.04" inputmode="decimal"></label>
        <label class="chk"><input id="oil" type="checkbox" checked> <span class="tip" title="Sets friction: dry 0.3, oiled 0.04 (VDI 2736). Type a friction to override">Oiled</span></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Oil depth / ring bore, axis level. 0 = oil film only (grease, mist or a few drops): no churning">Oil bath, %</span><input id="ol" type="text" value="0" inputmode="decimal"></label>
        <label><span class="tip" title="Oil viscosity, hot. ISO VG 32 oil is 32 cSt at 40 &deg;C">Oil, cSt</span><input id="ov" type="text" value="32" inputmode="decimal"></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Air around the gears">Ambient, &deg;C</span><input id="amb" type="text" value="25" inputmode="decimal"></label>
        <label><span class="tip" title="Heat the housing skin sheds, per m&sup2; per K. Still air: about 10. 0 = open gears">Housing cooling, W/m&sup2;K</span><input id="hc" type="text" value="10" inputmode="decimal"></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Motor power at full speed; its torque (power / speed) is held from 0 up. Empty = the power this design needs">Motor, W</span><input id="mp" type="text" value="" inputmode="decimal"></label>
        <label><span class="tip" title="Motor rotor inertia, from its datasheet">Rotor, kg&middot;cm&sup2;</span><input id="mj" type="text" value="" inputmode="decimal"></label>
        <label><span class="tip" title="What the output turns, about its axis">Load, kg&middot;m&sup2;</span><input id="lj" type="text" value="" inputmode="decimal"></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Speed-up 0 to full speed at least this long: momentum. Empty = no limit">Speed-up min, s</span><input id="tmin" type="text" value="" inputmode="decimal"></label>
        <label><span class="tip" title="Speed-up 0 to full speed at most this long: fast response. Empty = no limit">Speed-up max, s</span><input id="tmax" type="text" value="" inputmode="decimal"></label>
        <label><span class="tip" title="Smallest module your printer makes well, both stages. Sizing and Max efficiency stay at or above it. Open lock = auto: what Min nozzle/bit makes on these teeth. Empty and locked = no limit">Smallest module, mm</span><span class="lk"><input id="mmin" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="mmin" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
      </div>
      <label class="chk"><input id="slv" type="checkbox"> <span class="tip" title="Elastomer shell on the planets' teeth, squeezed on both flanks: no play in those meshes. The planet core prints thinner by the shell. Its lip is the planet's outer end face; the tube between the stages holds the inner end">Planet sleeves</span></label>
      <div id="slvrow" hidden>
        <label>Sleeve material<select id="slvmat"></select></label>
        <label><span class="tip" title="Which planet gear gets the shell. Auto: sizes both sides and keeps the one that passes with the smaller OD, then the lower loss. The other side stays rigid, with its full core and its play">Sleeve on</span><select id="slvside"><option value="auto">auto: best side</option><option value="P1">P1</option><option value="P2">P2</option><option value="both">both</option></select></label>
        <div class="row">
        <label><span class="tip" title="Shell thickness on each flank. At least one nozzle line">Sleeve, mm</span><input id="slvt" type="text" value="0.4" inputmode="decimal"></label>
        <label><span class="tip" title="Squeeze on each flank when assembled. Open lock = auto: the least that keeps both flanks touching at the working torque (the largest mesh&#39;s shown)">Preload, mm</span><span class="lk"><input id="slvp" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="slvp" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        <label><span class="tip" title="Pitch and profile error of your printed parts. The squeeze swings by this much">Print error, mm</span><input id="slvtol" type="text" value="0.05" inputmode="decimal"></label>
        </div>
      </div>
      <label>Gear material<select id="gmat"></select></label>
      <details><summary>Gear Material Overrides</summary>
        <p class="note">Empty = data sheet value.</p>
        <div class="row">
          <label><span class="tip" title="Stiffness (Young's modulus)">E</span><span class="lk"><input id="gE" type="text"><button type="button" class="lock" data-f="gE" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label><span class="tip" title="Allowed bending stress, 0.66 x yield">Bend limit</span><span class="lk"><input id="gB" type="text"><button type="button" class="lock" data-f="gB" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label><span class="tip" title="Allowed contact stress, 0.5 x tensile (pitting)">Surface limit</span><span class="lk"><input id="gC" type="text"><button type="button" class="lock" data-f="gC" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label><span class="tip" title="Hottest a tooth root may get: heat deflection temp, else glass transition">Heat limit, &deg;C</span><span class="lk"><input id="gH" type="text"><button type="button" class="lock" data-f="gH" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label><span class="tip" title="Thermal conductivity of the printed plastic">Conductivity, W/mK</span><span class="lk"><input id="gK" type="text"><button type="button" class="lock" data-f="gK" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        </div>
      </details>
      <label class="chk"><input id="tip" type="checkbox" checked> <span class="tip" title="On: tooth load at the tip (worst case). Off: mid-tooth, about 40% less bending stress.">Tip load</span></label>
      <label><span class="tip" title="Carrier pins and the sun 2 pin">Pin material</span><select id="pmat"></select></label>
      <details><summary>Pin Material Overrides</summary>
        <p class="note">Empty = data sheet value.</p>
        <div class="row">
          <label><span class="tip" title="Pin yield stress. Hardened dowels: far higher">Yield</span><span class="lk"><input id="pY" type="text"><button type="button" class="lock" data-f="pY" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
          <label><span class="tip" title="Thermal conductivity of the pin">Conductivity, W/mK</span><span class="lk"><input id="pK" type="text"><button type="button" class="lock" data-f="pK" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        </div>
      </details>
      <label><span class="tip" title="Carrier end plates. Metal pulls pin heat out">Carrier material</span><select id="cmat"></select></label>
      <details><summary>Carrier Material Overrides</summary>
        <p class="note">Empty = data sheet value.</p>
        <div class="row">
          <label><span class="tip" title="Thermal conductivity of the carrier plates">Conductivity, W/mK</span><span class="lk"><input id="cK" type="text"><button type="button" class="lock" data-f="cK" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
        </div>
      </details>
      <p class="note" id="sizemsg" hidden></p>
    </fieldset>
    <fieldset><legend>Design</legend>
      <div id="designerr" class="err" hidden></div>
      <div id="warn" class="warn" hidden><span id="warntxt"></span> <button id="warnbtn" type="button" class="go">Search</button></div>
      <div class="row">
        <label>Sun 1<input id="s1" type="number" min="3" step="1" value="8"></label>
        <label>P1<input id="p1" type="number" min="3" step="1" value="13"></label>
        <label>Sun 2<input id="s2" type="number" min="3" step="1" value="15"></label>
        <label>P2<input id="p2" type="number" min="3" step="1" value="24"></label>
      </div>
      <div class="row">
        <label>Planets<input id="n" type="number" min="2" max="12" step="1" value="3"></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Profile shift of sun 1, in modules. Ring 1, sun 2 and ring 2 follow so every mesh keeps one center distance">Shift S1</span><input id="xs1" type="text" value="0" inputmode="decimal"></label>
        <label><span class="tip" title="Profile shift of P1, in modules">Shift P1</span><input id="xp1" type="text" value="0" inputmode="decimal"></label>
        <label><span class="tip" title="Profile shift of P2, in modules">Shift P2</span><input id="xp2" type="text" value="0" inputmode="decimal"></label>
      </div>
      <label class="chk"><input id="xbest" type="checkbox" checked> <span class="tip" title="Picks shifts 0 to 1 for the best driven efficiency: no undercut, no pointed tips, contact ratio 1.1 or more, no gear past 2 modules. Off: type your own">Best shift</span></label>
      <label class="chk"><input id="sun2" type="checkbox" checked> <span class="tip" title="Ensure stage 2 has a sun gear">Sun 2</span></label>
      <div class="row">
        <label><span class="tip" title="Holds planets straight. Ends + pins: plates at both ends, a pin through each planet. Mid plate: one plate between stages. None: teeth hold them">Carrier</span><select id="carrier"><option value="pin" selected>Ends + pins</option><option value="mid">Mid plate</option><option value="none">None</option></select></label>
        <label><span class="tip" title="Pin diameter. Bore: +0.2 mm. Open lock = auto: smallest size meeting target SF">Pin, mm</span><span class="lk"><input id="pin" type="text" value="" inputmode="decimal"><button type="button" class="lock" data-f="pin" aria-pressed="false" aria-label="Auto" title="Auto">&#x1F513;</button></span></label>
      </div>
      <div class="row">
        <label><span class="tip" title="How each planet turns on its pin. Plain: plastic (or lining) on the pin. Needle: a drawn cup needle bearing in each stage, bought; the pin must be hardened steel">Planet bearing</span><select id="brg"><option value="plain" selected>Plain</option><option value="needle">Needle</option></select></label>
        <label><span class="tip" title="Needle bearing rating life target (L10, hours at this speed and load)">Life, h</span><input id="life" type="text" value="2000" inputmode="decimal"></label>
      </div>
      <div class="row">
        <label><span class="tip" title="Metal tube in each planet bore. Spreads pin heat and load. Not used with needle bearings">Lining</span><select id="lin"></select></label>
        <label><span class="tip" title="Lining wall. Plastic hole: bore + 2x this">Lining, mm</span><input id="lint" type="text" value="0.5" inputmode="decimal"></label>
      </div>
    </fieldset>
    <fieldset id="drivefs"><legend>Drive</legend>
      <div class="row">
        <label>Input<select id="min"></select></label>
        <label>Fixed<select id="mfix"></select></label>
        <label>Output<select id="mout"></select></label>
      </div>
      <div id="driveerr" class="err" hidden></div>
    </fieldset>
  </aside>
</main>

<section class="band"><div class="lower">
  <div>
    <h2>Checks</h2>
    <ul class="checks" id="checks"></ul>
    <p class="note" style="margin-top:10px">20&deg; involutes, profile shifted. Undercut not drawn. Red gear = failed check.</p>
  </div>
  <div>
    <h2>Strength</h2>
    <ul class="checks" id="strength"></ul>
    <p class="note" style="margin-top:10px">SF = limit / stress. Bar = % of limit used; black tick = target. Red: SF &lt; 1, yellow: &lt; 1.5. Bending: Lewis. Surface: Hertz. Wall: ring bending + twist.<br>Screws: ring 2 stuck, smallest metric size (steel 8.8) past target SF in shear and plastic bearing.<br>Needle bearings: Koyo HK ratings, life ISO 281 (L10), friction 0.003.<br>Not yet: impact, wear, screw pull-out, needle cup and lining press fit, oil churning, layer strength (print flat).</p>
  </div>
</div></section>
`;

const api = {css, html};
root.gbox = root.gbox || {};
root.gbox.splitRingMarkup = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
