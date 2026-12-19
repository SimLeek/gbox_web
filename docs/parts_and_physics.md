# Parts and physics test

[Docs index](README.md)

Two sizes are yours to set, on the page (Size and strength) and here
(`--smallest-wall`, `--screw-edge`), since they depend on the nozzle or tool
and the material's tolerances:

- **Smallest wall** (default 0.8 mm, two lines of a 0.4 mm nozzle): floor for the
  ring wall, the ring 2 under the sleeve groove and the carrier pocket.
- **Screw edge** (default 2 mm): least material between a screw hole and an edge
  or the next hole. Sets the ear tip (screw center + max(head / 2, hole / 2 +
  edge)) and width.

Housing fit checks, in both `split_ring/split_ring_housing.js` and
`split_ring_parts.py`: output holes keep the screw edge to ring 2's top inner
and outer edges and to each other; each ear fits its sleeve segment, and its
hole and screw head clear the sleeve wall. The output holes are blind and
tapped, and the load's screw heads sit on the load, so ring 2 has no head
check. Problems show in a red bar at the top of Size and strength.

The physics tests run in Genesis, which ran the same flip about 2x faster than
Bullet on the same CPU. Bullet stays only for the friction spin test, which
Genesis does not have.

```
pip install numpy manifold3d scipy torch genesis-world
python split_ring_parts.py --out parts                 # STL per part, and the checks
python split_ring_parts.py --smallest-wall 0.4 --screw-edge 1.5 --out parts   # finer nozzle or CNC
python split_ring_genesis.py --test flip --mu 0 --view  # watch it, parts 40% opaque
python split_ring_genesis.py --test hold --mu 0.05      # roll, pitch, yaw, side, tumble
python split_ring_genesis.py --test flip --mu 0 --old   # old layout falls apart
```

Bullet, for the spin test only (Python 3.12 or older):

```
pip install numpy manifold3d pybullet
python3 split_ring_physics.py --test spin          # friction by contact
```

Units: the Bullet sim is in millimeters (mm, kg, s; gravity 9810 mm/s^2).
Bullet's default camera is set for meters, so `--gui` now frames the camera
at 1.6 times the outer diameter.

Genesis needs Python 3.10 or newer and runs on the CPU by default (`--gpu` for the GPU).

`--view` opens the window at the end of the build (about 30 s here) and keeps
it open after the test until you press Enter. Ring 1 stays still in the
window and gravity turns, so the parts slide while the housing does not.
`--gpu` checks that the installed torch has kernels for the card (a GTX 1080
is sm_61, which recent CUDA 12.8+ builds of torch dropped) and runs on the
CPU with a note if not.

Genesis works in meters, so the parts are scaled by 0.001 and results are
printed back in mm. Each convex piece is written as its real hull. Contacts
default to the stiffest Genesis allows (2 x dt): with the default 10 ms
contact time the planets sank through 0.1 mm pin gaps and tilted. Headless
Linux needs EGL (`apt install libegl1`), because Genesis builds its renderer
even with no window.

| run (default design, flip, mu 0) | Bullet (CPU) | Genesis (CPU) |
|---|---|---|
| new layout | PASS, 231 s | PASS, 117 s |
| old layout | FAIL | FAIL, 65 s |

Genesis on the same 4 CPU cores ran the 5.3 s flip about 2x faster than
Bullet, with worst moves of 1.23 mm (planets, axial) and 0.71 mm (carrier).

With the carrier slots, ring 1 ears and one-piece ring 2 (4 parallel runs on
4 CPU cores, so the times are slower than alone):

| design | hold (25.3 s of roll, pitch, yaw, side, tumble) | flip (5.3 s) |
|---|---|---|
| default, mu 0.05 (hold), mu 0 (flip) | PASS, 462 s, worst 1.22 mm planets, 0.72 mm carrier | PASS, 134 s, worst 1.23 mm, 0.71 mm |
| 25-37-20-34, mu 0 | PASS, 353 s, worst 1.22 mm, 0.71 mm | PASS, 111 s, worst 1.23 mm, 0.71 mm |

pybullet 3.2.7 has no wheel for Python 3.13 and its setup.py still imports
distutils. Either use Python 3.12 or older, or build the sdist after changing
its distutils imports to setuptools (`import setuptools._distutils.ccompiler`
for the parallel compile patch) and run `pip install --no-build-isolation .`.

Default design: S1=12, P1=8, S2=22, P2=14, 4 planets, m1 2 mm (m2 1.111 mm),
both faces 8 mm, ratio 1:166.67, OD 73 mm over the sleeve.

How ring 2 is held:

- Ring 1 has a band under its teeth (open to the tooth root, so planets never
  rub it) and an outer lip below that.
