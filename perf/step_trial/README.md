# STEP library trial: replicad, bitbybit's OCCT and brepjs (occt-wasm) on the oval joint

Dev only, not part of the page or `npm test`. The aim was to choose the OpenCascade library that
replaces the three.js and manifold geometry before STEP export (the TODO in docs/README.md). The
test parts were the oval joint's socket and its tie-in sleeve. Can the sleeve's bending carry over
into real CAD?

Pick: **replicad**. It is the only library whose parts matched today's mesh on every test.

## Results

Times were measured in Node 24 on one cloud core, from the WASM build loaded to a valid solid.
Each STEP was read back with occt-import-js, a separate OpenCascade reader, and compared with
today's manifold-3d mesh of the same part. Today's mesh grows each hole by FACET_TOL (0.01 mm), so
about 0.01 to 0.02 mm is a match.

| | occt-wasm (brepjs's kernel) | replicad | bitbybit |
|---|---|---|---|
| WASM, raw / gzip | 21.6 MB / 6.9 MB | 22.9 MB / 7.2 MB | 33.4 MB / 10.3 MB, plus 3.6 MB of JS |
| Load (Node) | 90 ms | 185 ms | 240 ms |
| Socket, tie-in design | 1.0 s, **0.018 mm** | 2.7 s, **0.018 mm** | 1.7 s, **2.4 mm off** (slot cuts wrong) |
| Socket, cords design | 1.8 s, **0.92 mm off** (2 of 4 notches not cut) | 4.4 s, **0.015 mm** | 2.5 s, **0.82 mm off** (notches) |
| Tie-in sleeve at rest, ruled rows | 23 s, 0.024 mm | 78 s, 0.025 mm | 29 s, 0.039 mm |
| Tie-in sleeve at rest, one smooth skin | 562 s, 132 MB STEP | 36 s, 6 MB STEP | 24 s, 1.9 MB STEP |
| Sleeve body bent, smooth skin, per pose | 33 s | 0.4 s | 0.012 to 0.063 s |
| Sleeve body bent, max distance to today's bent mesh | 0.16 mm | 0.20 mm | 0.20 mm |
| Releases | 105 (occt-wasm) and 601 (brepjs) since Feb to Mar 2026 | 66 since Nov 2021, about 1 a month | 127 since Jun 2023 |
| License | Apache-2.0 / MIT; WASM LGPL-2.1 | MIT; WASM LGPL-2.1 | MIT; kernel closed source over LGPL OCCT |
| Loads in gbox_web's workers as is | yes (self-contained ESM) | yes (self-contained ESM, deps bundled in) | no: extensionless imports need a bundler |

Renders, each library's STEP coloured by distance to today's mesh: `renders/socket_tiein.png`,
`renders/sleeve_tiein.png`, `renders/sleeve_bent.png`. Numbers: `results/` (one report per run, compare.json, deform_tiein_smooth.json).

## What each library could not do, and why

- **occt-wasm / brepjs:** brepjs's README puts organic sculpts out of scope. Its API is a fixed set
  of 170 functions. It can scale unevenly (`generalTransform`) and loft, but it can't fit a surface
  through a grid of points. Its smooth loft was the only way to get a smooth skin, and that took
  33 s and wrote a 132 MB STEP. In the cords socket it silently skipped two of the four notch cuts,
  the two that sit tangent to the rim. Its `interpolatePoints` takes `{x, y, z}` objects; plain
  arrays fail with a bare `Standard_ConstructionError`.
- **bitbybit:** its slot cuts in the oval (scale3d) socket come out wrong by up to 2.4 mm. The
  socket is valid, so nothing reports it. It also missed the cords notches. Its kernel layer is
  closed source, so the cause can't be looked into. The package doesn't load in a browser or in
  Node without a bundler, and gbox_web has no build step. It was the fastest on the sleeve:
  `face.fromPointGrid` gives a periodic smooth skin in 12 to 63 ms.
- **replicad:** its OpenCascade build has no `BRepBuilderAPI_GTransform`, so it has no uneven scale.
  The oval revolve is built the way replicad's own `makeEllipsoid` is: an exact NURBS surface whose
  control points are mapped (revolved, then squeezed in y), about 40 lines in
  `adapter_replicad.mjs`. Sewing two skins and two caps left the inner skin facing the wrong way,
  and its build has no `ShapeFix_Solid`, so the band is outer minus inner, which is slower. Its
  booleans are the slowest of the three: union and cut merge same-domain faces by default.
  Everything else came from its raw OpenCascade (`getOC()`): periodic splines and a periodic
  surface through a grid (`GeomAPI_PointsToBSplineSurface`).

All three slow down on the same step. Joining the 8 straps to a B-spline sleeve takes 2 to 3 s per
strap in OpenCascade WASM. Glue and fuzzy options did not help: glue gave a wrong volume.

## Does the sleeve's bending carry over to CAD?

Yes, by rebuilding rather than bending a finished solid. None of the three can bend a B-rep
non-rigidly after its booleans. Each pose's sleeve is a new skin through the calc's own grid for
that pose (joint_calc.js `sleeveSurface`), with the head's straps moved rigidly with the head. The
results match today's bent mesh to within 0.2 mm.

That rebuild is for one pose, not for animation: 0.4 s for the body in replicad, or 24 to 36 s with
straps. So the page should do what was asked:

- **Print and STEP:** build in CAD once, at rest, since the sleeve is printed at rest.
- **Animation:** mesh that rest solid once, then move its points each frame with the bones.
  `deform.js` ties each mesh point to the rest grid once (column, row, and depth from inner to
  outer, 240 ms per design). Each frame moves it to the same place in that frame's grid. Strap
  points under the inner skin move with their own part.
  - **Cost:** 17 ms a frame for 153,000 points (unshared corners; about 3 ms with shared vertices),
    on top of the 40 ms the calc's grid already takes each frame today.
  - **Accuracy:** within 1 mm of the same pose rebuilt in CAD, most of it at the fold.
  - **Export:** a bent pose exports as STL only. A STEP of it would be the faceted mesh, so a real
    STEP exists only at rest, or for a pose rebuilt in CAD.

## Running it

```sh
npm i --no-save replicad@1.2.2 replicad-opencascadejs@1.2.1 @bitbybit-dev/occt@1.8.3 brepjs@20.33.19 occt-wasm@5.31.0 occt-import-js@0.0.23 esbuild@0.25.10
pip install trimesh manifold3d scipy rtree matplotlib
OUT=/tmp/step_trial; mkdir -p $OUT
node perf/step_trial/tiecase.js $OUT          # cases.json: perf/joint_cases.json plus a tie-in sleeve
node perf/step_trial/baseline.js $OUT          # today's manifold parts, design data, sleeve grids at 3 poses
npx esbuild perf/step_trial/bitbybit_entry.mjs --bundle --format=esm --platform=node --outfile=perf/step_trial/bitbybit_occt.bundle.mjs
node perf/step_trial/run.mjs occtwasm $OUT     # also: replicad, bitbybit (Node 24; brepjs needs it)
node perf/step_trial/step2stl.mjs $OUT         # every STEP read back by occt-import-js
python3 perf/step_trial/compare.py $OUT        # IoU, voxel IoU at 1 / 0.5 / 0.25 mm, surface distance
node perf/step_trial/deform.js $OUT $OUT/sleeve_tiein_smooth_bitbybit.fromstep.stl tiein_smooth
```

`recipe.js` holds the socket and sleeve as one library-neutral CSG tree, made from the same design
data as joint/joint_solids.js. Each `adapter_*.mjs` turns its leaves into one library's shapes.
