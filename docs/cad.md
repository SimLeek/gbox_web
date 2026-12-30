# CAD parts and STEP

[Docs index](README.md)

Every page's parts are exact CAD solids, so each is saved as STEP beside its STL. The
library is replicad (npm `replicad`, MIT) on its OpenCascade build (npm
`replicad-opencascadejs`, WASM, LGPL-2.1), picked by the STEP library trial
(`perf/step_trial/README.md` on the `step-library-trial` branch): of the three tried, it was
the only one whose parts matched the mesh build on every test.

`lib/cad.js` loads them and holds the shared tools: shapes, placements (OpenCascade's own
`gp_Trsf`), booleans, the smooth band between two skins, outlines pushed into prisms, turned
outlines, ring by ring lofts, meshing and STEP. The oval joint builds its parts there itself
(`joint/joint_cad.js`); the gearbox pages (split ring, planetary, bevel) describe theirs as
pieces drawn in three.js meshes (`lib/cad_view.js`, below).

## How the joint's parts are built

From what `joint_calc.js` `design()` returns, the same parts as `joint_solids.js` (the
manifold-3d mesh build, kept: the tests check clearances with it), but exact:

- **Head and socket:** one outline in (r, z), turned round the axis as one exact NURBS surface
  squeezed in y to the oval. The outline is lines, a circular arc for the rim's round, a
  quarter ellipse for the dome, and a spline through the calc's bevel points. replicad's
  OpenCascade has no uneven scale (`BRepBuilderAPI_GTransform`), so the surface's control
  points are squeezed, the way replicad's own `makeEllipsoid` works. Then the hollow (an
  ellipsoid), the bore and every hole are cut.
- **Cap:** the shell between the socket's hollow and the running surface, to the rim.
- **Sleeve:** two smooth skins through the calc's sleeve lines at rest (48 lines round, each
  resampled evenly to 40 points), the inner one turned to face in, and a ruled ring at each
  end, sewn into one solid with no boolean. Then a clear hole per clamp screw. A tie-in clamp's
  strap is its half ring and two flat legs, joined.
- **Strap legs end inside the sleeve's wall** (`joint_calc.js` `strapEnds`): each leg's end
  follows the wall across its width, half way between the skins, about 0.5 mm in from each.
  So neither the view nor the export has to trim a strap to the sleeve.

Every hole and cut tool is joined first, then cut from the part in one boolean. One cut with
many tools that overlap each other gave wrong results in this OpenCascade build (most of the
part dropped), so the tools are joined first, kept whole even where they're apart.

## Fast and slow

Booleans on curved surfaces are OpenCascade's slow case. Where an operation is only needed for
a file, it runs only for export:

| Operation | Fast (the 3D view) | Slow (STL and STEP export) |
|---|---|---|
| Sleeve straps | left as their own solids beside the sleeve (they sit inside its wall, so it looks the same) | joined to the sleeve in one boolean, so a slicer gets one solid |
| Mesh | within 0.05 mm, facets turned 0.3 rad at most | within 0.01 mm and 0.1 rad, as the old STL |
| STEP | not written | one file per part, at rest |

A bent sleeve is never rebuilt. The view meshes the CAD sleeve once at rest, ties each of its
points to the calc's sleeve lines, and moves them with the lines each frame
(`joint_calc.js` `sleeveBender`): 45 ms a frame with the lines themselves, 0.015 mm off at
rest. STEP exists at rest only: a bent pose would be a mesh.

## What's slow, and how it's split

Node, one core (`node perf/time_cad.js`). A browser adds the libraries' first download (7 MB
gzip from jsdelivr, cached after) and compile, and each worker that starts compiles them again.

| Step | Time | Note |
|---|---|---|
| Load replicad and OpenCascade | 0.2 to 0.3 s | from disk; a browser's first visit downloads first |
| A part's outline turned to the oval | 0.01 s | exact, no boolean |
| Head's holes joined, then cut | 1.3 to 3.1 s | the slowest step of the view |
| Socket's holes joined, then cut | 0.4 to 3.6 s | with 4 notches and tie-in U's (cords), the most |
| Sleeve's two skins and end rings | 0.03 s | no boolean |
| Sleeve's screw holes cut | 0.8 s | |
| Straps joined to the sleeve | 8.5 s | slow mode only; 8 straps |
| Meshing for the view | 0.2 to 0.6 s | all parts |
| Meshing for the files | 2 to 10 s | 0.01 mm; the sleeve takes the most |
| STEP, written | 0.05 to 0.15 s | all parts |

Totals: the view 3.2 to 7.4 s; the export 7.7 to 16.6 s (the most with a tie-in strap sleeve). Both run in a
worker with the green bar, and a change of any input cancels them.

## How the gearbox pages' parts are built

Each page still builds its 3D view as three.js groups, moved and coloured as before, but
each mesh is a CAD piece (`lib/solids.js` `piece`, `lib/cad_view.js`): a description, not
triangles. A piece is an outline pushed along z (`prism`: outer outline less hole outlines),
an outline in (r, z) turned round z (`lathe`), a rod, a box, or a tube of rings (`rings`),
with an optional placement, tools cut from it, and, for export, where its mesh sits in the
world. Bought parts (screws, needle bearings) and the bevel's wire are CAD pieces too, so
they show with the rest, but they're never in the zip. The input shaft is a part
(`input_shaft`): printed when the split ring's "3DP, flat side down" is ticked or the
planetary's gears are printed, else turned in metal.

