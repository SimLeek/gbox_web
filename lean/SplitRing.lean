/-
  Split ring compound planetary gearbox: ratio and assembly conditions.
  ASCII only. Checked against: SimLeek/SEAMuscle split_ring_gearbox_selector.py

  Model (the part to review; the proofs are only as good as this):
  * Every member speed is written relative to the carrier wc and the
    planet spin q (planet speed minus carrier speed).
  * Sun mesh:  S * (ws - wc) = -(P * q)     (external mesh reverses)
  * Ring mesh: R * (wr - wc) =   P * q      (internal mesh keeps direction)
  * R = 2 * P + S for each stage (stage 2 may use a virtual sun S2).
  * Planets are joined top to bottom, but each planet may have its own
    tooth offset between its two gears, so each stage assembles on its own.
-/
import Mathlib.Tactic.LinearCombination
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Ring
import Mathlib.Algebra.Order.Field.Rat

namespace SplitRing

/-! ## Mesh equations in k-form: w = wc + k * q -/

theorem sun_k (S P ws wc q : Rat) (hS : Not (S = 0))
    (h : S * (ws - wc) = -(P * q)) : ws = wc + (-P / S) * q := by
  have h2 : ws - wc = (-P * q) / S := by
    rw [eq_div_iff hS]
    linear_combination h
  rw [div_mul_eq_mul_div]
  linarith

theorem ring_k (R P wr wc q : Rat) (hR : Not (R = 0))
    (h : R * (wr - wc) = P * q) : wr = wc + (P / R) * q := by
  have h2 : wr - wc = (P * q) / R := by
    rw [eq_div_iff hR]
    linear_combination h
  rw [div_mul_eq_mul_div]
  linarith

/-! ## General ratio: any input, any fixed member, any output

  With the fixed member at speed 0:
    w_out = w_in * (k_out - k_fixed) / (k_in - k_fixed)
  k values: sun -P/S, ring P/R, carrier 0.
-/

theorem general_ratio (wc q ki kf ko : Rat) (hne : Not (ki - kf = 0))
    (hf : wc + kf * q = 0) :
    wc + ko * q = (wc + ki * q) * (ko - kf) / (ki - kf) := by
  rw [eq_div_iff hne]
  have hwc : wc = -(kf * q) := by linarith
  rw [hwc]
  ring

/-! ## Sun input, ring 1 fixed, ring 2 output (closed form, no division)

  wr2 * (S1 + R1) * P1 * R2 = ws * S1 * (P1 * R2 - P2 * R1)
  i.e. ratio = S1 / (S1 + R1) * (1 - P2 * R1 / (P1 * R2)).
  The selector's line 7 is only the second factor (ring 2 vs carrier).
-/

theorem sun_in_ring1_fixed (S1 P1 S2 P2 ws wc wr1 wr2 q : Rat)
    (hs : S1 * (ws - wc) = -(P1 * q))
    (hr1 : (2 * P1 + S1) * (wr1 - wc) = P1 * q)
    (hr2 : (2 * P2 + S2) * (wr2 - wc) = P2 * q)
    (hfix : wr1 = 0) :
    wr2 * ((S1 + (2 * P1 + S1)) * P1 * (2 * P2 + S2))
      = ws * (S1 * (P1 * (2 * P2 + S2) - P2 * (2 * P1 + S1))) := by
  subst hfix
  linear_combination ((S1 + (2 * P1 + S1)) * P1) * hr2
    - (P1 * (2 * P2 + S2) - P2 * (2 * P1 + S1)) * hs
    - (P1 * (2 * P2 + S2) + S1 * P2) * hr1

/-! ## Assembly of one stage with N evenly spaced planets

  Rolling a planet k/N of a turn around a fixed ring shifts the sun by
  k * (S + R) / N teeth. Spinning the planet by t teeth before dropping it
  in shifts the sun by a whole number of teeth too, so planet k fits
  exactly when k * (S + R) is a multiple of N.
  With free per-planet offsets, apply this to stage 1, and to stage 2
  when the second sun must be a real, valid gear.
-/

def stageFits (S R N k : Int) : Prop := exists t : Int, k * (S + R) = N * t

theorem stage_assembly_iff (S R N : Int) :
    (forall k : Int, stageFits S R N k) <-> (S + R) % N = 0 :=
  Iff.intro
    (fun h => by
      cases h 1 with
      | intro t ht =>
        rw [one_mul] at ht
        rw [ht]
        exact Int.mul_emod_right N t)
    (fun h k => Exists.intro (k * ((S + R) / N)) (by
      have hq : S + R = N * ((S + R) / N) := by
        have e := Int.emod_add_mul_ediv (S + R) N
        rw [h, zero_add] at e
        exact e.symm
      calc k * (S + R) = k * (N * ((S + R) / N)) := by rw [<- hq]
        _ = N * (k * ((S + R) / N)) := by ring))

/-! ## Per-design certificates -/

def kSun (S P : Rat) : Rat := -P / S
def kRing (S P : Rat) : Rat := P / (2 * P + S)
def ratio (ki kf ko : Rat) : Rat := (ko - kf) / (ki - kf)

-- Selector's N=3 pick: P2=24, S2=15, P1=13, S1=8 (R1=34, R2=63).
-- Sun driven: 4/5733, about 1/1433. Line 7 alone gives 1/273.
example : ratio (kSun 8 13) (kRing 8 13) (kRing 15 24) = 4 / 5733 := by
  norm_num [ratio, kSun, kRing]
example : ratio 0 (kRing 8 13) (kRing 15 24) = 1 / 273 := by
  norm_num [ratio, kRing]
-- Both stages assemble with 3 planets (stage 2 with a real second sun).
example : (8 + 34 : Int) % 3 = 0 := by decide
example : (15 + 63 : Int) % 3 = 0 := by decide

end SplitRing
