# gbox_web

Tools for checking and viewing split ring (compound planetary) gearboxes:
sun 1 drives planet gear P1 inside a fixed ring 1, and each P1 is joined by an
axle to a planet gear P2 that drives ring 2. Each planet may have its own
rotation offset between P1 and P2.

## Files

| File | What it is |
| --- | --- |
| `split_ring_viewer.html` | Interactive 3D viewer. Turns the gears at their exact speeds, checks assembly, planet spacing and tooth phase, and searches tooth counts and drives for a target ratio at a chosen planet count. Input is on stage 1 (sun 1 or ring 1), output on stage 2 (sun 2 or ring 2), and any other member can be fixed. Ratios show as input turns : output turns, to 7 digits, with the error in %, ppm or ppb. Can hold ticks which members the housing may fix (default ring 1, ring 2, carrier; sun 1 needs the motor shaft, sun 2 the end cover). The STL files button downloads one zip: a binary STL per part (as made, assembled at angle 0, in mm; bought screws and needle bearings left out), each solid checked closed, and parts.csv with each part's material and volume. |
| `split_ring_model.py` | Builds STL files of a design (both stages, joined planets, rings, suns, optional mid-plate or end-plate carrier with pins, optional sun 2 holder pin and cap, optional profile shift) and prints the same checks. |
| `model_example/` | Output of the model script for S1=8, P1=13, S2=15, P2=24, 3 planets. |
| `ratio.py` | Exact ratio for any input, fixed and output member, from the gear speed equations. |
| `check.py`, `best.py`, `sun2.py` | Scripts used to check the original SEAMuscle selector against these rules. |
| `lib/` | Shared code for other gearbox pages: `units.js` (values typed with units, no eval), `materials.js` (printed PLA, PETG, ABS, Nylon, PC; metal pins), `gear_strength.js` (Lewis bending, Hertz contact), `housing.js` (ring and housing wall stress), `gear_losses.js` (mesh efficiency, speed factor, VDI 2736 tooth heat), `profile_shift.js` (working angle, tip thickness, undercut). |
| `split_ring/split_ring_calc.js` | Split ring loads, strength checks and sizing, used by the viewer and the tests. |
| `tests/` | `node --test tests/*.test.js`. Hand cases, carrier bearing loads and pin sizes, Roark, Hertz, torque and planet balance for every drive, sizing, the Bilateral Drive Gear checks, and the page run without a browser. |
| `split_ring_parts.py` | Builds the printable parts of one design as separate STL files: ring 1 and ring 2 with retaining lips, the 4-piece sleeve that screws ring 2's holder to ring 1, the one-piece carrier with its pins, each planet and its brass lining, sun 1, sun 2, the sun 2 pin and cap, and the screws (sized by `--tout` and `--sf`). `--old` builds the layout from before the sleeve (no lips, no sleeve). |
| `split_ring_physics.py` | Loads those parts into Bullet (pybullet). `hold` turns ring 1 through roll, pitch, yaw, onto its side and a tumble and checks that no part leaves its place. `spin` drives sun 1 and adds up friction power at every contact, by part pair. |
| `split_ring_genesis.py` | The `hold` and `flip` tests in Genesis, with see-through parts (`--view`, `--opacity`). Works in meters (parts scaled by 0.001) and turns gravity instead of ring 1. |
| `derivations/` | `ring.py` derives the ring wall formulas (sympy); `ring_fe.py` checks them with a frame model (numpy); `bore_spread_fd.py` checks the bore hot spot series with a finite volume grid (numpy, scipy). |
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
- Not covered yet: impact (application) factors, churning losses, undercut below 17 teeth, minimum printable module, and layer (Z) strength, so print gears and housing flat.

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
  is what holds stage 2 in; without it the page flags that nothing does. Pick a
  carrier (or put the carrier in the drive) and the carrier holds the planets instead
  (see Carriers).
- Lock vs spin drag. Bearing and holding losses are split in two: the part that grows
  with torque (the same loss with the planets' spin load taken out, or the whole loss
  when spin lowers it) and spin drag (planets flung out at carrier speed), which does
  not grow with torque. Only the torque part can lock it: eta_t = mesh efficiency -
  torque part / mesh input power; at or below 0 it locks driven, and the page shows a
  failing "Locks" check (SF = mesh efficiency / torque part share) instead of the heat
  checks. Otherwise driven efficiency = P_out / (P_in,mesh + all bearing and holding
  losses), spin drag included, and every heat check runs. Back-driven uses the torque
  part only (spin drag is gone at a standstill, where self-locking is decided).
- Input vs output torque. Both follow the driven efficiency after every loss: output =
  input x ratio x driven efficiency. Tooth friction is in the tooth torques; bearing,
  holding, air, oil and sleeve losses are paid by the input. Output given: the teeth
  carry it and the input torque is P_in / input speed. Input given: the teeth get what
  is left after those losses (solved by the secant method); if the losses at no load
  already take it all, a failing "Locks" check says it stalls. The input shaft and the
  stuck-ring-2 housing load use that input torque.
