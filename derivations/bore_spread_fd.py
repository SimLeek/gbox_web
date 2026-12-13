# Finite volume check of boreSpread (split_ring/split_ring_calc.js): heat q' = 1 W/m
# enters a bore of radius r1 over |theta| < phi0, crosses a lining (kL, out to rL) and
# the plastic (kp, out to r2), and leaves at r2 held at 0. Polar grid, log-spaced radii.
# Prints the temperature at the middle of the contact from the grid and from the
# Fourier-mode series. Needs numpy, scipy and node. Run from the repo root:
#   python3 derivations/bore_spread_fd.py
import json, math, os, subprocess
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as sl

HERE = os.path.dirname(os.path.abspath(__file__))
CALC = os.path.join(HERE, "..", "split_ring", "split_ring_calc.js")


def fd(r1, rL, r2, kL, kp, phi0, nr=300, nt=720):
    r = np.exp(np.linspace(np.log(r1), np.log(r2), nr))
    th = np.linspace(-np.pi, np.pi, nt, endpoint=False)
    dt = th[1] - th[0]
    k = lambda rr: kL if rr < rL else kp
    n = nr * nt
    idx = lambda i, j: i * nt + (j % nt)
    A = sp.lil_matrix((n, n))
    b = np.zeros(n)
    rf = np.sqrt(r[:-1] * r[1:])             # cell faces at geometric midpoints
    for i in range(nr):
        for j in range(nt):
            p = idx(i, j)
            if i == nr - 1:
                A[p, p] = 1
                continue
            lo = r1 if i == 0 else rf[i - 1]
            hi = rf[i]
            g = k(0.5 * (r[i] + r[i + 1])) * hi * dt / (r[i + 1] - r[i])
            A[p, p] += g
            A[p, idx(i + 1, j)] -= g
            if i > 0:
                g = k(0.5 * (r[i] + r[i - 1])) * lo * dt / (r[i] - r[i - 1])
                A[p, p] += g
                A[p, idx(i - 1, j)] -= g
            g = k(r[i]) * (hi - lo) / (r[i] * dt)
            A[p, p] += 2 * g
            A[p, idx(i, j + 1)] -= g
            A[p, idx(i, j - 1)] -= g
            if i == 0 and abs(th[j]) < phi0:
                b[p] += dt / (2 * phi0)
    T = sl.spsolve(A.tocsr(), b).reshape(nr, nt)
    return T[0, nt // 2]


CASES = [
    ("no lining, 11 deg contact", (1.1e-3, 1.1e-3, 10e-3, 0.2, 0.2, 0.1)),
    ("0.5 mm brass lining", (1.1e-3, 1.6e-3, 10e-3, 120, 0.2, 0.1)),
    ("heat over the whole bore", (1.1e-3, 1.1e-3, 10e-3, 0.2, 0.2, math.pi)),
]
for name, c in CASES:
    js = "const S=require(%s);console.log(JSON.stringify(S.boreSpread(%s)))" % (json.dumps(CALC), ",".join(map(repr, c)))
    s = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)
    print("%-26s grid %.3f  series %.3f  even %.3f K m/W" % (name, fd(*c), s["peak"], s["even"]))
