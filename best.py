import sys, math
from fractions import Fraction as F
sys.path.insert(0, sys.argv[1]); sys.path.insert(0, sys.argv[2])
import split_ring_gearbox_selector as sel
from check import willis, assembles_identical, neighbor_ok

def search(N, target, sun_input, s1_range=(8, 8), rng=(6, 32), script_filters=False, addendum=18):
    best = None; n_ok = 0
    for p2 in range(rng[0], rng[1] + 1):
        for s2 in range(rng[0], rng[1] + 1):
            for p1 in range(rng[0], rng[1] + 1):
                for s1 in range(s1_range[0], s1_range[1] + 1):
                    r1, r2 = 2 * p1 + s1, 2 * p2 + s2
                    if script_filters:
                        ok = (sel._is_homogeneity_distribution_constraint_satisfied(s2, p2, N)
                              and sel._is_neighbor_constraint_satisfied(s2, p2, N, addendum, 0.5, 4)
                              and sel._is_homogeneity_distribution_constraint_satisfied(s1, p1, N))
                    else:
                        ok = (assembles_identical(s1, p1, p2, r1, r2, N)
                              and neighbor_ok(s1, p1, N) and neighbor_ok(s2, p2, N))
                    if not ok: continue
                    n_ok += 1
                    wc, wr2 = willis(s1, p1, p2, r1, r2)
                    r = wr2 if sun_input else wr2 / wc
                    if r <= 0: continue
                    err = abs(math.log(float(r) / target))
                    if best is None or err < best[0]:
                        best = (err, r, p2, s2, p1, s1)
    return n_ok, best

for N in (3, 4):
    print("N=%d script filters, carrier ratio:" % N, search(N, 1/500., False, script_filters=True))
    print("N=%d real filters,   carrier ratio:" % N, search(N, 1/500., False))
    print("N=%d real filters,   sun ratio    :" % N, search(N, 1/500., True))