- Air drag (windage). Each turning part is a free disk, both faces: power =
  0.5 Cm rho w^3 R^5 (minus Ri^5 for a ring), Cm = 3.87 / sqrt(Re) laminar,
  0.146 / Re^0.2 above Re = 3e5, Re = w R^2 / nu, air at 20 C (rho 1.2 kg/m^3, nu
  1.5e-5 m^2/s). Parts: both suns and rings at their own speeds, each planet (P1 and P2
  at the planet's own spin), and the planets' orbit as a disk out to the planet tips at
  carrier speed. Source: DTIC AD0766083, quoted as printed (OCR): "giving a moment
  coefficient Cm = 3.87/R n/2." (Cochran, laminar), "which yields a moment coefficient
  Cm = 0.146/Rn 1/5" (von Karman, turbulent), "Reynolds number, Rn = wR2/V". It is spin
  drag: it costs efficiency and heat, never locks. A real housing traps air that turns
  with the gears, so this is high. Size check, NASA TM 81426 (jet-oiled spur gears, so
  more than air alone): "Windage reaches a maximum of 8 percent of the system loss at
  maximum speed for the 10-cm pinion" and "and 18 percent for the 41-cm pinion."
- Sliding tooth loss does not change with size at a fixed torque and speed: tooth force
  goes as T / r and sliding speed as w m, so F v goes as T w m / r = T w 2 / z. That is
  why mesh efficiency is a fixed 1 - mu H_V. What makes bigger gears more efficient is
  the planet pins and needles (fixed size, less force), until air drag (R^5) turns it.
- Oil churning. "Oil bath, %" is the oil depth over the ring bore, axis level (0 =
  oil film only: grease, mist or a few drops, no churning); "Oil, cSt" its viscosity
  hot (32 = ISO VG 32 at 40 C), density 870 kg/m^3. Each part that dips loses
  C_ch w, C_ch = 0.5 rho w^2 Rp^3 Sm Cm, from Changenet and Velex, "Housing
  Influence on Churning Losses in Geared Transmissions", J. Mech. Des. 130, 062603
  (2008): "the churning torque Cch has been expressed in terms of a dimensionless
  torque Cm as" (eq. 1); eq. 2a, Re_c up to 6000: Cm = 1.366 (h/Dp)^0.45 (V0/Dp^3)^0.1
  Fr^-0.6 Re^-0.21; eq. 2b, Re_c from 9000: Cm = 3.644 (h/Dp)^0.1 (V0/Dp^3)^-0.35
  Fr^-0.88 (b/Dp)^0.85; between, "a linear interpolation between the two formulas is
  employed." (The PDF text garbles the equations, so they are written out here.) Fr = w^2 Rp / g, Re = w Rp^2 /
  nu, Re_c = w Rp b / nu. Sm = both face segments under the oil plus the dipped rim
  arc. Parts: suns, rings at their own speed, each planet averaged over 24 orbit
  positions at its own spin, and the planets' orbit as a disk out to the planet tips
  at carrier speed, face both stages, scaled by the share of that disk the planets
  fill. Limits: the formulas are fits to single spur gears in a box, not planet sets;
  the orbit term is an estimate; oil flung to the walls at speed (which lowers the
  real level) and oil heating are not modeled. It is spin drag: efficiency and heat,
  never a lock.
- Not counted: polymer hysteresis and rolling (EHL) loss in the oil film.
- Inertia and speed-up. Each part is a solid (or ring) cylinder of the gear material at
  its pitch (or root and wall) size; at the motor shaft it counts J (w_part / w_motor)^2,
  and each planet adds its orbit m cd^2. Steady efficiency does not depend on it. With
  motor power P at full speed w_m (torque T = P / w_m held from 0 up, empty = the power
  this design needs), rotor inertia and load inertia (at the output, times ratio^2 at
  the motor), no load torque: J dw/dt = T - c w^2, c = spin and air drag at full speed
  / w_m^3 (both grow about as w^3). Speeding up, what is behind the teeth costs J /
  eta_t; braking with the same torque, it pushes back at the back-driven efficiency (0
  if it self-locks). Closed forms: t_up = J / sqrt(T c) atanh(w_m sqrt(c / T)),
  t_down = J / sqrt(T c) atan(w_m sqrt(c / T)). "Never" when friction takes 99% of the
  torque or the motor cannot beat the drag at full speed.
- Sizing never stops on a locked size: a locked size ranks under every size that turns.
  When no size reaches the target, the page names the reason: locked at every size, or
  too hot (which part, how hot at best, and the limit), or the check that falls short.
- Oiled (on by default) sets friction to 0.04 (VDI 2736 oil value); off sets 0.3 (dry). Typing a friction overrides it. The default design (8-13-15-24) locks when driven dry, so the page now starts oiled.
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

## Carriers

The carrier select has three choices. Both carriers are free frames: no torque, ratio
and mesh efficiency unchanged. They differ in how they hold each joined planet.

- Mid plate: a 3 mm plate in the gap between P1 and P2, 0.5 mm clear of each face,
  a hole 0.25 mm over each planet axle (axle radius 0.8 x the smaller planet root
  radius), 2 mm of plate round it. The gap grows to 4 mm. To fit it, split the
  planet at the axle or print in place.
- Ends + pins: a 3 mm plate under stage 1 and one over stage 2 (0.5 mm clear), a
  metal pin through a bore in each joined planet, bore 0.2 mm over the pin. The gap
  stays 1 mm; the plates add 2 x 3.5 mm to the housing length. Blank pin = the
  smallest common size (1.5 to 30 mm) that meets the target SF.

Loads. Per planet, each stage's teeth (and spin) push it with a sideways force spread
over that face. With a free carrier the two stages push it opposite ways around, so
the carrier must hold a moment M = F x (b + gap) as well as the net force. The bearing
is a stiff shaft in a stiff bush of length Lb with a linear pressure
p(z) = -F/Lb - 12 M z / Lb^3 (force and moment balance). Lb = 3 mm for the mid plate,
2b + gap for the pin (the planet turns on the pin along its whole length).

Friction. Plain bearing friction moment = mu x r x normal load: "The magnitude of this
moment will be equal to the magnitude of the friction force times the radius of the
shaft." (Penn State Mechanics Map, Bearing Friction,
https://mechanicsmap.psu.edu/websites/7_friction/7-5_bearing_friction/bearingfriction.html).
Loss = N mu r |w_planet| x integral |p| dz, mu = the page's friction, r = axle radius
(mid) or bore radius (pin), w_planet = planet spin in the carrier frame. For a pure
moment, integral |p| dz = 3 M / Lb, so the short mid plate on the wide axle pays twice:
short Lb and large r. The loss comes off both efficiencies and goes into the heat.

Checks on the page:
- Bearing pressure: peak p / (2 r), against the gear material's bending limit.
- Planet axle / tube between the stages: bending (from the load distribution) and the
  torque the planet passes from stage 1 to stage 2, r_P2 x |F_r2 - F_s2|, by von Mises.
  Tube = axle with the bore removed.
- Pin bending (pins): pin held at the plates' mid planes, 32 M / (pi d^3) against the
  pin material's yield (Pin material, below).
- Rim under the planet teeth (pins): AGMA 2001 rim thickness factor
  K_B = 1.6 ln(2.242 / m_B) for m_B < 1.2, else 1; m_B = (root radius - bore radius) /
  whole tooth depth. P1 and P2 bending stress are multiplied by K_B. Background: Bibel,
  Reddy, Savage, Handschuh, "Effects of Rim Thickness on Spur Gear Bending Stress",
  NASA TM-104388 (https://ntrs.nasa.gov/citations/19910014187): "Below this value, the
  tensile stress rises with further reductions in rim thickness." (their value: a backup
  ratio of about 0.7).
- Pin range: smallest pin that keeps the pin and its bore pressure at the target, to
  the largest that keeps the planet rim (or K_B = 1) and the tube at it.
- Free tilt: diametral play / bearing length. Mid plate: 0.5 / 3 mm = 9.5 deg, 1.7 mm
  at the face ends of an 8 mm face, so the teeth meet at their ends before the plate
  holds. Pin: 0.2 / 17 mm = 0.67 deg. Flagged above 0.1 mm at the face ends.

Published background on carriers: a flexible-pin paper notes that a cramped carrier
"becomes soft", that "Planet gear (blue) does tilt if a simple cantilevered pin (grey)
is used (left).", and lists a "Flexible conventional planet pin supported on both
sides" among pin designs (AGMA / Gear Technology,
https://ik.imagekit.io/agmamedia/gt/issues/0524x/flexible-planet-pins-for-high-torque-epicyclic-gears-experience-with-design-manufacturing-and-application.pdf).
A carrier patent: "Flexibility of the planet carrier is critical to the alignment of
the planet gear meshes." (US 8,827,863, https://patents.justia.com/patent/8827863).
Neither covers a split ring's opposed stage forces; the numbers above come from the
balance, not from those papers.

Results, OD 120 mm locked, PETG, 4 planets, no sun 2, oiled (mu 0.04), 5 Nm out, sun 1
in, ring 1 fixed, ring 2 out (driven / back-driven):

| Design | rpm | None | Mid plate | Ends + pins |
|---|---|---|---|---|
| 19-37-23-38 | 1000 | 79.4% / 77.9% | locks | 83.2% / 82.1% (2 mm pin) |
| 19-37-23-38 | 10000 | 90.7% / 90.1% | locks | 86.4% / 85.5% |
| 12-8-22-14 | 1000 | 23.6% / locks | locks | 48.9% / 23.5% (2 mm pin) |
| 12-8-22-14 | 10000 | 0.2% / locks | locks | 38.1% / 7.4% (2.5 mm pin) |

"None" leaves the planets unheld against twist (flagged), so it is not a build option.

### Materials: gear, pin, carrier

Three materials: the printed gears, the metal pins (carrier pins and the sun 2 pin), and
the carrier end plates (printed like the gears, or a metal). A bore lining, if used, is a
fourth metal. Metal values are the makeitfrom.com "Tensile Strength: Yield (Proof)",
"Thermal Conductivity", "Elastic (Young's, Tensile) Modulus" and "Poisson's Ratio" rows
(Ctrl+F those names on each page):

| Metal | Yield | Conductivity | E | Poisson | Page |
|---|---|---|---|---|---|
| Steel S235 | "200 to 220 MPa" (200 used) | "49 W/m-K" | "190 GPa" | "0.29" | https://makeitfrom.com/material-properties/EN-1.0038-S235JR-Non-Alloy-Steel |
| Stainless 304 | "230 MPa" | "16 W/m-K" | "200 GPa" | "0.28" | https://www.makeitfrom.com/material-properties/Annealed-304-Stainless-Steel |
| Brass C360 | "140 MPa" | "120 W/m-K" | "100 GPa" | "0.31" | https://www.makeitfrom.com/material-properties/Half-Hard-H02-C36000-Brass |
| Copper C110 | "260 MPa" | "390 W/m-K" | "120 GPa" | "0.34" | https://makeitfrom.com/material-properties/Half-Hard-H02-C11000-Copper |
| Aluminum 6061-T6 | "270 MPa" | "170 W/m-K" | "69 GPa" | "0.33" | https://www.makeitfrom.com/material-properties/6061-T6-Aluminum |

Every metal part (pin, carrier plates, lining) defaults to brass: corrosion resistant,
and with every metal part brass there is no galvanic pair between them. The calc also falls back to brass for a pin with no material given.
Hardened dowel pins are much stronger: type their yield under Pin Material Overrides.
Printed plastic conductivity (100% infill, about 22 deg C): PLA 0.182, PET-G 0.198, ABS
0.172 W/mK, Table 5 of "Experimental Investigation of Thermal Conductivity of Selected
3D-Printed Materials" (https://pmc.ncbi.nlm.nih.gov/articles/PMC12428860/). Nylon and PC
were not in that study: 0.2 W/mK is assumed; override it under Gear Material Overrides.
Carrier Material Overrides sets the plate conductivity.

### Bore lining

Lining = a metal tube pressed into each planet bore; the pin turns inside it (page:
Lining and Lining, mm; model: `--lining`). The pin bore stays pin + 0.2 mm; the hole in
the plastic grows by twice the wall. So the planet rim under the teeth (AGMA K_B), the
planet tube between the stages and the largest pin that fits all use the plastic hole,
and the pressure on the plastic is spread over the lining's outside (peak / (2 r_hole)).
Friction (and so the heat made) stays at the pin radius.

### Max efficiency

The Max efficiency button at the top of Size and strength changes only what is unlocked:
module 1 (unless module or outer diameter is locked) and face width (unless locked). It
finds the highest driven efficiency where every gear, pin, bearing and heat check still
meets the target SF and the drive does not lock, then the wall is sized as usual. The
lock buttons are not touched; the chosen sizes hold until any other input or lock
changes. Among sizes within 0.1% of the best efficiency it takes the least material
(module^2 x face), and it never ends below the efficiency it started from. Module is
searched within 5x of the sized one, face width 2 to 80 mm.

Efficiency against size is mostly one hill, but pin and needle sizes come in steps, and
the best point usually sits on a check's limit, so a log grid finds the hill and a
pattern search climbs it (a fine grid never beat it by more than 0.2% in the tests).
The chart under the button shows the best efficiency at each outer diameter; tap a point
to take that size instead.

Size changes bearing losses and air drag, not tooth friction, so the gain is large only
where pin friction dominates, and air drag (R^5) caps it. Start = page sizing (smallest
that passes), target SF 1.5, 5 Nm out, air drag counted. Speed-up = 0 to full speed with
the start design's power, no rotor, no load:

| Design | Face locked 8 mm | Face free | Speed-up, start to Max (face free) |
|---|---|---|---|
| 1,000 rpm, PETG 4 planets 23-39-25-37 plain, oiled | 77.8% to 90.0%, OD 90 to 306 mm | 90.0%, OD 343 mm | 0.008 to 1.09 s |
| 1,000 rpm, PETG 4 planets 22-40-25-39 plain, dry | 48.3% to 57.8%, OD 185 to 340 mm | 58.2%, OD 478 mm | 0.21 to 1.34 s |
| 1,000 rpm, default 8-13-15-24, oiled | 25.4% to 30.5%, OD 131 to 303 mm | 30.6%, OD 318 mm | never (friction) to 8.7 s |
| 10,000 rpm, PETG 3 planets 9-39-10-26 plain, oiled | 91.9%, no change | 92.1%, OD 156 to 176 mm | 0.12 to 0.17 s |
| 10,000 rpm, PETG 3 planets 11-40-14-34 needle, dry | 73.7%, no change | 73.7%, no change | 0.29 s |
| 10,000 rpm, PETG 3 planets 11-40-14-34 needle, oiled | 95.0%, no change | 95.1%, OD 172 to 112 mm (module 1.11 mm, face 14 mm) | 0.25 to 0.077 s |
| 10,000 rpm, nylon 4 planets 18-34-23-37 needle, oiled | 88.5%, no change | 91.8%, OD 190 to 89 mm (module 0.94 mm, face 20.4 mm) | 1.34 to 0.16 s |

At 10,000 rpm the best designs are small: air drag and heat cap the size, and a fine
module with a wide face wins, which also cuts inertia. At 1,000 rpm the gain comes from
3 to 4x the diameter, and the planets' inertia then makes speed-up 6 to 140x slower.
Dry designs stay near their tooth friction limit (about 74% for 11-40-14-34).

### Oil bath at 10,000 rpm

Same designs, oiled (mu 0.04), 32 cSt, module and face free. Start = page sizing:

| Design | Bath 0% | 10% | 25% | 50% |
|---|---|---|---|---|
| PETG 3 planets 9-39-10-26 plain | 91.9% to 92.1%, OD 176 mm | 89.8%, OD 153 mm | no size passes (pin heat) | no size passes |
| PETG 3 planets 11-40-14-34 needle | 95.0% to 95.1%, OD 112 mm | 91.1% to 94.1%, OD 87 mm | 75.5% to 92.5%, OD 56 mm | 76.1% (too hot) to 89.5%, OD 44 mm |
| Nylon 4 planets 18-34-23-37 needle | 88.5% to 91.8%, OD 89 mm | 78.4% to 88.2%, OD 93 mm | no size passes | no size passes |

A bath costs most where planets orbit fast; the best sizes shrink as it deepens. Those
picks use modules of 0.43 to 0.55 mm. With "Smallest module" at 0.8 mm (the page
default), the needle design at a 25% bath picks 92.0%, OD 81 mm, module 0.80 mm, face
22 mm, and at 50% no size passes.

- Smallest module: both stages stay at or above it in sizing and in Max efficiency
  (module 1 at least the floor x (S2+P2)/(S1+P1) when stage 2 is the finer one). A
  typed module under it is flagged. Auto (open lock): the module "Min nozzle/bit" can
  make on the design's own teeth and shifts; locked and empty, no floor. A locked shaft
  size raises it so sun 1's root keeps a smallest wall around the shaft.
- Max diameter and Min nozzle/bit (search box): set the auto tooth range. Fewest teeth:
  where the tool limit per mm of module reaches 2/3 of a 40-tooth set's (12 printed, 9
  CNC; fewer teeth need shifts against undercut, which sharpen the tips). Most teeth: the
  ring whose root fits the diameter, less the sleeve and ear build, at the smallest
  module the tool makes. Search keeps only gears whose module fits, and with a max
  diameter Best shift picks the most efficient shift the tool can still make (the most
  efficient ones, about 0.5 to 0.7, leave tips too sharp for small printed gears).
  A resin printer's "nozzle" is its pixel or laser spot: Formlabs gives "desktop MSLA,
  50 um pixel size" (Form 4), "laser-powered SLA with 85 um spot size" (Form 3+) and
  "19 x 24 um pixel size" (a 12K MSLA), from
  https://formlabs.com/blog/sla-3d-printing-pixel-size/ (um is the micrometre sign
  there). Its smallest printed feature is still far larger than one pixel.
