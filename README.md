# gbox_web

Tools for checking and viewing split ring (compound planetary) gearboxes:
sun 1 drives planet gear P1 inside a fixed ring 1, and each P1 is joined by an
axle to a planet gear P2 that drives ring 2. Each planet may have its own
rotation offset between P1 and P2.

## Files

| File | What it is |
| --- | --- |
| `split_ring_viewer.html` | Interactive 3D viewer. Turns the gears at their exact speeds, checks assembly, planet spacing and tooth phase, and searches tooth counts and drives for a target ratio at a chosen planet count. Input is on stage 1 (sun 1 or ring 1), output on stage 2 (sun 2 or ring 2), and any other member can be fixed. Ratios show as input turns : output turns. |
| `split_ring_model.py` | Builds STL files of a design (both stages, joined planets, rings, suns) and prints the same checks. |
| `model_example/` | Output of the model script for S1=8, P1=13, S2=15, P2=24, 3 planets. |
| `ratio.py` | Exact ratio for any input, fixed and output member, from the gear speed equations. |
| `check.py`, `best.py`, `sun2.py` | Scripts used to check the original SEAMuscle selector against these rules. |
| `lib/` | Shared code for other gearbox pages: `units.js` (values typed with units, no eval), `materials.js` (printed PLA, PETG, ABS, Nylon, PC), `gear_strength.js` (Lewis bending, Hertz contact), `housing.js` (ring and housing wall stress). |
| `split_ring/split_ring_calc.js` | Split ring loads, strength checks and sizing, used by the viewer and the tests. |
| `tests/` | `node --test tests/*.test.js`. Hand cases, Roark, Hertz, torque and planet balance for every drive, sizing, and the page run without a browser. |
| `derivations/` | `ring.py` derives the ring wall formulas (sympy); `ring_fe.py` checks them with a frame model (numpy). |
| `lean/` | Lean4 + Mathlib proofs of the ratio formulas and the assembly rule. `SplitRingLoads.lean` proves the torque and planet balance used for the loads. |
| `bend/` | Bend2 proofs of the sun-in, ring-1-fixed ratio and the assembly rule. |

## Rules used

With R1 = 2*P1 + S1 and R2 = 2*P2 + S2, and module m2 = m1 * (S1+P1) / (S2+P2)
so both stages share the planet center distance:

- Member speed: w = wc + k*q, with k = -P/S for a sun, P/R for a ring, 0 for the carrier.
  Ratio = (k_out - k_fixed) / (k_in - k_fixed).
- Sun 1 in, ring 1 fixed, ring 2 out: S1/(S1+R1) * (1 - P2*R1/(P1*R2)).
- Assembly with free planet offsets: (S + R) divisible by the planet count, per
  stage (stage 2 only when there is a real sun 2).
- Planet spacing: (S + P) * sin(pi/N) > P + 2 + 0.25 (in modules).

## Strength rules

All loads are lossless and static, spur gears at 20 degrees.

- Torques: sum T = 0 and sum T*k = 0, so T_out = -T_in / ratio and T_fix = -T_in - T_out. T_fix is what the housing holds.
- Mesh force per planet: Ft = |T| / (N * r_pitch) * load sharing factor.
- Tooth bending (Lewis): stress = Ft / (b m Y). Y from the roymech 20 degree full depth table, load at the tip by default (safer for printed gears) or near the middle. Ring teeth use the rack value. Planet teeth loaded on both flanks get 70% of the limit.
- Surface (Hertz, ISO 6336 form): stress = ZE ZH sqrt(Ft / (b d1) * (u +- 1) / u), + for outside meshes and - for ring meshes.
- Limits, as in freecad.actuators: bending 0.66 * yield, surface 0.5 * tensile strength. Red under 1, yellow under 1.5.
- Each ring wall is checked for ring bending from N planet loads (radial Ft tan 20 and tangential Ft) plus twist T / (2 pi R^2 t), as von Mises, against the bending limit. All gears use one material for now. The housing holds the fixed member's torque.
- Sizing: tooth stresses scale with 1 / (m1^2 b), so an Auto module or face width is solved directly; an Auto wall is found by bisection.
- Not covered yet: efficiency, impact and speed factors, bolts and bearings, minimum printable module, and layer (Z) strength, so print gears and housing flat.

## Running

Viewer: open `split_ring_viewer.html` in a browser (it loads three.js from
cdn.jsdelivr.net).

Model script (needs numpy; matplotlib only for `--png`):

```
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --png
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --angle 90
```

Lean4 proofs (first build compiles the needed parts of Mathlib, about 4 minutes
on 4 CPUs without the Mathlib cache; later checks about 1.4 s):

```
cd lean && lake build
```

Bend2 proofs (bend repo bendlang/bend, tested at commit 7b935ff, run with bun):

```
bun /path/to/bend/bend2/main.ts bend/SplitRing.bend
bun /path/to/bend/bend2/main.ts bend/SplitRing.bend --verdict
```

The Bend file covers only whole-number arithmetic, the sun-in ring-1-fixed
ratio and the assembly rule. The general ratio is proved in Lean only, and
planet spacing is in neither proof yet.
