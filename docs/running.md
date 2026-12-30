# Running

[Docs index](README.md)

Lint, tests, script hashes, the model script and the proofs.

Site: open `index.html` in a browser and press Open designer; the designer opens in a
pop up over the page. `index.html#split-ring` opens with it up. `split_ring_viewer.html`
is the same designer alone on its own page. Both load three.js, fflate for the STL zip
and clipper-lib for the shaft hole offset from cdn.jsdelivr.net. The pop up loads them
on first open. Every designer also imports replicad and its OpenCascade WASM from there on
first use, for its 3D parts (docs/cad.md); the tests run the same versions from node_modules.

Model script (needs numpy; matplotlib only for `--png`):

```
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --png
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --angle 90
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --carrier pin --pin 2 --lining 0.5 --sun2-pin 2
```

Lint and tests (node 22; ruff for the Python). CI runs these on every push; the
Python physics tests are slow and only run by hand, when a housing changes.

```
npm install
npm run lint      # eslint (JS and the page's script) and ruff: unused and undefined names
npm test
npm run stamp     # after changing a script: puts its hash on the page's <script src="...?v=">
```

The hash makes a browser fetch a changed script again instead of mixing an old cached
copy with the new page. `npm test` fails while a hash is out of date.

Timings, dev only (slow, so not in `npm test`):

```
npm run perf                        # each page action's time, in node
npm run perf:functions              # which calc functions those times go to
node perf/progress_check.js joint sleevePETG   # does the green bar run evenly
node --cpu-prof --cpu-prof-dir=/tmp/prof perf/time_joint.js cords && node perf/profile.js /tmp/prof/*.cpuprofile
node perf/joint_same.js save; ...; node perf/joint_same.js   # a speed-up left the joint's results as they were
node perf/time_cad.js                                          # the joint's CAD parts, fast and slow, per step (docs/cad.md)
node perf/cad_check.js /tmp/cad_check                          # CAD parts and their STEP against the mesh build
node perf/time_cad_pages.js                                    # the gearbox pages' CAD parts: view and export times
node perf/cad_check_pages.js /tmp/gbox_old /tmp/cad_pages      # gearbox CAD parts against an older commit's meshes (git worktree)
python3 perf/render_parts.py out.png "title" 25,-60 new.stl:old.stl=Head   # a part coloured by distance (trimesh, matplotlib)
CHROME=/path/to/chrome npm run perf:browser                    # the real pages in headless Chrome
CHROME=/path/to/chrome node perf/browser.js joint shots        # joint: sizing, cancel, lock clicks; pictures in perf/shots/
```

`perf/browser.js` needs playwright-core (or `PLAYWRIGHT_CORE` set to it) and a Chrome; it
serves the repo on 127.0.0.1:8765 and the CDN scripts from node_modules, so it runs offline.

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
