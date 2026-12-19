# Gear math

[Docs index](README.md)

Ratio, assembly, strength, efficiency, heat and profile shift rules, and the check against the Bilateral Drive Gear.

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
  (see [Carriers](carriers.md)).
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
