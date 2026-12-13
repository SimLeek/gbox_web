# gbox_web

Tools for checking and viewing split ring (compound planetary) gearboxes:
sun 1 drives planet gear P1 inside a fixed ring 1, and each P1 is joined by an
axle to a planet gear P2 that drives ring 2. Each planet may have its own
rotation offset between P1 and P2.

## Files

| File | What it is |
| --- | --- |
| `split_ring_viewer.html` | Interactive 3D viewer. Turns the gears at their exact speeds, checks assembly, planet spacing and tooth phase, and searches tooth counts and drives for a target ratio at a chosen planet count. Input is on stage 1 (sun 1 or ring 1), output on stage 2 (sun 2 or ring 2), and any other member can be fixed. Ratios show as input turns : output turns. |
| `split_ring_model.py` | Builds STL files of a design (both stages, joined planets, rings, suns, optional carrier, optional profile shift) and prints the same checks. |
| `model_example/` | Output of the model script for S1=8, P1=13, S2=15, P2=24, 3 planets. |
| `ratio.py` | Exact ratio for any input, fixed and output member, from the gear speed equations. |
| `check.py`, `best.py`, `sun2.py` | Scripts used to check the original SEAMuscle selector against these rules. |
| `lib/` | Shared code for other gearbox pages: `units.js` (values typed with units, no eval), `materials.js` (printed PLA, PETG, ABS, Nylon, PC), `gear_strength.js` (Lewis bending, Hertz contact), `housing.js` (ring and housing wall stress), `gear_losses.js` (mesh efficiency, speed factor, VDI 2736 tooth heat), `profile_shift.js` (working angle, tip thickness, undercut). |
| `split_ring/split_ring_calc.js` | Split ring loads, strength checks and sizing, used by the viewer and the tests. |
| `tests/` | `node --test tests/*.test.js`. Hand cases, Roark, Hertz, torque and planet balance for every drive, sizing, the Bilateral Drive Gear checks, and the page run without a browser. |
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

Spur gears at 20 degrees. Loads include mesh friction when the friction value is above 0 (see Efficiency and heat).

- Torques with no friction: sum T = 0 and sum T*k = 0, so T_out = -T_in / ratio and T_fix = -T_in - T_out. T_fix is what the housing holds.
- Mesh force per planet: Ft = |T| / (N * r_pitch) * load sharing factor * Kv, the speed factor below.
- Tooth bending (Lewis): stress = Ft / (b m Y). Y from the roymech 20 degree full depth table, load at the tip by default (safer for printed gears) or near the middle. Ring teeth use the rack value. Planet teeth loaded on both flanks get 70% of the limit.
- Surface (Hertz, ISO 6336 form): stress = ZE ZH sqrt(Ft / (b d1) * (u +- 1) / u), + for outside meshes and - for ring meshes.
- Limits, as in freecad.actuators: bending 0.66 * yield, surface 0.5 * tensile strength. Red under 1, yellow under 1.5.
- Each ring wall is checked for ring bending from N planet loads (radial Ft tan 20 and tangential Ft) plus twist T / (2 pi R^2 t), as von Mises, against the bending limit. All gears use one material for now. The housing holds the fixed member's torque.
- Sizing: an Auto module or face width is found by bisection on every tooth and heat check, then an Auto wall by bisection; the two repeat until they settle, since the wall sets the housing skin that sheds heat.
- Not covered yet: impact (application) factors, bolts and bearings, bearing and churning losses, undercut below 17 teeth, minimum printable module, and layer (Z) strength, so print gears and housing flat.

## Efficiency and heat

- Mesh efficiency: eta = 1 - mu * H_V, with Ohlendorf's loss factor
  H_V = pi (u+1) / (z1 u) * (1 - e_a + e_1^2 + e_2^2), u = z2/z1 (negative for a ring).
  Contact ratios use each mesh's shifted tips and working pressure angle (see Profile
  shift). Source: FVA Workbench power loss page (P_VZP = H_V * mu * P, eq. 75). This
  is the same as Matsuki eq. 77-78 below.
- Power flow: the planet is the junction. In the carrier frame, sum T = 0 and
  sum f(T k q) = 0, where f(x) = eta*x when a member drives its mesh and x/eta when
  it is driven. This counts power circulating through the planets, so a high ratio
  can come out far below the mesh efficiencies. Back-drive swaps input and output;
  0% or less means it locks. A free sun 2 carries no torque, so it changes nothing;
  it only matters when it is the input, output or fixed member.