- Ring 2 has a band above its teeth with a groove 1.5 mm deep, and a lip on top.
- 4 sleeve segments (a tube cut like pie slices, 3 mm wall, 0.3 mm gaps) cover
  both rings. Each has a foot on a ring 1 ear and one screw down through
  the foot into the ear (tapped in the ear, clearance hole in the foot; see [Carrier slot, ring 2 top and ring 1 ears](#carrier-slot-ring-2-top-and-ring-1-ears)), and its top lip sits in
  ring 2's groove with 0.2 mm axial and 0.3 mm radial play, so ring 2 can turn
  but not leave.
- The carrier is one solid (both plates and the pins). It is trapped between
  ring 1's band and ring 2's band with 0.5 mm play each side.
- Sun 2 turns on a brass pin pressed into sun 1, with a cap on top.

The physics model:

- Each part is a compound of convex hulls (one per tooth, ring teeth in 3
  slices, rings and plates in sectors); pins are cylinders. Masses and
  inertias come from the STL solids (PLA 1.27 g/cm3, brass 8.5, steel 7.85).
- Parts pressed or screwed together (ring 1 and the sleeves, each planet and
  its lining, sun 1 with the sun 2 pin and cap) are one rigid body. Bullet's
  fixed joints were too soft: in a quick flip the sleeves lagged ring 1 by
  several mm. Ring 1 is held by a stiff joint that follows the commanded turn.
- Units are mm, kg and s. Time step 1 ms, 100 solver iterations, friction 0.05
  at every contact, no damping and no sleeping.
- Backlash is 0.25 module. With 0.1 module, Bullet's contact overlap (about
  0.03 mm) preloads the spur meshes, and their friction holds parts that are
  really loose: the old layout's ring 2 then stays on even upside down.
- A part fails if its center moves more than 1.5 mm along the axis or 1.0 mm
  off its circle, or it tilts more than 5 deg. Planets may orbit and every
  gear may spin. With `--sun free`, sun 1, sun 2 and their pin and cap are
  exempt, as the driving gear.


Results for the default design (`mu 0.05`, 1 ms steps). The new-layout hold rows use the
2 mm stage gap and sun 1 hub; the rest were run with the earlier 1 mm gap:

| Test | Result |
| --- | --- |
| `--test hold --old` | FAIL. Ring 2 first comes loose during the yaw on its side and ends 0.9 m away. Nothing holds it along the axis but gear friction. |
| `--test hold` | PASS. Worst: planets 1.02 mm along the axis (their end play), carrier 0.52 mm, ring 2 0.28 mm, sun 2 0.25 mm, tilt under 2 deg. With `--mu 0`: planets 1.09 mm, carrier 0.61 mm, sun 2 0.50 mm. |
| `--test hold --sun free` | PASS. Sun 1 with its pin and cap moves 2.4 mm along the axis (exempt as the driving gear); everything else as above. |
| `--mu 0` and `--mu 0.005` | Same as above: the old layout loses ring 2 (first in the pitch or the yaw on its side), the new one passes (planets 1.18 mm worst). |
| `--test spin` | Friction loss at all contacts as drag at sun 1: 0.36 mNm with no gravity, 0.88 upright, 0.50 sideways, 2.7 upside down. The holder (sleeve, lips, bands) is 0%, 1%, 4% and 47% of that. |

In the old layout the carrier and planets stay in even with no friction,
because the joined planets are trapped by tooth faces, not friction. Toward
stage 1, P2 (tips out to 28.9 mm and in to 11.1 mm from the axis) sits on the
end of ring 1's teeth (tips at 26 mm) and sun 1 (tips at 14 mm). Toward
stage 2, P1 (in to 10 mm) runs into sun 2 (tips at 13.3 mm), which the pin and
cap hold on sun 1. Their only travel is the gap between stages. With a
shallower overlap (below) they slip past.

## Second design: 25-37-20-34, sun 2 smaller than sun 1

`--s1 25 --p1 37 --s2 20 --p2 34 --n 4 --m1 1 --xs1 0.6 --xp1 0.7 --xp2 0.7 --wall 4`
(m2 1.148 mm, OD 122 mm, 1/-146.8 sun 1 in, ring 2 out; the groove needs `--wall 4`).

- Old layout, held upside down with no friction (1 s flip, 1.5 s hold): the
  carrier, planets and ring 2 all fall out (116 mm, 131 mm and 184 mm away).
  Here the tooth-end trap is shallow: P1 reaches in to 12.10 mm and sun 2's
  tips are at 12.98 mm (0.88 mm overlap); P1 reaches out to 52.21 mm and
  ring 2's tips are at 51.48 mm (0.73 mm). The tips slip through the other
  gear's tooth gaps.
- Old layout, full hold sequence (mu 0.05, 0.005 and 0): nothing leaves. The
  hold sequence never dwells upside down and nothing turns the gears, so the
  tips stay on tooth ends. A running motor would line them up with the gaps.
  The carrier's 1.53 mm at settle is the marginal limit, not a fall.
- New layout: PASS at mu 0.05 (planets 1.00 mm, carrier 0.50 mm, ring 2 0.24 mm)
  with the old 1 mm gap, and PASS with no friction with the 2 mm gap and hub
  (planets 1.19 mm, carrier 0.51 mm, ring 2 0.33 mm, sun 2 0.49 mm).

## Flip test

`--test flip` turns ring 1 upside down in 3 s and holds it there 2 s, which
the hold sequence never does. With `--mu 0`:

| Layout | Default design | 25-37-20-34 |
| --- | --- | --- |
| old | FAIL: carrier 2.47 mm, planets 2.0 mm (the whole stage gap), ring 2 1.99 mm | FAIL: ring 2 falls off (153 mm), carrier 2.49 mm, planets 2.0 mm |
| new | PASS: planets 1.15 mm, carrier 0.53 mm, ring 2 0.19 mm, sun 2 0.49 mm | PASS: planets 1.00 mm, carrier 0.49 mm, ring 2 0.19 mm, sun 2 0.17 mm |

In the old layout the planets then sit on the other stage's tooth ends.
Whether they drop past depends on where the teeth stop, since nothing turns
the gears in the test; a running motor turns them.

## Stage gap

Upside down or on its end, a planet can sit 0.5 mm off its plate and the
carrier 0.5 mm off its lip, so the planets move up to 1 mm toward the other
stage. With the old 1 mm gap that put P1 or P2 on the tooth ends of the other
stage. The gap now defaults to 2 mm and the builder refuses a gap under
1.5 mm in the new layout. In the full hold tests with no friction the
planets travel at most 1.19 mm along the axis, so they stay clear of the
other stage's teeth. What holds each part along the axis:

- Ring 2: the sleeve lip in its groove (sleeves screwed to ring 1).
- Carrier: ring 1's bottom lip one way, ring 2's top lip the other.
- Planets: the two carrier plates, 0.5 mm clear each side.
- Sun 2: a hub on sun 1 under it, the pin's cap over it, each 0.5 mm
  clear, with a 0.3 mm land round the pin that sun 2 rests on when it
  drops (before the hub, sun 2 dropped the whole gap onto sun 1; the hub
  first filled the gap and rubbed sun 2's whole bottom face).

Bullet still reports some axial push on same-stage tooth flanks (its
contact normals on the hull edges of the teeth), but no planet rests on a
tooth end.

Upside down, ring 2 hangs on the sleeve lip. The sim's 1.2 mNm there comes
from contact chatter: ring 2 weighs 18.8 g, so at mu 0.05 on a 33 mm lip it
needs about 0.3 N mm at ring 2, which is about 0.002 mNm at sun 1. The
measured ratio in the spin test is only rough: in 1 s of measuring, ring 2
turns about 2 deg, which is close to the slack from 0.25 module backlash.

## Carrier slot, ring 2 top and ring 1 ears

![sections](carrier_slot_section.png)

For sun 1 in, ring 1 held, ring 2 out (`--mode s1-r1-r2`, the default) the
carrier is held in slots (`--hold slot`, the default):

- Ring 1 bottom: a pocket round the bottom plate's rim, `--slot-play`
  (default 0.3 mm) radial play each side, 0.5 mm axial play to the lip. The
  pocket wall stops 0.5 mm under the lowest point P1 can sink to.
- Ring 2 top: ring 2 is one piece. Its top is thicker and holds the same
  pocket round the top plate. Ring 2 turns slowly, so the carrier rubbing in
  it is fine. The carrier and planets go in from below, since the top plate
  (23 mm radius on the default design) passes ring 2's tooth tips (26.7 mm).
  The top face has 6 blind tapped output holes between its inner and outer
  radius, for bolting on the load.
- Ring 1 ears: one per sleeve segment at the bottom of ring 1, sticking out
  past the sleeve, with a tapped hole along the axis. Each sleeve segment
  has a foot on its ear and one screw down through the foot into the ear,
  so ring 1's wall size no longer matters. A longer screw runs on through the
  ear into a housing, which then holds the sleeves and takes the torque.

Screws are sized for the worst case, ring 2 stuck (stalled output), from
the output torque `--tout` (default 5 N*m): ring 2 then takes the output
torque and ring 1 its reaction. Each joint gets the smallest metric size,
steel class 8.8 in printed plastic, whose screw shear and plastic bearing
(`--plastic-yield`, default 46.2 MPa for PETG) both reach `--sf` (default
1.5). The ear screws carry ring 1's torque and the output holes ring 2's.
The web page uses the same code (`split_ring/split_ring_housing.js`).

| Output torque | Ring 1 ear screws | Output holes |
|---|---|---|
| 5 N*m | 4 x M2, SF 12.05 | 6 x M2, SF 8.85 |
| 50 N*m | 4 x M2.5, SF 1.51 | 6 x M3, SF 1.99 |
| 500 N*m | 4 x M8, SF 1.61 | 6 x M10, SF 2.21 |

(`python split_ring_parts.py --tout ...` on the default 12-8-22-14 design.
That only sizes the screws; the gears themselves are sized for the torque on
the web page.)

Other modes fall back to `--hold lips` (carrier between ring 1's bottom lip
and ring 2's top lip, centered by the gears only), with a note.
