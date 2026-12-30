/* Planetary only: the planetary designer's markup (its own fields: one stage, sun, planet
 * and ring teeth, three members). Its style is lib/designer_style.js, the same as the
 * split ring's; the boxes and their names follow the split ring designer's.
 * planetary_page.js puts both in a shadow root. */
"use strict";
(function (root) {
const lock = (f, on) => '<button type="button" class="lock" data-f="' + f + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + (on ? "Locked" : "Auto") + '" title="' + (on ? "Locked" : "Auto") + '">' + (on ? "&#x1F512;" : "&#x1F513;") + "</button>";
const field = (id, label, tip, value, lk) => '<label><span class="tip" title="' + tip + '">' + label + "</span>" +
  (lk === undefined ? '<input id="' + id + '" type="text" value="' + value + '" inputmode="decimal">' : '<span class="lk"><input id="' + id + '" type="text" value="' + value + '" inputmode="decimal">' + lock(id, lk) + "</span>") + "</label>";
const html = `<div id="pageerr" class="err" hidden></div>
<div id="busy" class="busy" role="progressbar" aria-valuemin="0" aria-valuemax="100" hidden><i></i><span></span></div>
<header class="band"><div class="wrap">
  <div>
    <h1>Planetary gearbox</h1>
    <p class="sub">Drag to orbit, scroll to zoom.</p>
  </div>
  <div class="slab" title="Input turns : output turns"><b id="bigratio">4 : 1</b></div>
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
      <label><span class="tip" title="Input turns : seconds">Input speed, turns : s</span><input id="spd" type="text" value="0.5" inputmode="decimal"></label>
      <label><span class="tip" title="Ring and base">See-through</span> <input id="fade" type="range" min="0" max="1" step="0.05" value="0.35"></label>
      <label>Pull apart <input id="expl" type="range" min="0" max="1" step="0.05" value="0"></label>
      <div id="showparts" class="chips" aria-label="Show parts"></div>
    </div>
    <fieldset id="holefs" style="margin-top:12px"><legend>Holes and STL</legend>
      <div id="holeerr" class="err" hidden></div>
      <p id="holenote" class="note" hidden></p>
      <div class="hrow"><button id="stl" type="button" class="go" title="One STL file per part, as made, assembled at angle 0, in mm. Bought screws and needle bearings left out">&#x2B07; Download STL</button><span id="stlmsg" class="note"></span></div>
      <div id="stlerr" class="err" hidden></div>
      <div class="hgrid">
        <span></span><b class="tip" title="Ring ears: up through the base into the ring">Ears (ring)</b><b class="tip" title="Bolt the load to the carrier hub's face">Output (carrier)</b>
        <span class="tip" title="Metric screw size. Auto: the smallest that fits and reaches the target SF">Screw</span><select id="escr" aria-label="Ear screws"></select><select id="oscr" aria-label="Output screws"></select>
        <span class="tip" title="Brass heat-set inserts in place of tapped holes. Prints only">Inserts</span><input id="eins" type="checkbox" aria-label="Heat-set inserts in the ears"><input id="oins" type="checkbox" aria-label="Heat-set inserts in the hub">
      </div>
      <div class="row">
        <label><span class="tip" title="Shape of the motor shaft and its hole in the sun. Auto: the first profile whose smallest standard size reaches the target SF">Shaft profile</span><span class="lk"><select id="shp"></select>${lock("shp", false)}</span></label>
        ${field("shs", "Shaft size, mm", "Shaft diameter; across flats for hex and square. Auto: smallest standard size reaching the target SF", "", false)}
      </div>
      <p class="note" id="housemsg">Housing: sun in, ring held, carrier out. Other drives: numbers only for now.</p>
    </fieldset>
  </div>
  <aside>
    <fieldset><legend>Find by ratio</legend>
      <div id="searcherr" class="err" hidden></div>
      <form id="sform" class="search">
        <label><span class="tip" title="Input turns : output turns. Start with - for backwards only">Target</span><input id="tgt" type="text" value="4" inputmode="decimal"></label>
        <label>Planets<select id="sn"><option value="2">2</option><option value="3" selected>3</option><option value="4">4</option><option value="5">5</option><option value="6">6</option></select></label>
        <label><span class="tip" title="Round body across the ring; the ears stick out past it. Results that cannot fit at the module the nozzle or bit makes are left out, and the sizing stays within it. Empty = no limit">Max diameter, mm</span><input id="dmax" type="text" value="" inputmode="decimal"></label>
        <label><span class="tip" title="Fewest teeth on a sun or planet">Teeth from</span><input id="lo" type="number" min="3" step="1" value="9"></label>
        <label><span class="tip" title="Most teeth on a sun or planet">Teeth to</span><input id="hi" type="number" min="3" step="1" value="40"></label>
        <label>Sun =<input id="fs" type="number" min="3" step="1" placeholder="any"></label>
        <label><span class="tip" title="How many closest designs to list">Show</span><input id="cnt" type="number" min="1" max="200" step="1" value="10"></label>
        <label class="chk"><input id="neg" type="checkbox"><span class="tip" title="Also list outputs that turn backwards">Negatives OK</span></label>
        <div class="hold"><span class="tip" title="Parts the housing can hold still">Can hold</span><label class="chk"><input id="hs" type="checkbox">Sun</label><label class="chk"><input id="hr" type="checkbox" checked>Ring</label><label class="chk"><input id="hc" type="checkbox">Carrier</label></div>
        <label class="wt"><span class="tip" title="Left: closest ratio. Right: best eff% within 2%; eff% within 0.5% of the best count the same, so the smaller box wins. Between: ranks by (1 - w) x % off + w x % lost">Rank by</span><span class="wtrow">Ratio<input id="wt" type="range" min="0" max="1" step="0.05" value="0.2">Eff</span></label>
        <button class="go" type="submit">Search</button>
      </form>
      <div id="msg" class="note"></div>
      <label class="wide"><span class="tip" title="Ratio, error, teeth sun-planet-ring, drive in/fixed/out, efficiency at the best shift, and the smallest body the nozzle or bit makes (sizing may need more)">Results</span><select id="res"></select></label>
    </fieldset>
    <fieldset><legend>Size and strength</legend>
      <div id="sizeerr" class="err" hidden></div>
      <div class="row">
        ${field("tin", "Input torque", "Torque into the input", "", false)}
        ${field("tout", "Output torque", "Torque the load needs at the output", "5 Nm", true)}
      </div>
      <div class="row">
        ${field("m", "Module", "Tooth size (pitch diameter / teeth). Auto: smallest passing the target SF", "1 mm", false)}
        ${field("h", "Face width", "Gear thickness", "8 mm", true)}
      </div>
      <div class="row">
        ${field("t", "Wall", "Ring thickness beyond the tooth roots. Auto: thinnest passing the target SF", "3 mm", false)}
        ${field("tsf", "Target SF", "Safety factor = limit / stress. 1.5 = 50% margin", "1.5")}
        ${field("ks", "Load sharing, x", "Worst planet's load vs an even share. 1 = even", "1")}
      </div>
      <div class="row">
        <label><span class="tip" title="Print: the nozzle rounds tooth tips. CNC: the end mill fills tooth roots">Made by</span><select id="make"><option value="print" selected>Print</option><option value="cnc">CNC</option><option value="print+cnc">Print, then CNC</option></select></label>
        ${field("tool", "Nozzle/bit, mm", "Nozzle (print) or end mill (CNC). Sets the smallest module", "0.4")}
      </div>
      <div class="row">
        ${field("rpm", "Motor speed", "Input shaft speed under load. 0 = off", "1000 rpm")}
        ${field("mu", "Friction, &mu;", "Tooth sliding friction. Dry plastic: 0.28 to 0.40. Oiled: about 0.04", "0.04")}
        <label class="chk"><input id="oil" type="checkbox" checked> <span class="tip" title="Sets friction: dry 0.3, oiled 0.04">Oiled</span></label>
      </div>
      <div class="row">
        ${field("ol", "Oil bath, %", "Oil depth / ring bore, axis level. 0 = oil film only", "0")}
        ${field("ov", "Oil, cSt", "Oil viscosity, hot", "32")}
        ${field("amb", "Ambient, &deg;C", "Air around the gears", "25")}
        ${field("hcool", "Housing cooling, W/m&sup2;K", "Still air: about 10. 0 = open gears", "10")}
      </div>
      <label>Gear material<select id="gmat"></select></label>
      <label class="chk"><input id="tip" type="checkbox" checked> <span class="tip" title="On: tooth load at the tip (worst case)">Tip load</span></label>
      <label><span class="tip" title="Carrier pins">Pin material</span><select id="pmat"></select></label>
      <p class="note" id="sizemsg" hidden></p>
    </fieldset>
    <fieldset><legend>Design</legend>
      <div id="designerr" class="err" hidden></div>
      <div class="row">
        <label>Sun<input id="s" type="number" min="3" step="1" value="12"></label>
        <label>Planet<input id="p" type="number" min="3" step="1" value="12"></label>
        <label><span class="tip" title="Sun + 2 x planet">Ring</span><input id="r" type="text" value="36" disabled></label>
        <label>Planets<input id="n" type="number" min="2" max="12" step="1" value="3"></label>
      </div>
      <div class="row">
        ${field("xs", "Shift sun", "Profile shift of the sun, in modules. The ring follows", "0")}
        ${field("xp", "Shift planet", "Profile shift of the planet, in modules", "0")}
      </div>
      <label class="chk"><input id="xbest" type="checkbox" checked> <span class="tip" title="Picks shifts 0 to 1 for the best driven efficiency with no undercut, pointed tips or low contact ratio. Off: type your own">Best shift</span></label>
      <div class="row">
        <label><span class="tip" title="Two plates, a pin through each planet. The only carrier for one stage">Carrier</span><select id="carrier" disabled><option value="pin" selected>Two plates + pins</option></select></label>
        ${field("pin", "Pin, mm", "Pin diameter. Bore: +0.2 mm. Auto: smallest size meeting target SF", "", false)}
      </div>
      <div class="row">
        <label><span class="tip" title="Plain: the planet turns on its pin. Needle: a bought needle cup in each planet; hardened pin">Planet bearing</span><select id="brg"><option value="plain" selected>Plain</option><option value="needle">Needle</option></select></label>
        ${field("life", "Life, h", "Needle bearing rating life target", "2000")}
      </div>
    </fieldset>
    <fieldset id="drivefs"><legend>Drive</legend>
      <div class="row">
        <label>Input<select id="min"></select></label>
        <label>Fixed<select id="mfix"></select></label>
        <label>Output<select id="mout"></select></label>
      </div>
      <div id="driveerr" class="err" hidden></div>
      <p class="note">The output can be the ring or the carrier. The housing and parts are for sun in, ring held, carrier out for now; more drives come later.</p>
    </fieldset>
  </aside>
</main>
<section class="band"><div class="lower">
  <div>
    <h2>Checks</h2>
    <ul class="checks" id="checks"></ul>
    <p class="note" style="margin-top:10px">20&deg; involutes, profile shifted.</p>
  </div>
  <div>
    <h2>Strength</h2>
    <ul class="checks" id="strength"></ul>
    <p class="note" style="margin-top:10px">SF = limit / stress. Bar = % of limit used; black tick = target. Red: SF &lt; 1, yellow: &lt; 1.5. Bending: Lewis. Surface: Hertz. Wall: ring bending + twist.</p>
  </div>
</div></section>
`;
const css = (root.gbox && root.gbox.designerStyle ? root.gbox.designerStyle : require("../lib/designer_style.js")).css;
const api = {css, html};
root.gbox = root.gbox || {};
root.gbox.planetaryMarkup = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