- Checked against Arnaudov and Karaivanov, "Torque method investigation of Wolfrom
  gear trains" (z 18/22/60/63, eta0 0.97 and 0.98): 69.8% here vs 70.8% published,
  and against the closed form for a plain planetary (tests).
- P1 and P2 are one rigid body. "Carrier" means only a free frame with bearings on
  each joined planet's axle: no torque, not in the gear train, ratio and mesh
  efficiency unchanged. The carrier-frame speed used in the equations is just the
  planets' orbit, with or without that frame.
- Twist: the two stages push each joined planet opposite ways around (net zero, since
  nothing else takes torque), a distance b + gap apart. Spur teeth can only shift that
  load b/2 along each face, so with no carrier the page flags that nothing holds the
  planet straight.
- Holding the planets: the body's radial loads give a net force and a tilting moment,
  and only the teeth in the two stage planes push back, so the two plane reactions
  follow from force and moment balance. Per plane, the sun mesh pushes each planet out and the ring mesh
  pushes it in (Ft tan 20 each), and spin throws it out (planet section as a disc at
  pitch diameter, density from the datasheet, at carrier speed). With no carrier, a net
  push in is held by that stage's sun and a net push out by its ring, on both tooth
  flanks (Fsup = |R| / (2 tan 20) each). That member's mesh then rubs with
  loss = N (1 - eta) * 2 Fsup * v, which comes off the output and goes into the heat,
  and Fsup is added to its tooth and wall loads. A floating sun 2 carries no torque but
  is what holds stage 2 in; without it the page flags that nothing does. Tick Carrier
  (or put the carrier in the drive) and the carrier holds the planets instead; its pin
  losses are not counted yet. The carrier is drawn in the 3D view (and `--carrier` adds
  it to the STL output) as a 3 mm plate in the gap between P1 and P2, 0.5 mm clear of
  each gear face, with a hole 0.25 mm over each planet axle and 2 mm of plate round it.
  That makes the gap 4 mm instead of 1 mm, which lengthens the twist arm and the
  housing. To fit a closed plate, split the joined planet at the axle or print it in
  place. Driven efficiency at or below 0% means it locks driven,
  and heat is then not checked.
- Oiled sets friction to 0.04 (VDI 2736 oil value); off sets 0.3 (dry). Typing a friction overrides it.
- Tooth speed: v = r_pitch * |k q| in the carrier frame. Speed factor Kv =
  (3.05 + v) / 3.05, v in m/s (Barth, cast profile, Shigley 14-6a), for printed teeth.
