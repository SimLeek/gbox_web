# Carriers

[Docs index](README.md)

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

## Materials: gear, pin, carrier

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

## Bore lining

Lining = a metal tube pressed into each planet bore; the pin turns inside it (page:
Lining and Lining, mm; model: `--lining`). The pin bore stays pin + 0.2 mm; the hole in
the plastic grows by twice the wall. So the planet rim under the teeth (AGMA K_B), the
planet tube between the stages and the largest pin that fits all use the plastic hole,
and the pressure on the plastic is spread over the lining's outside (peak / (2 r_hole)).
Friction (and so the heat made) stays at the pin radius.

## Max efficiency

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

## Oil bath at 10,000 rpm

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

![oil bath at 10,000 rpm](oil_bath.png)

## Needle bearings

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

## Pin hot spot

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

## Sun 2 holder

Sun 2 meshes only with P2 and nothing else touches it, so it slides out. A pin fixed in
sun 1 runs through a bore in sun 2 to a cap 0.5 mm over sun 2; sun 1's end face stops
sun 2 the other way. The planets centre sun 2, so the pin carries almost no side load
and no loss is counted. Sun 2 turns on the pin at (k_s2 - k_s1) q, shown on the page.
Pin size: the carrier pin size (3 mm with no pins) or the largest common size below it
that keeps both suns' bending at the target with the bore (AGMA K_B as above). Cap
radius: pin + 3 mm, at most sun 2's root - 0.5 mm; flagged if it reaches the top carrier
plate. Not modelled: the bevel or fillet that cuts the end face contact down to the
pin.