- **Outlines:** a gear's sampled outline (`lib/made_shape.js`, as the tool makes it) is split
  at its corners (where it turns more than 20 deg) and where its point spacing changes 3
  times or more, and each run is a spline through its points (two points: a line). So
  flanks and rounded tips are smooth and tip corners stay sharp. On a 13 tooth printed gear
  the curve is 0.004 mm from the polygon at most, 0.0008 mm on average. Circles are true
  circles.
- **Bevel gears and the output sleeve:** the same rings as before (outer teeth on the back
  cone, back face, hub, bore, front face, inner teeth), each ring split at the same points
  and splined the same way, joined by one ruled loft (OpenCascade's ThruSections): smooth
  round each ring, straight from ring to ring, as every tooth line runs to the apex. Flat
  bands between the points (one face per band) took 60 to 75 s to export a gear; the loft
  takes 0.3 to 0.9 s.
- **Holes:** true circles, cut in CAD: the box's shaft bores through each wall and boss half,
  the guard walls' hole for the output shaft, and the output shaft's tie hole. The old
  pieces round each hole (flats with their corners on the circle, a band split in strips)
  are gone.
- **Sleeved bevel output:** the core's roots, eroded deeper than the back face's edge, poked
  past the back face (0.25 mm) and the front face (0.11 mm), so the old mesh folded back on
  itself there. Each such point now slides along its tooth line onto the face, so the core
  and sleeve are clean solids; the sleeve's inner end moves up to 0.2 mm there (0.4 % of its
  area).

Fast and slow, as for the joint: the view builds every piece alone in a worker (the green
bar shares by cost: a ring by ring loft counts 20 prisms) (each mesh
gets its shape when they're built, a change cancels the build); the export places each
part's pieces as at rest, joins them into one solid in one boolean, meshes it for the files
and writes its STEP, in a worker with the green bar. Pieces of one part overlap 0.01 mm where
they meet, so the join is clean.

| Page (case) | View (fast): pieces, time | Export (slow): parts, time | Slowest export steps |
|---|---|---|---|
| Split ring | 59 pieces, 1.3 s | 21 parts, 12.8 s | sun 1's 5 pieces joined 4.1 s, ring 2's 2.7 s |
| Split ring, sleeved planets | 65 pieces, 3.2 s | 24 parts, 34.4 s | each planet sleeve joined 3.6 s, sun 1 4.7 s |
| Planetary | 23 pieces, 0.6 s | 11 parts, 6.7 s | the ring's 8 pieces joined 4.4 s |
| Bevel pair | 34 pieces, 3.8 s | 6 parts, 6.6 s | each gear's loft 0.8 s and file mesh 0.8 s |
| Bevel box | 40 pieces, 5.1 s | 8 parts, 11.0 s | the same, for 4 gears |
| Bevel, sleeved output | 35 pieces, 9.0 s | 7 parts, 15.2 s | the core's and sleeve's lofts 2.9 s each |

(`node perf/time_cad_pages.js`, node, one core; the page export adds the zip, about 4 s.)

## The check

`node perf/cad_check.js <out dir>` builds each saved case both ways and compares them with
exact booleans (manifold-3d), old minus new and new minus old, and reads each STEP back with
occt-import-js, a separate OpenCascade reader. On the 4 saved cases and a tie-in strap sleeve,
every part is 0.003 to 0.008 mm from the mesh build on average (the leftover volume over the
part's area), and each STEP reads back as one solid of the same volume. `perf/render_parts.py`
draws each part coloured by its distance to the old one: head 0.020 mm and socket 0.018 mm
at most; the sleeves 0.1 mm at most, where the old one's straight rows cut the smooth skin's
curve.

`node perf/cad_check_pages.js <old repository> <out dir>` does the same for the gearbox pages,
against the three.js parts of an older commit (a git worktree), on 6 cases (split ring plain
and sleeved, planetary, bevel pair, box and sleeved output). Every part is one solid and its
STEP reads back as one solid of the same volume (within 0.05 %). Mean gap: 0.0001 to 0.006 mm
for every part but two, where the old part's coarse circles show: the planetary's bottom
carrier plate (48 flats round its bore, 0.014 mm) and the split ring's housing sleeves (0.004
mm). The new parts run a little larger where the old circles were flats inside the true
circle (pins 1 % by volume). `perf/render_parts.py` draws them coloured by distance: split
ring sun 1 0.042 mm at most, planetary carrier plate 0.031, bevel output gear 0.006, bevel
box top 0.012, the bevel sleeve 0.2 at its inner end (the fold above).

`npm test` (`tests/joint_cad.test.js`) checks the parts are closed and within 0.5 % of the
mesh build's volume, that each STEP reads back, the strap legs' margins, and the bent sleeve;
`tests/stl.test.js`, `planetary.test.js` and `bevel.test.js` that every gearbox part in the zip
is one closed solid with its STEP, and that the bevel's bores and tie hole are true circles.