- Heat: VDI 2736 root temperature, T = T_amb + P mu H_V (k / (b z (v m)^0.75) ED^0.64
  + R/A), k = 2100 (the guideline's POM/PA value), ED = 1. The housing term R/A is taken
  as 1 / (h A): all loss leaves through the housing skin (outer cylinder plus ends) at h
  W/m^2K. Still air is about 10; 0 means open gears. Sun and ring take the loss of all N
  meshes. The joined planet is one heat body: the loss of its four meshes over the
  cooling terms of both its gears. The constant depends on the gear pairing, not the plastic: 2100 for
  plastic on plastic (900 for plastic on steel), so no PETG-specific value exists. Open
  gears (h = 0) keep only the tooth-to-air term, the guideline's fit for gears running
  in free air, which includes the air the spinning gears move.
- Heat limit: heat deflection temperature at 0.455 MPa where the datasheet gives it,
  else glass transition (PETG 76.2 C, Nylon 89.2 C, PC 104.5 C, PLA 60 C, ABS 97 C).
- Friction: VDI 2736 dry values are 0.28 (POM/POM) to 0.40 (PA/PA); oiled about 0.04.

## Profile shift

- Free shifts: sun 1, P1, P2 (modules, 0 to 1). The reference center distances of all
  four meshes already match, so the working center distance is the same for all only
  if every mesh has the same working pressure angle aw. That fixes the rest:
  ring 1 x_r1 = x_s1 + 2 x_p1, sun 2 x_s2 = w (S2 + P2) - x_p2, ring 2 x_r2 = x_s2 + 2 x_p2,
  with w = (x_s1 + x_p1) / (S1 + P1) and inv aw = inv 20 deg + 2 tan 20 deg w. Center
  distance grows by cos 20 / cos aw. Sun and planet tips are cut back to keep 0.25 m
  root clearance. A ring shift moves the ring teeth outward (ISO 21771 with the ring's
  sign flipped), so the ring space at the pitch circle is pi/2 + 2 x tan 20 modules.
- Best shift (on by default) tries shifts 0 to 1 in steps of 0.1 and keeps the one with
  the best driven efficiency, then back-driven, that has: no undercut (x >= 1 - z
  sin^2 20 / 2), tips at least 0.25 m thick, contact ratio 1.1 or more, planet tips a
  quarter module apart, and no gear past 2 modules (the range the Bilateral Drive Gear
  design used). Only positive shifts, so the unshifted Lewis and Hertz checks stay on
  the safe side. A 2D check of the shifted STL outlines (planet inside the ring hole, no
  overlap with the sun) finds the same backlash as unshifted teeth.
- Search: the Rank by slider weighs ratio error against efficiency, w from 0 to 100%.
  Left (0%) lists the closest ratios, with eff% on the first 30 rows. Anything above 0
  ranks every design within 2% of the target by (1 - w) x ratio error + w x efficiency
  lost (best shift, friction from Size and strength), so at 50% a 1% ratio error costs
  the same as 1% efficiency. Default 50%.

## Checked against the Bilateral Drive Gear

The Bilateral Drive Gear (BDG) is a 3K gearbox with the split ring's layout and no
sun 2: sun 1 in, ring 1 fixed, ring 2 out. Matsuki, Nagano, Fujimoto, "Bilateral Drive
Gear - A Highly Backdrivable Reduction Gearbox for Robotic Actuators", IEEE/ASME
Trans. Mechatronics 24(6), 2019, doi 10.1109/TMECH.2019.2946403
(https://scispace.com/pdf/bilateral-drive-gear-a-highly-backdrivable-reduction-gearbox-59z8d2poeq.pdf).
`tests/bdg.test.js` holds these checks.

- Power flow (their equations, written in ASCII): forward
  eta = (1 + ea eb I1)(1 - I2) / ((1 + I1)(1 - eb ec I2)) (eq. 64, I2 < 1),
  eta = ec (eb + ea I1)(1 - I2) / ((1 + I1)(eb ec - I2)) (eq. 67, I2 > 1), and back-drive
  eta' = (1 + I1) ea (eb ec - I2) / (ec (ea eb + I1)(1 - I2)) (eq. 75), with
  I1 = zr1/zs and I2 = zr1 zp2 / (zr2 zp1); ea, eb, ec are the sun 1, ring 1 and ring 2
  mesh efficiencies. The junction solver here gives the same numbers to 1e-9 for every
  set in the test.
- Mesh (eq. 77-78, in ASCII): eta_i = 1 - mu pi (1/z_i1 + sgn_i / z_i2) eps_i with
  eps_i = e_i1^2 + e_i2^2 - e_i1 - e_i2 + 1. Same as Ohlendorf's H_V above.
- Friction: the same group assumes tooth friction 0.1 (KAKEN report 15K13854,
  https://kaken.nii.ac.jp/ja/file/KAKENHI-PROJECT-15K13854/15K13854seika.pdf).
- Uncorrected teeth: "The drive efficiency of the same gearbox with uncorrected teeth
  is 68.5%." Unshifted sets near their 96.2:1 come out 68% to 71% here at friction 0.1.
- Shifted: their first prototype's mesh efficiencies were 97.7%, 99.6% and 99.7%, and
  "The average of the forward- and backward-driving efficiencies was 89.0% and 85.3%".
  Their tooth table is not in the open copies, so the test uses 12-39-21-40 (98.8:1, 3
  planets): best shift gives 98.1%, 99.7%, 99.7% meshes and 92.6% / 92.3% at friction
  0.1. That counts meshes only; their measured numbers include bearings and grease
  ("we applied the grease with NLGI no.2 in this gearbox").
- Their 102.1:1 version measured 89.9% forward and 89.2% back (MONOist,
  https://monoist.itmedia.co.jp/mn/spv/1901/31/news058.html).

## Running

Viewer: open `split_ring_viewer.html` in a browser (it loads three.js from
cdn.jsdelivr.net).

Model script (needs numpy; matplotlib only for `--png`):

```
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --png
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --angle 90
python3 split_ring_model.py --s1 8 --p1 13 --s2 15 --p2 24 --n 3 --carrier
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
