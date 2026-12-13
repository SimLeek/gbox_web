import sys, math
from fractions import Fraction as F
sys.path.insert(0, sys.argv[1]); sys.path.insert(0, sys.argv[2])
import split_ring_gearbox_selector as sel
from check import neighbor_ok

def joined_ok(S1, P1, S2, P2, N, with_sun2):
    R1, R2 = 2 * P1 + S1, 2 * P2 + S2
    if (S1 + R1) % N:
        return False
    for k in range(1, N):
        found = False
        for t in range(N * P1 * P2):
            r2 = F(k * (R2 * P1 - P2 * R1) + N * t * P2, N * P1)
            s2 = F(k * (S2 * P1 + P2 * R1) - N * t * P2, N * P1)
            if r2.denominator == 1 and (not with_sun2 or s2.denominator == 1):
                found = True
                break
        if not found:
            return False
    return True

for N in (3, 4, 5, 6):
    c = dict(both_simple_ok=0, joined_fail=0, joined_fail_sun2=0)
    ex = None
    for p2 in range(6, 33):
        for s2 in range(6, 33):
            for p1 in range(6, 33):
                s1 = 8
                h1 = sel._is_homogeneity_distribution_constraint_satisfied(s1, p1, N)
                h2 = sel._is_homogeneity_distribution_constraint_satisfied(s2, p2, N)
                if not (h1 and h2 and neighbor_ok(s1, p1, N) and neighbor_ok(s2, p2, N)):
                    continue
                c["both_simple_ok"] += 1
                if not joined_ok(s1, p1, s2, p2, N, False):
                    c["joined_fail"] += 1
                    ex = ex or (p2, s2, p1, s1)
                if not joined_ok(s1, p1, s2, p2, N, True):
                    c["joined_fail_sun2"] += 1
    print("N=%d" % N, c, "example fail (P2,S2,P1,S1):", ex)
