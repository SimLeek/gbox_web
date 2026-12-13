/-
  Split ring gearbox: torques and planet loads. ASCII only.
  Matches split_ring/split_ring_calc.js (the torques T and the forces Fp).

  Model (the part to review; the proofs are only as good as this):
  * Member speeds w = wc + k * q (see SplitRing.lean), with k = -P/S for a
    sun, P/R for a ring, 0 for the carrier, and R = 2P + S per stage.
  * External torques T on the members. Lossless and at rest means
    sum T = 0 and sum T * k = 0 (no net work for any wc and q).
  * Only input, fixed and output carry torque.
  * Each member's torque is shared by N planets: the tangential force a
    member puts on one planet is F = T / (N * r), r its pitch radius
    (m S / 2 for a sun, m R / 2 for a ring, and the planet center distance
    cd = m1 (S1 + P1) / 2 = m2 (S2 + P2) / 2 for the carrier pin).
  Every equation is written with the denominators cleared, so each proof is
  one linear_combination (checked by ring) and needs no field_simp.
-/
import Mathlib.Tactic.LinearCombination
import Mathlib.Tactic.Ring
import Mathlib.Algebra.Order.Field.Rat

namespace SplitRingLoads

/-! ## 1. Torques from the input torque

  The page sets T_out = -T_in / ratio with ratio = (k_out - k_fix)/(k_in - k_fix),
  that is T_out * (k_out - k_fix) = -T_in * (k_in - k_fix), and
  T_fix = -T_in - T_out. -/

theorem torque_sum (Ti To Tf : Rat) (hTf : Tf = -Ti - To) :
    Ti + To + Tf = 0 := by
  linear_combination hTf

theorem torque_work (ki kf ko Ti To Tf : Rat)
    (hTo : To * (ko - kf) = -Ti * (ki - kf)) (hTf : Tf = -Ti - To) :
    Ti * ki + To * ko + Tf * kf = 0 := by
  linear_combination hTo + kf * hTf

/-- Power in plus power out is zero for any motion with the fixed member still
    (w = wc + k q, and wc + kf q = 0). -/
theorem power_balance (ki kf ko Ti To wc q : Rat)
    (hTo : To * (ko - kf) = -Ti * (ki - kf)) (hfix : wc + kf * q = 0) :
    Ti * (wc + ki * q) + To * (wc + ko * q) = 0 := by
  linear_combination q * hTo + (Ti + To) * hfix

/-! ## 2. Every planet is held in balance by the mesh forces

  Forces are tangential, positive in the carrier's direction. The sun contact
  is on the inner side of the planet and the ring contact on the outer side,
  so a force F at the sun turns the planet by -rP * F and at the ring by
  +rP * F, with rP = m P / 2.

  hwork is sum T * k times S1 R1 S2 R2, with R1 = 2 P1 + S1, R2 = 2 P2 + S2
  (carrier k = 0). -/

