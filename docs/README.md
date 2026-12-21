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
