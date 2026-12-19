/* Print and CNC tools shared by every gearbox page: standard nozzle and end mill sizes, fine
 * tools (resin spots, EDM wires), how far under its limit a tool should stay, and the
 * smallest wall. Moved out of split_ring_calc.js unchanged. No DOM. */
(function (root) {
  "use strict";
  const MS = typeof module !== "undefined" ? require("./made_shape.js") : (root.gbox || {}).madeShape;
  /* standard tool sizes (mm), and how far under its limit a tool should stay: printed
   * lines run 100 to 120% of the nozzle, and an end mill wobbles (runout) and bends */
  const NOZZLES_MM = [0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.2];
  const END_MILLS_MM = [0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12];
  const TOOL_MARGIN = {nozzle: 0.2, mill: 0.1};
  /* fine tools, for gears too small for any nozzle or end mill above.
   * Resin (SLA/MSLA): the pixel or laser spot rounds tips like a nozzle. Formlabs gives
   * "19 x 24 um pixel size" (12K MSLA), "28 um pixel size" (8K), "50 um pixel size"
   * (Form 4) and "laser-powered SLA with 85 um spot size" (Form 3+).
   * Wire EDM: "EDM wire ranges in diameter from 0.0008 to 0.013 inch" (0.02 to 0.33 mm)
   * and a 0.0008 inch wire leaves a "0.00044-inch radius in a corner", 0.55 x the wire,
   * so it fills roots like an end mill 1.1 x the wire (mmsonline.com). */
  const SLA_SPOTS_MM = [0.024, 0.028, 0.035, 0.05, 0.085];
  const EDM_WIRES_MM = [0.02, 0.03, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.33];
  const EDM_CORNER = 1.1;
  /* fine sizes as the tool they act as (mm), smallest first: SLA spots for print, EDM
   * wires (x EDM_CORNER) for CNC and print, then CNC */
  const fineTools = method => (toolKind(method || "print") === "nozzle" ? SLA_SPOTS_MM.slice() : EDM_WIRES_MM.map(w => +(w * EDM_CORNER).toFixed(4)));
  /* a fine tool's name: "SLA 0.05 mm" or "EDM wire 0.25 mm" */
  const fineToolName = (method, tool) => (toolKind(method || "print") === "nozzle" ? "SLA " + +tool.toFixed(3) : "EDM wire " + +(tool / EDM_CORNER).toFixed(3)) + " mm";
  /* the largest standard size at least margin under the limit (mm), or 0 */
  const pickTool = (limit, sizes, margin) => sizes.filter(d => d <= limit * (1 - margin) + 1e-9).pop() || 0;

  /* The tool that limits the teeth: the nozzle for print, the end mill for CNC and for
   * print, then CNC (it cuts the final shape). */
  const toolKind = method => method === "print" ? "nozzle" : "mill";
  /* smallest wall when the page gives none (params.smallestWall, mm): two printed lines of
   * the nozzle in p.make, or two 0.4 mm lines */
  const DEFAULT_SMALLEST_WALL_MM = 0.8, SLA_WALL_MM = 0.4;
  const smallestWallOf = p => {
    if (p.smallestWall > 0) return p.smallestWall;
    const mk = p.make || {}, nozzle = mk.nozzle > 0 ? mk.nozzle : mk.method === "print" && mk.tool > 0 ? mk.tool : 0;
    if (mk.method === "cnc" || !(nozzle > 0)) return DEFAULT_SMALLEST_WALL_MM;
    /* resin: Formlabs' supported and unsupported walls, "Recommended: 0.4 mm/400 microns" */
    return Math.max(MS.smallestWall("print", nozzle), nozzle < NOZZLES_MM[0] ? SLA_WALL_MM : 0);
  };
  const api = {NOZZLES_MM, END_MILLS_MM, TOOL_MARGIN, SLA_SPOTS_MM, EDM_WIRES_MM, EDM_CORNER, DEFAULT_SMALLEST_WALL_MM, SLA_WALL_MM, fineTools, fineToolName, pickTool, toolKind, smallestWallOf};
  root.gbox = root.gbox || {};
  root.gbox.makeTools = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
