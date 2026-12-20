# Files

[Docs index](README.md)

What each file in the repository is.

| File | What it is |
| --- | --- |
| `index.html` | Landing page. Open designer shows the split ring designer in a pop up on the same page; the designer's scripts load on first open. |
| `split_ring/split_ring_page.js`, `split_ring/split_ring_markup.js` | The split ring designer: its logic, and its markup and style. `mountIn(host)` puts it in host's shadow root, so its style and ids stay apart from the page around it, and returns its API (the same object as `window.splitRing`). |
| `split_ring_viewer.html` | The split ring designer alone on its own page. Interactive 3D viewer. Turns the gears at their exact speeds, checks assembly, planet spacing and tooth phase, and searches tooth counts and drives for a target ratio at a chosen planet count. Input is on stage 1 (sun 1 or ring 1), output on stage 2 (sun 2 or ring 2), and any other member can be fixed. Ratios show as input turns : output turns, to 7 digits, with the error in %, ppm or ppb. Can hold ticks which members the housing may fix (default ring 1, ring 2, carrier; sun 1 needs the motor shaft, sun 2 the end cover). The STL files button downloads one zip: a binary STL per part (as made, assembled at angle 0, in mm; bought screws and needle bearings left out), each solid checked closed, and parts.csv with each part's material and volume. |
| `split_ring_model.py` | Builds STL files of a design (both stages, joined planets, rings, suns, optional mid-plate or end-plate carrier with pins, optional sun 2 holder pin and cap, optional profile shift) and prints the same checks. |
| `model_example/` | Output of the model script for S1=8, P1=13, S2=15, P2=24, 3 planets. |
| `ratio.py` | Exact ratio for any input, fixed and output member, from the gear speed equations. |
| `check.py`, `best.py`, `sun2.py` | Scripts used to check the original SEAMuscle selector against these rules. |
| `lib/` | Shared code for every gearbox page: `units.js` (values typed with units, no eval), `materials.js` (printed PLA, PETG, ABS, Nylon, PC; metal pins), `gear_strength.js` (Lewis bending, Hertz contact, sag face load factor), `housing.js` (ring and housing wall stress), `gear_losses.js` (mesh efficiency, speed factor, VDI 2736 tooth heat, air and oil drag), `profile_shift.js` (working angle, tip thickness, undercut, shift limits), `made_shape.js` (the tooth shape a tool makes), `make_tools.js` (nozzle, end mill, resin and EDM sizes, smallest wall), `epicyclic.js` (speeds, torques and power flow with mesh losses), `carrier_pins.js` (pin carrier, pins, needle bearings, linings, bearing loads), `screws.js` (screws, inserts, holes, bolted joints), `input_shaft.js` (motor shaft profile in the input sun), `report.js` (the design file in the STL zip), `sleeve.js`, `stl.js`. |
| `split_ring/` | Split ring only: `split_ring_calc.js` (loads on joined planets across two stages, checks, sizing), `split_ring_housing.js` (ring 1 ears, ring 2 output, sleeve), `split_ring_assembly.js`, and the designer page (`split_ring_page.js`, `split_ring_markup.js`). Each split-ring-only piece says why in one line. |
| `tests/` | `node --test tests/*.test.js`. Hand cases, carrier bearing loads and pin sizes, Roark, Hertz, torque and planet balance for every drive, sizing, the Bilateral Drive Gear checks, and the page run without a browser. |
| `split_ring_parts.py` | Builds the printable parts of one design as separate STL files: ring 1 and ring 2 with retaining lips, the 4-piece sleeve that screws ring 2's holder to ring 1, the one-piece carrier with its pins, each planet and its brass lining, sun 1, sun 2, the sun 2 pin and cap, and the screws (sized by `--tout` and `--sf`). `--old` builds the layout from before the sleeve (no lips, no sleeve). |
| `split_ring_physics.py` | Loads those parts into Bullet (pybullet). `hold` turns ring 1 through roll, pitch, yaw, onto its side and a tumble and checks that no part leaves its place. `spin` drives sun 1 and adds up friction power at every contact, by part pair. |
| `split_ring_genesis.py` | The `hold` and `flip` tests in Genesis, with see-through parts (`--view`, `--opacity`). Works in meters (parts scaled by 0.001) and turns gravity instead of ring 1. |
| `derivations/` | `ring.py` derives the ring wall formulas (sympy); `ring_fe.py` checks them with a frame model (numpy); `bore_spread_fd.py` checks the bore hot spot series with a finite volume grid (numpy, scipy). |
| `lean/` | Lean4 + Mathlib proofs of the ratio formulas and the assembly rule. `SplitRingLoads.lean` proves the torque and planet balance used for the loads. |
| `bend/` | Bend2 proofs of the sun-in, ring-1-fixed ratio and the assembly rule. |
