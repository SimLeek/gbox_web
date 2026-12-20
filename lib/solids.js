/* three.js solids shared by every designer page: tubes, sectors, blocks, holed parts,
 * solids of revolution, pin lands, and a gear's outline as made. Moved out of
 * split_ring_page.js unchanged. Needs three.js loaded first (THREE). */
"use strict";
(function (root) {
const TAU = Math.PI * 2;
const MS = () => root.gbox.madeShape;
/* x: profile shift, ha: addendum (both in modules). Ring: x moves its teeth outward.
 * Drawn as made (lib/made_shape.js): printed tips rounded, milled roots filled.
 * make: {method, tool}; bl: backlash, mm */
function gearOutlinePts(z, m, internal, x, ha, make, bl) {
  const g = MS().gear(z, m, internal, x || 0, ha === undefined ? 1 : ha, make.method, make.tool, bl || 0);
  return MS().outline(g, g.trim ? 12 : 7);
}
function tube(rIn, rOut, z0, z1, mat) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, rOut, 0, TAU, false);
  if (rIn > 0) { const h = new THREE.Path(); h.absarc(0, 0, rIn, 0, TAU, true); sh.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 96});
  g.translate(0, 0, z0); return new THREE.Mesh(g, mat);
}
function sector(a0, span, rIn, rOut, z0, z1, mat) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, rOut, a0, a0 + span, false); sh.absarc(0, 0, rIn, a0 + span, a0, true);
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 48});
  g.translate(0, 0, z0); return new THREE.Mesh(g, mat);
}
function block(t, r0, r1, w, z0, z1, mat) {
  const g = new THREE.BoxGeometry(r1 - r0, w, z1 - z0); g.translate((r0 + r1) / 2, 0, (z0 + z1) / 2);
  const m = new THREE.Mesh(g, mat); m.rotation.z = t; return m;
}
/* tube with round holes (x, y, r) through it */
function holedTube(rIn, rOut, z0, z1, mat, holes) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, rOut, 0, TAU, false);
  const h = new THREE.Path(); h.absarc(0, 0, rIn, 0, TAU, true); sh.holes.push(h);
  for (const o of holes) { const p = new THREE.Path(); p.absarc(o.x, o.y, o.r, 0, TAU, true); sh.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 96});
  g.translate(0, 0, z0); return new THREE.Mesh(g, mat);
}
/* box like block(), with a round hole of radius hr at radius rc (none when hr is 0) */
function holedBlock(t, r0, r1, w, z0, z1, mat, rc, hr) {
  const sh = new THREE.Shape();
  sh.moveTo(r0, -w / 2); sh.lineTo(r1, -w / 2); sh.lineTo(r1, w / 2); sh.lineTo(r0, w / 2); sh.lineTo(r0, -w / 2);
  if (hr > 0) { const h = new THREE.Path(); h.absarc(rc, 0, hr, 0, TAU, true); sh.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(sh, {depth: z1 - z0, bevelEnabled: false, curveSegments: 32});
  g.translate(0, 0, z0); const m = new THREE.Mesh(g, mat); m.rotation.z = t; return m;
}
/* solid of revolution about z from a closed (r, z) outline, either winding */
function lathe(rz, mat, x, y) {
  let area = 0;
  for (let i = 0; i < rz.length; i++) { const [a, b] = rz[i], [c, d] = rz[(i + 1) % rz.length]; area += a * d - c * b; }
  const pts = (area > 0 ? rz : rz.slice().reverse()).map(([r, z]) => new THREE.Vector2(r, z));
  pts.push(pts[0].clone());
  const g = new THREE.LatheGeometry(pts, 48); g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set(x || 0, y || 0, 0); return m;
}
/* Beveled land round a pin hole on a face at z = zFace, standing `up` mm off it (up < 0:
 * downward): flat from the hole (radius rh) out to rl, then a 45 degree bevel down to the
 * face, and 0.01 mm into the part behind it so no faces coincide. */
function land(rh, rl, up, zFace, mat, x, y) {
  const s = Math.sign(up), b = Math.abs(up), back = zFace - s * 0.01;
  return lathe([[rh, back], [rl + b, back], [rl + b, zFace], [rl, zFace + up], [rh, zFace + up]], mat, x, y);
}
const api = {gearOutlinePts, tube, sector, block, holedTube, holedBlock, lathe, land};
root.gbox = root.gbox || {};
root.gbox.solids = api;
if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
