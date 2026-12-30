/* Bevel only: the bevel designer's markup (its own fields: shaft angle, pair or box, input
 * and output teeth, shafts in and out, pulley, output sleeve). Its style is lib/designer_style.js, as the other
 * designers'; the boxes follow theirs. bevel_page.js puts both in a shadow root. */
"use strict";
(function (root) {
const lock = (f, on) => '<button type="button" class="lock" data-f="' + f + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + (on ? "Locked" : "Auto") + '" title="' + (on ? "Locked" : "Auto") + '">' + (on ? "&#x1F512;" : "&#x1F513;") + "</button>";
const field = (id, label, tip, value, lk) => '<label><span class="tip" title="' + tip + '">' + label + "</span>" +
  (lk === undefined ? '<input id="' + id + '" type="text" value="' + value + '" inputmode="decimal">' : '<span class="lk"><input id="' + id + '" type="text" value="' + value + '" inputmode="decimal">' + lock(id, lk) + "</span>") + "</label>";
const shaftRow = (k, name, tip) => `<div class="row">
        <label><span class="tip" title="${tip}">${name} shaft</span><span class="lk"><select id="shp${k}"></select>${lock("shp" + k, false)}</span></label>
        ${field("shs" + k, "Size, mm", "Diameter; across flats for hex and square. Auto: smallest standard size holding at the target SF", "", false)}
        ${field("shl" + k, "Out, mm", "Shaft past its hub's end", "10")}
      </div>`;
const html = `<div id="pageerr" class="err" hidden></div>
<div id="busy" class="busy" role="progressbar" aria-valuemin="0" aria-valuemax="100" hidden><i></i><span></span></div>
<header class="band"><div class="wrap">
  <div>
    <h1>Bevel gears</h1>
    <p class="sub">Drag to orbit, scroll to zoom.</p>
  </div>
  <div class="slab" title="Input turns : output turns"><b id="bigratio">2 : 1</b></div>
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
      <label><span class="tip" title="Housing">See-through</span> <input id="fade" type="range" min="0" max="1" step="0.05" value="0.35"></label>
      <label>Pull apart <input id="expl" type="range" min="0" max="1" step="0.05" value="0"></label>
      <div id="showparts" class="chips" aria-label="Show parts"></div>
    </div>
    <fieldset id="holefs" style="margin-top:12px"><legend>Box, shafts and STL</legend>
      <div id="holeerr" class="err" hidden></div>
      <p id="holenote" class="note" hidden></p>
      <div class="hrow"><button id="stl" type="button" class="go" title="One STL file per part, as made, assembled at angle 0, in mm. Bought screws left out">&#x2B07; Download STL</button><span id="stlmsg" class="note"></span></div>
      <div id="stlerr" class="err" hidden></div>
      <div class="row">
        <label><span class="tip" title="One per corner, down through the walls, centred on the split: half in each half. Auto: M2 and up, the smallest that holds at the target SF">Box screws</span><select id="scr" aria-label="Box screws"></select></label>
        ${field("drv", "Driver &#x2300;, mm", "Hole from the top face down to the screw head, for the head and the screwdriver. The walls thicken to fit it. Auto: head + 1 mm", "", false)}
        <label class="chk"><input id="ins" type="checkbox"> <span class="tip" title="Brass heat-set inserts in the bottom half. Prints only">Inserts</span></label>
      </div>
      ${shaftRow("i", "In", "Input shaft and its hole in the input gear's hub. Auto: the first profile whose standard size holds at the target SF")}
      ${shaftRow("o", "Out", "Output shaft and its hole in the output gear's hub")}
      <div class="row">
        <label class="chk"><input id="pul" type="checkbox"> <span class="tip" title="Wire wraps the output shaft, which runs on across the box in a walled room. Guard walls keep the wire off the gears">Pulley</span></label>
        <span id="pulf"><label class="chk"><input id="pfar" type="checkbox" checked> <span class="tip" title="Far end of the shaft in a bearing: idler d's hub (box) or a boss in the far wall (pair). Off: the output hub holds it alone">Far bearing</span></label></span>
      </div>
      <div id="pulrow" class="row">
        ${field("pwd", "Wire &#x2300;, mm", "Pulley wire. Pull = output torque / (shaft radius + wire / 2)", "1")}
        <label class="chk"><input id="pot" type="checkbox" checked> Top</label>
        <label class="chk"><input id="pob" type="checkbox"> Bottom</label>
        <span id="pofl"><label class="chk"><input id="pof" type="checkbox"> <span class="tip" title="Wall opposite the input. Pair only">Front</span></label></span>
        <label class="chk"><input id="ptie" type="checkbox" checked> <span class="tip" title="Hole across the shaft at the room's middle, wire + 0.4 mm, for tying the wire. On: cut in the shaft (3D, STL). Off: plain shaft, drill it. Bending counts it either way">Tie hole</span></label>
      </div>
    </fieldset>
  </div>
  <aside>
    <fieldset><legend>Layout</legend>
      <div id="layerr" class="err" hidden></div>
      <div class="row">
        ${field("sa", "Shaft angle, deg", "Angle between the input and output shafts. 10 to 170", "90")}
        <label><span class="tip" title="Pair: input and output. Box: two idlers on the other two sides, like a car differential; about half the load per mesh, side loads cancel. 90 deg only">Gears</span><select id="lay"><option value="pair" selected>Pair</option><option value="box">Box (4)</option></select></label>
      </div>
    </fieldset>
    <fieldset><legend>Find by ratio</legend>
      <div id="searcherr" class="err" hidden></div>
      <form id="sform" class="search">
        <label><span class="tip" title="Input turns : output turns">Target</span><input id="tgt" type="text" value="2" inputmode="decimal"></label>
        ${field("dmi", "Max in &#x2300;, mm", "Input gear across its outer tips. Unlocked: the max out value when that one is locked. Empty: no limit", "", false)}
        ${field("dmo", "Max out &#x2300;, mm", "Output gear across its outer tips. Unlocked: the max in value when that one is locked. Empty: no limit", "", false)}
        <label><span class="tip" title="Fewest teeth on a gear">Teeth from</span><input id="lo" type="number" min="5" step="1" value="10"></label>
        <label><span class="tip" title="Most teeth on a gear">Teeth to</span><input id="hi" type="number" min="5" step="1" value="60"></label>
        <label>Input =<input id="fs" type="number" min="5" step="1" placeholder="any"></label>
        <label><span class="tip" title="How many closest designs to list">Show</span><input id="cnt" type="number" min="1" max="200" step="1" value="10"></label>
        <label class="wt"><span class="tip" title="Left: closest ratio. Right: best eff% within 2%; eff% within 0.5% of the best count the same. Between: ranks by (1 - w) x % off + w x % lost">Rank by</span><span class="wtrow">Ratio<input id="wt" type="range" min="0" max="1" step="0.05" value="0.2">Eff</span></label>
        <button class="go" type="submit">Search</button>
      </form>
      <div id="msg" class="note"></div>
      <label class="wide"><span class="tip" title="Ratio, error, teeth in-out, mesh efficiency at the best shift, and the gears' outer diameters at the module the nozzle or bit makes (sizing may need more)">Results</span><select id="res"></select></label>
    </fieldset>
    <fieldset><legend>Size and strength</legend>
      <div id="sizeerr" class="err" hidden></div>
      <div class="row">
        ${field("tin", "Input torque", "Torque into the input shaft", "", false)}
        ${field("tout", "Output torque", "Torque the load needs at the output shaft", "1 Nm", true)}
      </div>
      <div class="row">
        ${field("m", "Module, outer", "Tooth size at the outer end (pitch diameter / teeth). Auto: smallest passing the target SF", "1 mm", false)}
        ${field("h", "Face width", "Tooth length along the cone; up to cone distance / 3. Auto: searched from 1/5 to 1/3 of it, no fixed steps", "6 mm", false)}
      </div>
      <div class="row">
        ${field("t", "Wall", "Box wall. Auto: 1.5 modules (1.2 to 3 mm), thicker where the screws and their driver holes need it", "2 mm", false)}
        ${field("tsf", "Target SF", "Safety factor = limit / stress. 1.5 = 50% margin", "1.5")}
        <span id="ksbox">${field("ks", "Load sharing, x", "Box: the busier path's load vs an even half. 1 = even, 2 = one path takes it all. Auto: from the meshes' and sleeve's give and the loop error. The direct path (1 mesh) is stiffer than the long way round (3)", "", false)}${field("kse", "Loop error, mm", "Box: error round the four meshes, so one path closes first. Auto: 0.05 mm printed, 0.01 mm milled", "", false)}</span>
      </div>
      <div class="row">
        <label><span class="tip" title="Print: the nozzle rounds tooth tips. CNC: the end mill fills tooth roots">Made by</span><select id="make"><option value="print" selected>Print</option><option value="cnc">CNC</option><option value="print+cnc">Print, then CNC</option></select></label>
        ${field("tool", "Nozzle/bit, mm", "Nozzle (print) or end mill (CNC). Sets the smallest module, at the inner end", "0.4")}
      </div>
      <div class="row">
        ${field("rpm", "Motor speed", "Input shaft speed under load. 0 = off", "1000 rpm")}
        ${field("mu", "Friction, &mu;", "Teeth and hub bearings. Dry plastic: 0.28 to 0.40. Oiled: about 0.04", "0.04")}
        <label class="chk"><input id="oil" type="checkbox" checked> <span class="tip" title="Sets friction: dry 0.3, oiled 0.04">Oiled</span></label>
      </div>
      <div class="row">
        ${field("amb", "Ambient, &deg;C", "Air around the box", "25")}
        ${field("hcool", "Box cooling, W/m&sup2;K", "Still air: about 10. 0 = open gears", "10")}
      </div>
      <label>Material<select id="gmat"></select></label>
      <label class="chk"><input id="tip" type="checkbox" checked> <span class="tip" title="On: tooth load at the tip (worst case)">Tip load</span></label>
    </fieldset>
    <fieldset><legend>Output sleeve</legend>
      <div id="slverr" class="err" hidden></div>
      <label class="chk"><input id="slv" type="checkbox"> <span class="tip" title="Elastomer shell on the output gear's teeth (the slow, high torque side), squeezed on both flanks: no play there, and the input's flank meets a soft layer. The output prints thinner by the shell">Sleeve</span></label>
      <div id="slvrow" hidden>
        <label>Material<select id="slvmat"></select></label>
        <div class="row">
          ${field("slvt", "Sleeve, mm", "Shell thickness on each flank. At least one nozzle line", "0.4")}
          ${field("slvp", "Preload, mm", "Squeeze on each flank when assembled. Auto: the least that keeps both flanks touching at the working torque", "", false)}
        </div>
        <div class="row">
          ${field("slvtol", "Print error, mm", "Pitch and profile error of your printed parts. The squeeze swings by this much", "0.05")}
          ${field("slvlip", "Lip, mm", "Shell runs on over the back face, this far down from the tooth roots, in a recess as deep as the shell, to hold it on. 0 = no lip (glue or print it on). At least 2 x the shell", "2")}
        </div>
      </div>
    </fieldset>
    <fieldset><legend>Teeth</legend>
      <div id="designerr" class="err" hidden></div>
      <div class="row">
        <label>Input<input id="zi" type="number" min="5" step="1" value="16"></label>
        <label>Output<input id="zo" type="number" min="5" step="1" value="32"></label>
      </div>
      <div class="row">
        ${field("xs", "Shift in", "Profile shift of the input gear, in modules. The output's is the opposite", "0")}
        <label><span class="tip" title="Minus the input's: a bevel pair keeps its 20 deg angle">Shift out</span><input id="xo" type="text" value="0" disabled></label>
      </div>
      <label class="chk"><input id="xbest" type="checkbox" checked> <span class="tip" title="Picks the input shift, 0 to 1, for the best efficiency with no undercut, pointed tips or low contact ratio. Off: type your own">Best shift</span></label>
    </fieldset>
  </aside>
</main>
<section class="band"><div class="lower">
  <div>
    <h2>Checks</h2>
    <ul class="checks" id="checks"></ul>
    <p class="note" style="margin-top:10px">Straight bevel, 20&deg;, rated on its virtual spur gears at mid face.</p>
  </div>
  <div>
    <h2>Strength</h2>
    <ul class="checks" id="strength"></ul>
    <p class="note" style="margin-top:10px">SF = limit / stress. Bar = % of limit used; black tick = target. Red: SF &lt; 1, yellow: &lt; 1.5. Bending: Lewis. Surface: Hertz. Hubs: plain bearings in the box.</p>
  </div>
</div></section>
`;
const css = (root.gbox && root.gbox.designerStyle ? root.gbox.designerStyle : require("../lib/designer_style.js")).css;
const api = {css, html};
root.gbox = root.gbox || {};
root.gbox.bevelMarkup = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