- Max diameter also caps Size and strength: with the outer diameter on auto, a size whose
  body is over it is sized again at the outer diameter that brings the body down to it
  ("<= 25 mm max diameter" under the outer diameter), and the checks show what fails
  there. Max efficiency only picks sizes inside it.
- Own-weight sag, by beam formulas (no FEA). Held sideways, the body is a tube fixed at
  ring 1's ears carrying the gear stack's weight, and each planet a beam between its
  carrier plates; held upright, each sun and planet rim is a strip fixed at its shaft or
  pin. The tilt across each face, against the teeth's own give under the load (ISO 6336's
  rough mesh stiffness, 20 N/(mm um) for steel, scaled by E), gives a face load factor
  (1 + f / 2y while the whole face touches, sqrt(2 f / y) past that) on bending and on
  flank pressure. A long, thin gearbox then fails on its own sag; shown as "Own-weight
  sag" and as a "x K: own-weight sag" line on the checks it raises.
  Sag is also a check of its own per stage, whatever the load: the tilt across the face
  against the tip clearance (0.25 module), past which one end of the teeth runs tip into
  root and the other loses contact.
- The Size and strength red bar names the worst failing check of the size shown
  ("Fails at this size: ..."), not only its red row, and says when the driven
  efficiency is under 5% ("Nearly locks").
