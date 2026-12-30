# CAD parts and STEP

[Docs index](README.md)

The parts are moving from meshes to exact CAD solids, so each can be saved as STEP. The
library is replicad (npm `replicad`, MIT) on its OpenCascade build (npm
`replicad-opencascadejs`, WASM, LGPL-2.1), picked by the STEP library trial
(`perf/step_trial/README.md` on the `step-library-trial` branch): of the three tried, it was
the only one whose parts matched the mesh build on every test.

`lib/cad.js` loads them and holds the shared tools: shapes, placements (OpenCascade's own
`gp_Trsf`), booleans, the smooth band between two skins, meshing and STEP. Done: the oval
joint (`joint/joint_cad.js`). Next, once the joint is reviewed: split ring,
planetary and bevel.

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

## The check

`node perf/cad_check.js <out dir>` builds each saved case both ways and compares them with
exact booleans (manifold-3d), old minus new and new minus old, and reads each STEP back with
occt-import-js, a separate OpenCascade reader. On the 4 saved cases and a tie-in strap sleeve,
every part is 0.003 to 0.008 mm from the mesh build on average (the leftover volume over the
part's area), and each STEP reads back as one solid of the same volume. `perf/render_parts.py`
draws each part coloured by its distance to the old one: head 0.020 mm and socket 0.018 mm
at most; the sleeves 0.1 mm at most, where the old one's straight rows cut the smooth skin's
curve.

`npm test` (`tests/joint_cad.test.js`) checks the parts are closed and within 0.5 % of the
mesh build's volume, that each STEP reads back, the strap legs' margins, and the bent sleeve.
