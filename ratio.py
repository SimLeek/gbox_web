from fractions import Fraction as F

def split_ring_ratio(S1, P1, S2, P2, inp="sun1", fixed="ring1", out="ring2"):
    """Output/input speed for any choice of input, fixed and output member.
    Each member speed is w = wc + k*q (wc carrier, q planet spin vs carrier)."""
    R1, R2 = 2 * P1 + S1, 2 * P2 + S2
    k = {"sun1": F(-P1, S1), "ring1": F(P1, R1),
         "sun2": F(-P2, S2), "ring2": F(P2, R2), "carrier": F(0)}
    return (k[out] - k[fixed]) / (k[inp] - k[fixed])

print(split_ring_ratio(8, 13, 15, 24))
print(split_ring_ratio(8, 13, 15, 24, inp="carrier"))
print(split_ring_ratio(8, 13, 15, 24, fixed="ring2", out="ring1"))
