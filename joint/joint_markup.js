/* Joint only: the oval joint designer's markup (the oval, its motion, the pull lines
 * and flex ties). Its style is lib/designer_style.js, as the gearbox designers', plus the
 * two lists' rows. joint_page.js puts both in a shadow root and draws the list rows. */
"use strict";
(function (root) {
const lock = (f, on) => '<button type="button" class="lock" data-f="' + f + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + (on ? "Locked" : "Auto") + '" title="' + (on ? "Locked" : "Auto") + '">' + (on ? "&#x1F512;" : "&#x1F513;") + "</button>";
/* every input is lockable: unlocked, it is auto or its default and isn't kept; set, it locks */
const field = (id, label, tip, value) => '<label><span class="tip" title="' + tip + '">' + label + "</span>" +
  '<span class="lk"><input id="' + id + '" type="text" value="' + value + '" inputmode="decimal">' + lock(id, false) + "</span></label>";
const pick = (id, label, tip, inner) => "<label>" + (tip ? '<span class="tip" title="' + tip + '">' + label + "</span>" : label) + '<span class="lk"><select id="' + id + '" aria-label="' + label + '">' + (inner || "") + "</select>" + lock(id, false) + "</span></label>";
const check = (id, label, tip, on) => '<label class="chk' + (tip ? ' tip" title="' + tip : "") + '"><input id="' + id + '" type="checkbox"' + (on ? " checked" : "") + "> " + label + " " + lock(id, false) + "</label>";
const html = `<div id="pageerr" class="err" hidden></div>
<div id="busy" class="busy" role="progressbar" aria-valuemin="0" aria-valuemax="100" hidden><i></i><span></span></div>
<header class="band"><div class="wrap">
  <div>
    <h1>Oval joint</h1>
    <p class="sub">Drag to orbit, scroll to zoom.</p>
  </div>
  <div class="slab" title="Most torque the lines give at centre, flex"><b id="bigt">-</b><span>flex torque</span></div>
</div></header>
<main class="band" style="padding-block:0">
  <div>
    <div id="view"><div id="loading">Loading the 3D view</div><div id="hud"></div></div>
    <div class="btns" style="margin-top:10px">
      <button id="play" class="go" type="button">Play</button>
      <button id="reset" type="button">Centre</button>
    </div>
    <div class="vctl">
      <label>Flex, deg <input id="vflex" type="range" min="-90" max="90" step="0.5" value="0"></label>
      <label>Side, deg <input id="vside" type="range" min="-90" max="90" step="0.5" value="0"></label>
      <label><span class="tip" title="Socket, cap and sleeve">See-through</span> <input id="fade" type="range" min="0" max="1" step="0.05" value="0.35"></label>
      <label>Pull apart <input id="expl" type="range" min="0" max="1" step="0.05" value="0"></label>
      <div id="showparts" class="chips" aria-label="Show parts"></div>
    </div>
    <fieldset style="margin-top:12px"><legend>Files</legend>
      <div class="hrow"><button id="stl" type="button" class="go" title="One STL and one STEP file per part, as made, at rest, in mm. The sleeve's straps are joined to it. Lines, cords and screws left out">&#x2B07; Download STL + STEP</button><span id="stlmsg" class="note"></span></div>
      <div id="stlerr" class="err" hidden></div>
      <p class="note">TODO: the motor and its pulley, screwed to the socket's tube, set each line's pull and speed.</p>
    </fieldset>
  </div>
  <aside>
    <fieldset><legend>Oval</legend>
      <div id="shapeerr" class="err" hidden></div>
      <div class="row">
        ${field("wd", "Width", "The limb's tube across its long axis (x). Flex turns about it", "36 mm")}
        ${field("dp", "Depth", "The tube across its short axis (y). Side turns about it", "26 mm")}
        ${field("end", "End", "The oval end (head and socket) over the tube. Auto: 100 %, or bigger where the push needs it, as bones bulge at their ends", "")}
        ${field("bev", "Bevel", "Where the end starts to round over to the tube: this far from the dome's base on the head and from the rim on the socket. Auto: at the dome's base, or as far up as keeps the lines' pull within 10 % of a full-width head; on the socket as near the rim as its cup wall allows. A sleeve clamps on it, on flat seats", "")}
      </div>
      <div class="row">
        ${field("dm", "Dome", "Height of the head's half oval. Auto: half the depth, so flex runs on a circle and side lifts the head to centre it", "")}
        ${field("t", "Wall", "Tube wall. Auto: the thinnest that holds the lines' squeeze and bend and fits the anchors cut into it", "")}
      </div>
      <div class="row">
        ${field("rim", "Rim", "Socket depth above the head's tip. Auto: the deepest the range clears, the head's tube never resting on it", "")}
        ${field("gap", "Gap", "Running clearance, head to socket or cap", "0.2 mm")}
      </div>
      <div class="row">
        ${pick("mat", "Material", "Head and socket")}
        ${pick("make", "Made by", "", '<option value="print" selected>Print</option><option value="cnc">CNC</option>')}
        ${field("tool", "Nozzle/bit, mm", "Sets the thinnest wall", "0.4")}
      </div>
    </fieldset>
    <fieldset><legend>Motion</legend>
      <div id="motionerr" class="err" hidden></div>
      <div class="row">
        ${field("rf", "Flex &plusmn;", "Usable flex, each way (about the long axis)", "60 deg")}
        ${field("rs", "Side &plusmn;", "Usable side turn, each way. Between the two, the range is an ellipse", "25 deg")}
      </div>
      <div class="row">
        ${pick("cap", "Cap", "A liner in the socket the head runs on. The socket grows by it")}
        ${field("capt", "Cap", "Cap thickness", "1 mm")}
      </div>
      <div class="row">
        ${field("mu", "Friction, &mu;", "Head on socket or cap. Auto: from the cap and oil; dry plastic 0.3, dry PTFE 0.10, oiled 0.04", "0.04")}
        ${check("oil", "Oiled", "", true)}
        ${field("tsf", "Target SF", "Safety factor = limit / stress. 1.5 = 50% margin", "1.5")}
      </div>
    </fieldset>
    <fieldset><legend>Loads</legend>
      <div id="loaderr" class="err" hidden></div>
      <div class="row">
        ${field("lpush", "Push", "Into the socket along the limb. Auto: a human wrist's at a hard grip, 1400 N at 37 x 28 mm, scaled by the tube's area", "")}
        ${field("lpull", "Pull", "Out of the socket along the limb. Auto: a one-arm dead hang, 785 N at 37 x 28 mm, scaled by the tube's area", "")}
      </div>
      <div class="row">
        ${field("tfu", "Torque: flex up", "The lines give this at centre turning flex up, on top of the ties and friction. Auto: a wrist's flexion, 12.2 N m at 37 x 28 mm (Delp 1996), scaled by size cubed", "")}
        ${field("tfd", "Flex down", "Turning flex down. Auto: a wrist's extension, 7.1 N m at 37 x 28 mm, scaled by size cubed", "")}
        ${field("tsu", "Side +", "Turning to the side (+). Auto: a wrist's radial pull, 11 N m at 37 x 28 mm, scaled by size cubed", "")}
        ${field("tsd", "Side -", "Turning to the side (-). Auto: a wrist's ulnar pull, 9.5 N m at 37 x 28 mm, scaled by size cubed", "")}
      </div>
      <div class="row">
        ${field("vfu", "Speed: flex up", "Your turn speed flexing up: auto line speeds meet it. 300 deg/s: a wrist in daily tasks", "300 deg/s")}
        ${field("vfd", "Flex down", "Flexing down. 300 deg/s: a wrist in daily tasks", "300 deg/s")}
        ${field("vsu", "Side +", "To the side (+). 102 deg/s: a wrist in daily tasks", "102 deg/s")}
        ${field("vsd", "Side -", "To the side (-). 102 deg/s: a wrist in daily tasks", "102 deg/s")}
      </div>
      <details><summary>Twist</summary>
        <div class="row">
          ${field("twm", "Twist &times; pull", "Auto twist = this x your pull x the oval's mean radius", "0.5")}
          ${field("tw", "Twist", "About the limb, with your push on. Auto: from the multiplier", "")}
        </div>
      </details>
    </fieldset>
  </aside>
</main>
<!-- the lists: the whole page wide, for their many boxes -->
<section class="band lists">
    <fieldset><legend>Pull lines</legend>
      <div id="lnerr" class="err" hidden></div>
      <div class="row">
        ${field("ld", "Line &#x2300;", "Line diameter; holes are 0.4 mm over. Auto: braided UHMWPE for the strongest line's pull at your SF, about 1000 MPa on its nominal size (an estimate)", "")}
        ${field("lb", "Line break", "Your line's rated break, for its SF (15 kg braid ~ 147 N). Auto: estimated for an auto line, else not checked", "")}
      </div>
      <div class="lhead"><span title="Round the limb from the long axis. The line runs on the head's side there, so the oval's radius is its arm">Angle</span><span title="Up the head from the dome's base to the anchor. Empty: auto, just past the ties">Dist</span><span>Pull</span><span>Speed</span><span title="Cut into the head. Tie-in: a U the line goes through and is tied. Screw: tapped, the line wrapped under its head, flush in a counterbore. Unlocked: tie-in">Anchor</span><span title="Tie-in: its loop across, hole centre to hole centre. Screw: its size. Auto: the smallest that holds the line at your SF">Size</span><span></span></div>
      <div id="lines" class="list"></div>
      <button id="lnadd" type="button">+ Line</button> <button id="lnfix" type="button" title="Add lines where a way has none; with none missing, unlock the lines' pull and diameter so they size themselves" hidden>Fix</button>
    </fieldset>
    <fieldset id="holdset"><legend>Flex ties</legend>
      <div id="tieerr" class="err" hidden></div>
      <div class="row">
        ${pick("hold", "Hold", "Cords: one tie at each angle. Sleeve: one elastomer band over the joint, screwed to each part at each angle; it holds twist far better", '<option value="cords" selected>Cords</option><option value="sleeve">Sleeve</option>')}
        ${pick("tmat", "Material", "The cords' or the sleeve's material. Soft TPU, Pebax or silicone. Auto: Pebax for cords, the softest silicone for a sleeve")}
      </div>
      <div class="row cordonly">
        ${field("cd", "Cord &#x2300;", "Round cord, or a strip of the same area. Auto: 2 mm, or thicker to hold your pull", "")}
        ${field("st", "Stretch", "At rest, over its free length", "10 %")}
        ${check("cover", "Full cover", "A printed or cast cover over the ties all round. Lines must anchor past it, or they cross it", false)}
      </div>
      <div class="row sleeveonly">
        ${field("slt", "Thick", "The sleeve's wall. Auto: 1.5 mm, or thicker to hold your pull", "")}
        ${field("srl", "Lower r", "Where the sleeve leaves the socket's side as the joint turns: its bend radius. Auto: 3 mm, or less to fit the rim's edge", "")}
        ${field("sru", "Upper r", "Where it meets the head's side: its bend radius. Auto: 3 mm", "")}
        ${field("ssp", "Span", "Free sleeve, clamp to clamp, at rest. Auto: the shortest that stays under its limit, clears the hollow and lets the lines win", "")}
        ${field("sst", "Stretch", "At rest, over its free length. Auto: the least that keeps every side taut at the range\'s edge, so none folds out", "")}
      </div>
      <div class="row">
        ${field("tmod", "Modulus", "Auto: the material's", "")}
        ${field("tbrk", "Break", "Break stress. Auto: the material's", "")}
      </div>
      <div class="lhead tie"><span title="Cords: each tie's angle. Sleeve: each clamp screw's angle">Angle</span><span title="Cut into the socket's side and the head's side. Tie-in: a U, the cord tied or printed in place; a sleeve's, a strap of the sleeve printed in place through a flat U. Screw: the cord clamped under its flush head, or through the sleeve. Unlocked: tie-in for cords, screw for a sleeve">Anchor</span><span title="Tie-in: its loop across, hole centre to hole centre. Screw, or a sleeve's clamp: its size. Auto: the smallest that holds at your SF">Size</span><span class="cordcol" title="Free cord, socket anchor to head anchor, at rest. Empty: auto, the shortest that stays under its limit, clears the hollow and lets the lines win">Span</span><span></span></div>
      <div id="ties" class="list"></div>
      <button id="tieadd" type="button">+ Tie</button> <button id="tiefix" type="button" title="Add ties where a side has none; with none missing, unlock the spans and the cord or sleeve sizes so they size themselves" hidden>Fix</button>
    </fieldset>
</section>
<section class="band"><div class="lower">
  <div>
    <h2>Motion</h2>
    <ul class="checks" id="checks"></ul>
  </div>
  <div>
    <h2>Strength</h2>
    <ul class="checks" id="strength"></ul>
    <p class="note" style="margin-top:10px">SF = limit / stress. Bar = % of limit used; black tick = target. Red: SF &lt; 1, yellow: &lt; 1.5. Ties and sleeve are linear: an estimate for elastomers.</p>
  </div>
</div></section>
`;
const LIST_CSS = `
.lhead,.lrow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) repeat(2,minmax(0,1.2fr)) 44px;gap:4px;align-items:center}
.lhead{font-size:13px;color:var(--soft)}.lhead span{text-decoration:underline dotted;text-underline-offset:3px}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px}
#holdset.sleeve .cordonly,#holdset:not(.sleeve) .sleeveonly{display:none}
#holdset.sleeve .lrow.tie .spancell,#holdset.sleeve .cordcol{visibility:hidden}
.lhead.tie,.lrow.tie{grid-template-columns:minmax(0,1fr) repeat(2,minmax(0,1.2fr)) minmax(0,1fr) 44px}
.lrow input,.lrow select{padding:6px 4px;font-size:14px}
.lrow button{padding:0;font-size:20px;line-height:1}
.lrow .lk{grid-template-columns:minmax(0,1fr) auto;gap:1px}.lrow button.lock{min-width:24px;font-size:12px;padding:2px}
.lout{font-size:13px;color:var(--soft);margin:-2px 0 6px}
.list{display:grid;gap:2px}
.band.lists{display:grid;gap:12px;padding-block:12px 0}
.band.lists fieldset{margin:0}`;
const style = root.gbox && root.gbox.designerStyle ? root.gbox.designerStyle : require("../lib/designer_style.js");
const api = {css: style.css + LIST_CSS, html};
root.gbox = root.gbox || {};
root.gbox.jointMarkup = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
