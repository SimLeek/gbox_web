# gbox_web docs

- [Files](files.md): what each file in the repository is.
- [Running](running.md): the site, lint, tests, script hashes, the model script and the proofs.
- [Gear math](gear_math.md): ratio and assembly rules, strength, efficiency and heat, profile shift, and the check against the Bilateral Drive Gear.
- [Carriers](carriers.md): carrier layouts, gear, pin and carrier materials, bore linings, max efficiency, oil bath, needle bearings, pin hot spot, sun 2 holder.
- [Parts and physics test](parts_and_physics.md): the printable parts, their sizes, and the Bullet and Genesis tests.

## TODO

- **Solids in a CAD kernel, before STEP export:** the parts are built with three.js, a
  general 3D library, as touching closed meshes (a round hole is flats, a cut shaft is
  several shells). Replace that geometry building with OpenCascade in the browser (a real
  CAD kernel: true cylinders, booleans, one solid per part). That should also fix the odd
  look of the holes, and it makes STEP export simple. STEP export waits on this change.
  - **Checking the conversion:** for each model and each function that builds one, compare
    the new part with today's three.js part in JavaScript, from the same code that builds
    them, so both sit in the same coordinates. The main check: exact booleans with
    manifold-3d (npm, WASM), old minus new and new minus old. The leftover pieces show
    where they differ, and their volume is the score. A STEP to STL export plus a voxel
    octree similarity score stays a fallback.
  - **Backup check, if the parts don't line up:** put both in one pose first: volume,
    centre of mass and principal axes from OpenCascade.js GProp_GProps on the solid (by
    volume, so a finely meshed face can't pull them), axes turned onto x, y, z, scaled so
    the longest is about 1. Guard three cases: an axis can come out flipped (try all 8 sign
    flips, or point each axis to the heavier side); near-equal axes on round parts like
    gears and shafts spin freely (align them by ICP, or try turns about the symmetry axis);
    and never weight by vertex count.
  - **ICP:** no solid JavaScript library found yet. If none turns up, write our own, with
    tests for the ways ICP gets stuck: a bad starting pose and local minima, symmetric
    parts like gears, sign flips, parts that only partly overlap, and never settling (an
    iteration cap that reports it). It should rarely be needed, since both versions share
    coordinates.