- Housing thicknesses go with the module: the carrier plates (3 mm at module 1), ring 1's
  bottom lip (2 mm), the sleeve (3 mm, at most 1.5 x the ear screw) and its groove
  (1.5 mm, at most 0.75 x the screw), each at least the smallest wall (the plates 0.8
  mm). Small gearboxes get thinner, big ones thicker; the 130 motor gearbox went from
  33 to 27.4 mm tall and 24.4 to 22.6 mm across. A new check holds each plate's pin
  bearing pressure (pin reaction over pin diameter x plate thickness). The pin's lever
  stays as with a 3 mm plate: a stiff pin in a thick plate bears near its inner face.
  The search's teeth range still uses the module 1 sleeve, so it is a little cautious.
- Every box with a unit in its label takes units, through lib/units.js as before: any
  length (28, 28mm, 28 mm, 1.1 in, 2.8 cm) in every mm box, mN*m in torque, and s, min
  or h for times, W, kW or hp for power, kg*cm^2, g*cm^2 or kg*m^2 for inertia, cSt or
  mm^2/s for oil, and % for the oil bath. Max diameter, Min nozzle/bit, the pin and the
  lining had skipped it.
- SLA/EDM (search box, with a lock): open = auto, on only when the typed nozzle or end
  mill leaves no room in the max diameter, or a search finds nothing with it. On, the
  search and the auto nozzle or end mill use the largest fine size that fits: resin
  spots of 0.024 to 0.085 mm for print, wire EDM for CNC. EDM wire "ranges in diameter
  from 0.0008 to 0.013 inch" (0.02 to 0.33 mm), and "A wire with a diameter of 0.0008
  inch will produce a 0.00044-inch radius in a corner", so a wire fills roots like an end
  mill 1.1 times its size
  (https://www.mmsonline.com/articles/buying-a-wire-edm-wire-considerations). Resin walls
  stay at least 0.4 mm, Formlabs' "Recommended: 0.4 mm/400 microns"
  (https://formlabs.com/support/Design-Specs/). Auto Teeth to stays at most 40, since a
  fine tool in a roomy body allows 100 or more and 60 already takes about 16 s to search.
- Shaft and Sun 1 root min (search box, with locks): the search leaves out gearboxes
  whose sun 1, at the largest module that fits the max diameter, can't hold the motor
  shaft. Root min = shaft at its widest + shaft fit + 2 walls of 2 smallest walls each,
  the wall the shaft check already asked for; the shaft check now counts the fit too.
  The search box's Shaft is the input shaft's size (typing or locking either sets
  both); open = auto, 2 mm, the smallest standard size. Sizing keeps sun 1's root at the
  root min whenever sun 1 is the input.
- Screws: M1 to M12 (M1 to M1.4 cheese head DIN 84, M12 socket head). Auto picks the
  smallest that reaches the target SF; a locked size that doesn't shows a red bar with
  the screw boxes. Screw edge and the sleeve, groove and foot sizes scale with the screw,
  and the carrier plate rim with the pin (1 mm and 1.2 mm pins added).
- Speed-up min and max: a check that passes only when 0 to full speed takes between
  them (with the Motor, Rotor and Load inputs, or the power this design needs). Max is
  for fast response, min for momentum. Sizing and Max efficiency keep to it.
- Oil film vs dry lube: "Oiled" with a 0% bath means a thin oil film on the teeth, at
  mu 0.04 (the VDI 2736 oil value), no churning. A PTFE dry film is not that: "Depending
  on the material selected, the coefficient of friction ranges from 0.05 to 0.20."
  (Machine Design, "Dry-film lubrication: PTFE"). To model it, untick Oiled and type mu
  0.05 to 0.2.

![oil bath at 10,000 rpm](docs/oil_bath.png)

### Needle bearings

Planet bearing: Needle puts a drawn cup needle bearing (bought, caged HK series) in
each planet, one centred in each stage's face, in place of the plastic on the pin; the
3D view draws each as a plain tube (Bearings box). The pin is the bearing's inner
raceway, so it must be hardened steel: Schaeffler, "The requisite minimum surface
hardness of 670 HV is valid for raceways"
(https://medias-at.schaeffler.com/en/drawn-cup-needle-roller-bearings). The plastic hole
is the cup's outside diameter D; a lining is not used. Sizes, from the Koyo product pages
(https://www.jtekt.co.jp/products/bearing/en/p/detail/?pno=HK0810 and the same page for
each):

| Bearing | Fw x D x C, mm | Cr, N | C0r, N | Limit grease / oil, rpm |
|---|---|---|---|---|
| HK0306 | 3 x 6.5 x 6 | 1600 | 1140 | 30000 / 46000 |
| HK0408 | 4 x 8 x 8 | 1880 | 1380 | 25000 / 39000 |
| HK0509 | 5 x 9 x 9 | 2520 | 2070 | 23000 / 36000 |
| HK0608 | 6 x 10 x 8 | 2340 | 1950 | 22000 / 33000 |
| HK0810 | 8 x 12 x 10 | 3950 | 4070 | 20000 / 31000 |
| HK1010 | 10 x 14 x 10 | 4780 | 5510 | 19000 / 29000 |
| HK1210 | 12 x 16 x 10 | 4960 | 6080 | 18000 / 28000 |
| HK1512 | 15 x 21 x 12 | 7490 | 9110 | 14000 / 21000 |

- Load: each stage's force acts at its face middle, where its bearing sits, so each
  bearing carries its own stage's force (teeth plus spin).
- Friction: JTEKT table 8-1, "Needle roller and cage assembly | 0.0020～0.0030"
  (https://www.jtekt.co.jp/products/bearing/en/support/bearing-knowledge/8-4000.html);
  0.003 is used. Loss = N x 0.003 x (Fw / 2) x |w_planet| x (P1 + P2).
- Checks: static load (C0r / P), rating life L10 = 10^6 / (60 n) (Cr / P)^(10/3) hours
  against the Life, h target (SF = (L10 / target)^0.3, an SF on load), speed against the
  oil limit when oiled (friction below 0.1), else the grease limit, plastic pressure
  P / (D C). The smallest size that fits inside one face and meets the target is used.
- Heat: the bearing loss goes in at the pin like the plain bearing's, with the steel cup
  taken as a lining that spreads it round the bore.
- Not modeled: the cup's press fit in printed plastic (the maker lists bore tolerances
  for steel, aluminium and magnesium housings only) and oil churning.

10,000 to 60 rpm (target 1/166.67, 5 Nm out, page search, PETG, 3 planets, sun 1 in,
ring 1 held, ring 2 out; plain bearings use the default brass lining):

| Friction | Plain | Needle |
|---|---|---|
| dry 0.3 | locks when small, too hot when big (pin bore 160 deg C or more, PETG limit 76.2) | 11-40-14-34, 1/163.5, 73.8%, hottest 48 deg C |
| oiled 0.04 | 9-39-10-26, 1/165.3, 92.1%, hottest 44 deg C | 11-40-14-34, 1/163.5, 95.3%, hottest 29 deg C |

30,000 to 60 rpm (1/500) still fails with needles, dry or oiled, in PETG, nylon and PC:
at these tooth speeds the planet teeth fail in bending at small modules and the bearings
run too hot at large ones. A 3:1 first stage to 10,000 rpm, then the 1/166 above, works.

### Pin hot spot

The pin's rubbing heat (the carrier bearing loss / N) starts where the pin touches the
bore: a line along the bore, as wide as the Hertz contact of a cylinder in a bore,
a = sqrt(4 w R / (pi E*)), R = r_pin r_bore / (r_bore - r_pin), 1/E* = sum (1 - nu^2)/E,
w = the peak line load. On printed plastic that line covers about 17 deg of the bore;
on a metal lining about 3 deg. Two ways out, solved together as two nodes (bore, planet
tooth root) above the housing air (ambient + housing rise):

- Along the pin: uniform heating over the planet length H = 2b + gap, then a further
  a - H/2 to each plate's mid plane: R = (H/8 + (a - H/2)/2) / (k_pin A). Then through
  the carrier plate from the pin out to the plate rim around it,
  ln(r_rim / r_pin) / (2 pi k_plate t), and off both plate faces (each pin's share of
  the plate area) at the housing cooling value (10 W/m^2K if 0). Two plates in parallel.
- Through the planet: from the contact line through the lining (if any) and the plastic
  to the smaller planet root, held at one temperature. Exact 2D solution by Fourier modes
  (boreSpread): mode n of the inflow, sin(n phi0)/(n phi0)/(pi r1), times that mode's
  surface impedance, the plastic's r_L/(k_p n) (1 - rho^2n)/(1 + rho^2n), rho = r_L/r_root,
  carried in through the lining. Then off the teeth by VDI 2736, where the planet's own
  mesh heat also goes. `derivations/bore_spread_fd.py` checks the series against a polar
  finite volume solve:

| Case (bore 2.2 mm, root 20 mm across) | Grid | Series | Even spread |
|---|---|---|---|
| no lining, 11 deg contact, PETG | 6.994 | 6.975 | 1.756 K m/W |
| 0.5 mm brass lining | 1.477 | 1.473 | 1.459 K m/W |
| heat over the whole bore | 1.756 | 1.756 | 1.756 K m/W |

So bare plastic under a line contact runs about 3 to 4 times hotter at the line than the
even-spread formula said. A 0.5 mm lining spreads it round the bore to within 1% (brass,
copper) to 8% (stainless) of even; a thicker wall helps a little more.

Along the bore: the two stages load the pin unevenly, so the bearing pressure peaks at one
end. With no lining the extra heat at the peak (peak / mean pressure) is taken to stay
where it is made and leave through the planet; the pin's share is still taken out along
the pin. A metal lining is taken to even it out along its length (its conductivity is
80 to 2000 times the plastic's). Neither the axial spread in the lining nor in the plastic is
solved in 3D.

The check "Planet bore on pin heat" compares the bore temperature with the gear
material's heat limit (heat deflection, else glass transition). TPU and other rubbers
have no glass transition near room temperature: set their heat limit by hand. The row
shows how much heat leaves by the pin, the contact width and the lining.

What it shows (19-37-23-38, OD 120, PETG, oiled, 4 planets, 5 Nm out, Ends + pins, auto
pin, 0.5 mm lining):

| rpm | Pin | Plates | No lining | Brass lining |
|---|---|---|---|---|
| 1000 | steel 2 mm | printed | 49.2 C | 33.7 C |
| 1000 | steel 2 mm | aluminum | 38.3 C | 31.4 C |
| 10000 | steel 1.5 mm | printed | 232.5 C | 91.1 C |
| 10000 | steel 1.5 mm | aluminum | 143.5 C | 75.2 C |
| 10000 | copper 1.5 mm | aluminum | 120.9 C | 69.6 C |

With the page defaults (brass pin, brass plates, 0.5 mm brass lining) the same gearbox
runs 31.0 C at 1000 rpm and 78.9 C at 10000 rpm (auto pin 2 mm). Brass plates and
aluminum plates come out the same: plate face cooling, not the plate metal, limits it.

PETG's limit is 76.2 C. Copper and brass linings give the same result (both spread it
fully). 12-8-22-14 at 10000 rpm stays above 200 C in every case. Not modelled: rolling
bearings, air moved by the turning plates, contact resistance between lining and plastic
(a press fit with gaps would add to it).

### Sun 2 holder

Sun 2 meshes only with P2 and nothing else touches it, so it slides out. A pin fixed in
sun 1 runs through a bore in sun 2 to a cap 0.5 mm over sun 2; sun 1's end face stops
sun 2 the other way. The planets centre sun 2, so the pin carries almost no side load
and no loss is counted. Sun 2 turns on the pin at (k_s2 - k_s1) q, shown on the page.
Pin size: the carrier pin size (3 mm with no pins) or the largest common size below it
that keeps both suns' bending at the target with the bore (AGMA K_B as above). Cap
radius: pin + 3 mm, at most sun 2's root - 0.5 mm; flagged if it reaches the top carrier
plate. Not modelled: the bevel or fillet that cuts the end face contact down to the
pin.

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

Viewer: open `split_ring_viewer.html` in a browser (it loads three.js, fflate for the
STL zip and clipper-lib for the shaft hole offset from cdn.jsdelivr.net).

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

## Parts and physics test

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
  the foot into the ear (tapped in the ear, clearance hole in the foot; see "Carrier slot, ring 2 top and ring 1 ears"), and its top lip sits in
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

### Second design: 25-37-20-34, sun 2 smaller than sun 1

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

### Flip test

`--test flip` turns ring 1 upside down in 3 s and holds it there 2 s, which
the hold sequence never does. With `--mu 0`:

| Layout | Default design | 25-37-20-34 |
| --- | --- | --- |
| old | FAIL: carrier 2.47 mm, planets 2.0 mm (the whole stage gap), ring 2 1.99 mm | FAIL: ring 2 falls off (153 mm), carrier 2.49 mm, planets 2.0 mm |
| new | PASS: planets 1.15 mm, carrier 0.53 mm, ring 2 0.19 mm, sun 2 0.49 mm | PASS: planets 1.00 mm, carrier 0.49 mm, ring 2 0.19 mm, sun 2 0.17 mm |

In the old layout the planets then sit on the other stage's tooth ends.
Whether they drop past depends on where the teeth stop, since nothing turns
the gears in the test; a running motor turns them.

### Stage gap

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

### Carrier slot, ring 2 top and ring 1 ears

![sections](docs/carrier_slot_section.png)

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
