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
  - **Checking the conversion:** for each model and each function that builds one, export
    the OpenCascade part as STEP, convert it to STL, and compare it with today's three.js
    STL using a 3D model comparison, at least a voxel octree similarity score.
  - **Backup check, to show where a match fails:** put both meshes in one pose first: the
    principal axes of the solid (not raw vertices, so a finely meshed face does not pull
    them) turned onto x, y, z, scaled so the longest is about 1, centred on the solid's
    centroid. Guard three cases: a principal axis can come out flipped (try all 8 sign
    flips, or point each axis to the heavier side); near-equal axes on round parts like
    gears and shafts spin freely (align them by ICP, or try turns about the symmetry
    axis); and weight by area or voxels, never by vertex count. Use a library that does
    this rather than our own code: trimesh (Python) has principal inertia axes,
    voxelization and ICP registration; Open3D also has voxel grids and ICP.
