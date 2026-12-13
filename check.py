# Independent checks for split_ring_gearbox_selector.py (ASCII only)
import sys, math
from fractions import Fraction as F
sys.path.insert(0, sys.argv[1])
import split_ring_gearbox_selector as sel

def willis(S1, P1, P2, R1, R2):
    """Solve speeds with sun1 = 1, ring1 = 0. Returns (carrier, ring2)."""
    # sun-ring1 through planet1, ring1 fixed: carrier = S1/(S1+R1)
    wc = F(S1, S1 + R1)
    # planet spin relative to carrier from ring1 mesh: (0 - wc) = (P1/R1)(wp - wc)
    wp_rel = -wc * F(R1, P1)
    # sun mesh consistency: (1 - wc) = -(P1/S1)(wp_rel)
    assert 1 - wc == -F(P1, S1) * wp_rel
    wr2 = wc + F(P2, R2) * wp_rel
    return wc, wr2

def assembles_identical(S1, P1, P2, R1, R2, N):
    """N identical compound planets, evenly spaced, sun1 + ring1 + ring2."""
    if (S1 + R1) % N:
        return False
    for k in range(1, N):
        ok = False
        for t in range(N * P1 * P2):
            v = F(k * (R2 * P1 - P2 * R1) + N * t * P2, N * P1)
            if v.denominator == 1:
                ok = True
                break
        if not ok:
            return False
    return True

def neighbor_ok(S, P, N, ha=1.0, c_over_m=0.25):
    # planet tip circles must clear: 2a sin(pi/N) > da_planet + clearance
    return (S + P) * math.sin(math.pi / N) > P + 2 * ha + c_over_m

if __name__ == "__main__":
    # 1. ratio of the script's own answer
    P2, S2, P1, S1 = 24, 15, 13, 8
    R1, R2 = 2 * P1 + S1, 2 * P2 + S2
    wc, wr2 = willis(S1, P1, P2, R1, R2)
    print("design P2,S2,P1,S1 =", P2, S2, P1, S1, " R1,R2 =", R1, R2)
    print("script ratio      :", sel._evaluate_gear_ratio(P2, S2, P1, S1))
    print("ring2/carrier     :", wr2 / wc)
    print("ring2/sun1 (true) :", wr2, "= 1/%.1f" % (1 / wr2))
    print("center dist teeth : stage1 S1+P1 =", S1 + P1, " stage2 S2+P2 =", S2 + P2,
          " -> m2/m1 =", F(S1 + P1, S2 + P2), "= %.3f" % (float(S1 + P1) / (S2 + P2)))
    print("identical-planet assembly N=3:", assembles_identical(S1, P1, P2, R1, R2, 3))

    # 2. neighbor formula: sin(2pi/N) vs sin(pi/N)
    for N in (3, 4, 5, 6):
        print("N=%d sin(2pi/N)=%.3f sin(pi/N)=%.3f" % (N, math.sin(2 * math.pi / N), math.sin(math.pi / N)))
    # script default term vs correct term (p = 4 mm -> m = p/pi)
    p = 4.0; m = p / math.pi
    print("script extra term addendum=1,c=.5:", 2 * 1 / p + 0.5 / p,
          " addendum=18:", 2 * 18 / p + 0.5 / p,
          " correct (ha=1*m, c=0.25m):", 2.0 + 0.25)

    # 3. sweep the script's search space, compare filters with the real conditions
    N = 3
    cnt = dict(total=0, script_pass=0, script_pass_real_fail=0, script_fail_real_pass=0, nb1_fail=0)
    for p2 in range(6, 33):
        for s2 in range(6, 33):
            for p1 in range(6, 33):
                s1 = 8
                r1, r2 = 2 * p1 + s1, 2 * p2 + s2
                cnt["total"] += 1
                sp = (sel._is_homogeneity_distribution_constraint_satisfied(s2, p2, N)
                      and sel._is_neighbor_constraint_satisfied(s2, p2, N, 18, 0.5, 4)
                      and sel._is_homogeneity_distribution_constraint_satisfied(s1, p1, N))
                real = assembles_identical(s1, p1, p2, r1, r2, N) and neighbor_ok(s1, p1, N)
                cnt["script_pass"] += sp
                cnt["script_pass_real_fail"] += sp and not real
                cnt["script_fail_real_pass"] += (not sp) and real
                if sp and not neighbor_ok(s1, p1, N):
                    cnt["nb1_fail"] += 1
    print(cnt)