theorem planet_force_balance (S1 P1 S2 P2 m1 m2 N Ts1 Tr1 Ts2 Tr2 Tc Fs1 Fr1 Fs2 Fr2 Fc : Rat)
    (hS1 : Not (S1 = 0)) (hS2 : Not (S2 = 0)) (hR1 : Not (2 * P1 + S1 = 0))
    (hR2 : Not (2 * P2 + S2 = 0)) (hc1 : Not (S1 + P1 = 0)) (hm1 : Not (m1 = 0)) (hN : Not (N = 0))
    (hFs1 : Fs1 * (N * m1 * S1) = 2 * Ts1)
    (hFr1 : Fr1 * (N * m1 * (2 * P1 + S1)) = 2 * Tr1)
    (hFs2 : Fs2 * (N * m2 * S2) = 2 * Ts2)
    (hFr2 : Fr2 * (N * m2 * (2 * P2 + S2)) = 2 * Tr2)
    (hFc : Fc * (N * m1 * (S1 + P1)) = 2 * Tc)
    (hcd : m1 * (S1 + P1) = m2 * (S2 + P2))
    (hsum : Ts1 + Tr1 + Ts2 + Tr2 + Tc = 0)
    (hwork : -Ts1 * P1 * (2 * P1 + S1) * S2 * (2 * P2 + S2) + Tr1 * P1 * S1 * S2 * (2 * P2 + S2)
             - Ts2 * P2 * S1 * (2 * P1 + S1) * (2 * P2 + S2) + Tr2 * P2 * S1 * (2 * P1 + S1) * S2 = 0) :
    Fs1 + Fr1 + Fs2 + Fr2 + Fc = 0 := by
  have key : (N * m1 * (S1 + P1) * (S1 * (2 * P1 + S1) * S2 * (2 * P2 + S2)))
      * (Fs1 + Fr1 + Fs2 + Fr2 + Fc) = 0 := by
    linear_combination ((S1 + P1) * (2 * P1 + S1) * S2 * (2 * P2 + S2)) * hFs1
      + ((S1 + P1) * S1 * S2 * (2 * P2 + S2)) * hFr1
      + ((S2 + P2) * S1 * (2 * P1 + S1) * (2 * P2 + S2)) * hFs2
      + ((S2 + P2) * S1 * (2 * P1 + S1) * S2) * hFr2
      + (S1 * (2 * P1 + S1) * S2 * (2 * P2 + S2)) * hFc
      + (N * (S1 * (2 * P1 + S1) * S2 * (2 * P2 + S2)) * (Fs2 + Fr2)) * hcd
      + (2 * (S1 * (2 * P1 + S1) * S2 * (2 * P2 + S2))) * hsum
      - 2 * hwork
  have hne : Not (N * m1 * (S1 + P1) * (S1 * (2 * P1 + S1) * S2 * (2 * P2 + S2)) = 0) :=
    mul_ne_zero (mul_ne_zero (mul_ne_zero hN hm1) hc1)
      (mul_ne_zero (mul_ne_zero (mul_ne_zero hS1 hR1) hS2) hR2)
  exact (mul_eq_zero.mp key).resolve_left hne

theorem planet_moment_balance (S1 P1 S2 P2 m1 m2 N Ts1 Tr1 Ts2 Tr2 Fs1 Fr1 Fs2 Fr2 : Rat)
    (hS1 : Not (S1 = 0)) (hS2 : Not (S2 = 0)) (hR1 : Not (2 * P1 + S1 = 0))
    (hR2 : Not (2 * P2 + S2 = 0)) (hN : Not (N = 0))
    (hFs1 : Fs1 * (N * m1 * S1) = 2 * Ts1)
    (hFr1 : Fr1 * (N * m1 * (2 * P1 + S1)) = 2 * Tr1)
    (hFs2 : Fs2 * (N * m2 * S2) = 2 * Ts2)
    (hFr2 : Fr2 * (N * m2 * (2 * P2 + S2)) = 2 * Tr2)
    (hwork : -Ts1 * P1 * (2 * P1 + S1) * S2 * (2 * P2 + S2) + Tr1 * P1 * S1 * S2 * (2 * P2 + S2)
             - Ts2 * P2 * S1 * (2 * P1 + S1) * (2 * P2 + S2) + Tr2 * P2 * S1 * (2 * P1 + S1) * S2 = 0) :
    (m1 * P1 / 2) * (Fr1 - Fs1) + (m2 * P2 / 2) * (Fr2 - Fs2) = 0 := by
  have key : (N * (S1 * (2 * P1 + S1) * S2 * (2 * P2 + S2)))
      * ((m1 * P1 / 2) * (Fr1 - Fs1) + (m2 * P2 / 2) * (Fr2 - Fs2)) = 0 := by
    linear_combination (-(P1 * (2 * P1 + S1) * S2 * (2 * P2 + S2)) / 2) * hFs1
      + ((P1 * S1 * S2 * (2 * P2 + S2)) / 2) * hFr1
      + (-(P2 * S1 * (2 * P1 + S1) * (2 * P2 + S2)) / 2) * hFs2
      + ((P2 * S1 * (2 * P1 + S1) * S2) / 2) * hFr2
      + hwork
  have hne : Not (N * (S1 * (2 * P1 + S1) * S2 * (2 * P2 + S2)) = 0) :=
    mul_ne_zero hN (mul_ne_zero (mul_ne_zero (mul_ne_zero hS1 hR1) hS2) hR2)
  exact (mul_eq_zero.mp key).resolve_left hne

end SplitRingLoads
