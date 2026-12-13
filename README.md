# gbox_web

Tools for checking and viewing split ring (compound planetary) gearboxes:
sun 1 drives planet gear P1 inside a fixed ring 1, and each P1 is joined by an
axle to a planet gear P2 that drives ring 2. Each planet may have its own
rotation offset between P1 and P2.

## Files

| File | What it is |
| --- | --- |
| `split_ring_viewer.html` | Interactive 3D viewer. Turns the gears at their exact speeds, checks assembly, planet spacing and tooth phase, and searches tooth counts for a target ratio at a chosen planet count. |
| `split_ring_model.py` | Builds STL files of a design (both stages, joined planets, rings, suns) and prints the same checks. |
| `model_example/` | Output of the model script for S1=8, P1=13, S2=15, P2=24, 3 planets. |
| `ratio.py` | Exact ratio for any input, fixed and output member, from the gear speed equations. |
| `check.py`, `best.py`, `sun2.py` | Scripts used to check the original SEAMuscle selector against these rules. |
| `lean/` | Lean4 + Mathlib proofs of the ratio formulas and the assembly rule. |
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

## Viewing in the browser

GitHub Pages serves main at https://simleek.github.io/gbox_web/ and each open
pull request at https://simleek.github.io/gbox_web/pr-preview/pr-N/ (the link is
also posted as a comment on the PR). Both are built by the workflows in
.github/workflows and published to the gh-pages branch. A preview is removed
when its PR closes.
