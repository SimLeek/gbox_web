# gbox_web docs

- [Files](files.md): what each file in the repository is.
- [Running](running.md): the site, lint, tests, script hashes, the model script and the proofs.
- [Gear math](gear_math.md): ratio and assembly rules, strength, efficiency and heat, profile shift, and the check against the Bilateral Drive Gear.
- [Carriers](carriers.md): carrier layouts, gear, pin and carrier materials, bore linings, max efficiency, oil bath, needle bearings, pin hot spot, sun 2 holder.
- [Parts and physics test](parts_and_physics.md): the printable parts, their sizes, and the Bullet and Genesis tests.

## TODO

- **Joint motor mount:** screw the motor, its gearbox and pulley to the joint's socket tube,
  and feed each line's pull and speed from that pulley's output (the bevel page's pulley
  now shows its wire pull and wire speed). Until then each line takes them as typed, or
  sizes them itself (auto).
- **Joint pitting over life:** the head-on-socket and cap checks hold the contact stress to
  0.5 x tensile, as the gear pages do, with no count of cycles. Metals (and hard caps) need
  a life factor; plastics creep under steady load instead.
- **Joint auto line diameter:** braided UHMWPE at about 1000 MPa on its nominal diameter, an
  estimate; a line's own rated break, typed in, overrides it.
- **Joint solve time:** with everything auto it runs the design a few times over (end, cords,
  lines, the head's bevel); about 5 s with cords and 14 s with a sleeve (PETG's sleeve, 37 s). A worker thread would keep the page
  responsive meanwhile.
- **Joint sleeve:** its pull is taken as strips and its twist as a thin tube (Bredt), both
  linear, though its auto stretch runs past 100% where silicone isn't. The strips run the
  cords' paths, a little shorter than the sleeve's taut sides. A fold (a locked stretch too
  low) is drawn as a bow, not solved. Friction where a line rides over the sleeve is left out.
- **Joint neck:** a waist on the head's tube would let the socket cover more of the dome
  at the same range (today the rim stops where the tube would rest on it). The end can now
  be smaller than the tube, rounding over to it right past the joint, but the rim still
  stops at the end's own side.
- **Joint bevel:** its shape is a chamfer at about 27 deg with both edges rounded, not
  solved for stress. Where the end is wider than the tube, lines on the tube ride over the
  bevel's edge near the pivot, so they need more pull than lines on the end; the drive
  check counts this; auto moves the head's bevel up until the lines need at most 10 % more
  pull than on a full-width head, but doesn't trade it against the end's size. A sleeve over
  the bevels is modelled as a taut band from clamp to clamp; its stretch round the bulge
  (hoop) is left out, and auto stretch can run to 150 % with PETG. Cords and lines run over
  rings that stand for the dome, flare and rim, half their thickness out; between rings a
  straight stretch can sag a fraction of a mm into a flare's round edge.

- **Solids in a CAD kernel, before STEP export:** the parts are built with three.js, a
  general 3D library, as touching closed meshes (a round hole is flats, a cut shaft is
  several shells). Replace that geometry building with OpenCascade in the browser (a real
  CAD kernel: true cylinders, booleans, one solid per part). That should also fix the odd
  look of the holes, and it makes STEP export simple. STEP export waits on this change. The
  oval joint has moved (replicad on OpenCascade, with STEP export): [cad.md](cad.md) says how
  its parts are built, which steps are slow and how they're split between the view and the
  export. Split ring, planetary and bevel are next.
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
