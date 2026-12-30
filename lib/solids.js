/* Solids shared by every gearbox page: tubes, sectors, blocks, holed parts, solids of
 * revolution, pin lands, and a gear's outline as made. Each is a CAD piece (lib/cad.js)
 * drawn in a three.js mesh (lib/cad_view.js), so it exports as STEP. Needs three.js loaded
 * first (THREE). */
"use strict";
(function (root) {
const MS = () => root.gbox.madeShape;
/* x: profile shift, ha: addendum (both in modules). Ring: x moves its teeth outward.
 * Drawn as made (lib/made_shape.js): printed tips rounded, milled roots filled.
 * make: {method, tool}; bl: backlash, mm */
function gearOutlinePts(z, m, internal, x, ha, make, bl) {
  const g = MS().gear(z, m, internal, x || 0, ha === undefined ? 1 : ha, make.method, make.tool, bl || 0);
  return MS().outline(g, g.trim ? 12 : 7);
}
/* each a CAD piece (lib/cad_view.js mesh: empty until the page's flush builds it) */
const piece = (spec, mat) => root.gbox.cadView.mesh(spec, mat);
const circle = (r, x, y) => ({circle: r, x: x || 0, y: y || 0});
/* points along a circle's arc, radius r, from angle a0 to a1 */
const arc = (r, a0, a1, n) => Array.from({length: n + 1}, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [r * Math.cos(a), r * Math.sin(a)]; });
function tube(rIn, rOut, z0, z1, mat) {
  return piece({kind: "prism", outer: circle(rOut), holes: rIn > 0 ? [circle(rIn)] : [], z0, z1}, mat);
}
function sector(a0, span, rIn, rOut, z0, z1, mat) {
  return piece({kind: "prism", outer: arc(rOut, a0, a0 + span, 48).concat(arc(rIn, a0 + span, a0, 48)), holes: [], z0, z1}, mat);
}
const rectangle = (r0, r1, w) => [[r0, -w / 2], [r1, -w / 2], [r1, w / 2], [r0, w / 2]];
function block(t, r0, r1, w, z0, z1, mat) {
  const m = piece({kind: "prism", outer: rectangle(r0, r1, w), holes: [], z0, z1}, mat);
  m.rotation.z = t; return m;
}
/* tube with round holes (x, y, r) through it */
function holedTube(rIn, rOut, z0, z1, mat, holes) {
  return piece({kind: "prism", outer: circle(rOut), holes: [circle(rIn)].concat(holes.map(o => circle(o.r, o.x, o.y))), z0, z1}, mat);
}
/* box like block(), with a round hole of radius hr at radius rc (none when hr is 0) */
function holedBlock(t, r0, r1, w, z0, z1, mat, rc, hr) {
  const m = piece({kind: "prism", outer: rectangle(r0, r1, w), holes: hr > 0 ? [circle(hr, rc, 0)] : [], z0, z1}, mat);
  m.rotation.z = t; return m;
}
/* solid of revolution about z from a closed (r, z) outline, either winding, at (x, y) */
function lathe(rz, mat, x, y) {
  const m = piece({kind: "lathe", rz}, mat);
  m.position.set(x || 0, y || 0, 0); return m;
}
/* Beveled land round a pin hole on a face at z = zFace, standing `up` mm off it (up < 0:
 * downward): flat from the hole (radius rh) out to rl, then a 45 degree bevel down to the
 * face, and 0.01 mm into the part behind it so no faces coincide. */
function land(rh, rl, up, zFace, mat, x, y) {
  const s = Math.sign(up), b = Math.abs(up), back = zFace - s * 0.01;
  return lathe([[rh, back], [rl + b, back], [rl + b, zFace], [rl, zFace + up], [rh, zFace + up]], mat, x, y);
}
const api = {gearOutlinePts, circle, piece, tube, sector, block, holedTube, holedBlock, lathe, land};
root.gbox = root.gbox || {};
root.gbox.solids = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
