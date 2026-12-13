# Split ring compound planetary gearbox: ratio and assembly laws in Bend2.
# ASCII only. Mirrors SplitRing.lean. Base has no ring tactic and few Nat
# lemmas, so the semiring lemmas are proven here first.
#
# Model (the part to review):
# * Speeds are Nat, written so nothing is negative: Q is the planet's spin
#   relative to the carrier, backwards (q = -Q), for sun input, ring 1 fixed.
# * Sun mesh:    S1 * (ws - wc) = P1 * Q
# * Ring 1 mesh: R1 * (0 - wc)  = -(P1 * Q)   (ring 1 fixed)
# * Ring 2 mesh: R2 * (wr2 - wc) = -(P2 * Q)
# * This covers designs where ring 2 turns the same way as the sun
#   (P1 * R2 > P2 * R1), like the selector's picks.

import Base

# Nat semiring lemmas
# -------------------

law add_zero:
  for x: Nat
  {Nat.add(x, 0n) == x : Nat}

def add_zero(x):
  match x:
    case 0n:
      {==}
    case 1n+p:
      %add_zero(p) : {1n+Nat.add(p, 0n) == 1n+_ : Nat}
      {==}

law add_succ:
  for  a: Nat
  for -b: Nat
  {1n+Nat.add(a, b) == Nat.add(a, 1n+b) : Nat}

def add_succ(a, b):
  match a:
    case 0n:
      {==}
    case 1n+p:
      %add_succ(p, b) : {2n+Nat.add(p, b) == 1n+_ : Nat}
      {==}

law add_comm:
  for  a: Nat
  for +b: Nat
  {Nat.add(a, b) == Nat.add(b, a) : Nat}

def add_comm(a, b):
  match a:
    case 0n:
      %add_zero(b) : {_ == Nat.add(b, 0n) : Nat}
      {==}
    case 1n+p:
      %add_succ(b, p) : {1n+Nat.add(p, b) == _ : Nat}
      %add_comm(p, b) : {1n+Nat.add(p, b) == 1n+_ : Nat}
      {==}

law add_assoc:
  for  a: Nat
  for -b: Nat
  for -c: Nat
  {Nat.add(Nat.add(a, b), c) == Nat.add(a, Nat.add(b, c)) : Nat}

def add_assoc(a, b, c):
  match a:
    case 0n:
      {==}
    case 1n+p:
      %add_assoc(p, b, c) : {1n+Nat.add(Nat.add(p, b), c) == 1n+_ : Nat}
      {==}

law add_left_comm:
  for +a: Nat
  for +b: Nat
  for +c: Nat
  {Nat.add(a, Nat.add(b, c)) == Nat.add(b, Nat.add(a, c)) : Nat}

def add_left_comm(a, b, c):
  %add_assoc(a, b, c) : {_ == Nat.add(b, Nat.add(a, c)) : Nat}
  %add_assoc(b, a, c) : {Nat.add(Nat.add(a, b), c) == _ : Nat}
  %add_comm(a, b) : {Nat.add(Nat.add(a, b), c) == Nat.add(_, c) : Nat}
  {==}

law mul_zero:
  for a: Nat
  {0n == Nat.mul(a, 0n) : Nat}

def mul_zero(a):
  match a:
    case 0n:
      {==}
    case 1n+p:
      mul_zero(p)

law mul_succ:
  for +a: Nat
  for +b: Nat
  {Nat.add(a, Nat.mul(a, b)) == Nat.mul(a, 1n+b) : Nat}

def mul_succ(a, b):
  match a:
    case 0n:
      {==}
    case 1n+p:
      %mul_succ(p, b) : {1n+Nat.add(p, Nat.add(b, Nat.mul(p, b))) == 1n+Nat.add(b, _) : Nat}
      %add_left_comm(p, b, Nat.mul(p, b)) : {1n+Nat.add(p, Nat.add(b, Nat.mul(p, b))) == 1n+_ : Nat}
      {==}

law mul_comm:
  for +a: Nat
  for +b: Nat
  {Nat.mul(a, b) == Nat.mul(b, a) : Nat}

def mul_comm(a, b):
  match a:
    case 0n:
      %mul_zero(b) : {0n == _ : Nat}
      {==}
    case 1n+p:
      %mul_succ(b, p) : {Nat.add(b, Nat.mul(p, b)) == _ : Nat}
      %mul_comm(p, b) : {Nat.add(b, Nat.mul(p, b)) == Nat.add(b, _) : Nat}
      {==}

# right distributivity, the combined form on the right
law mul_add:
  for +a: Nat
  for +b: Nat
  for +c: Nat
  {Nat.add(Nat.mul(a, c), Nat.mul(b, c)) == Nat.mul(Nat.add(a, b), c) : Nat}

def mul_add(a, b, c):
  match a:
    case 0n:
      {==}
    case 1n+p:
      %mul_add(p, b, c) : {Nat.add(Nat.add(c, Nat.mul(p, c)), Nat.mul(b, c)) == Nat.add(c, _) : Nat}
      %add_assoc(c, Nat.mul(p, c), Nat.mul(b, c)) : {Nat.add(Nat.add(c, Nat.mul(p, c)), Nat.mul(b, c)) == _ : Nat}
      {==}

law mul_assoc:
  for +a: Nat
  for +b: Nat
  for +c: Nat
  {Nat.mul(Nat.mul(a, b), c) == Nat.mul(a, Nat.mul(b, c)) : Nat}

def mul_assoc(a, b, c):
  match a:
    case 0n:
      {==}
    case 1n+p:
      %mul_assoc(p, b, c) : {Nat.mul(Nat.add(b, Nat.mul(p, b)), c) == Nat.add(Nat.mul(b, c), _) : Nat}
      %mul_add(b, Nat.mul(p, b), c) : {_ == Nat.add(Nat.mul(b, c), Nat.mul(Nat.mul(p, b), c)) : Nat}
      {==}

law mul_left_comm:
  for +a: Nat
  for +b: Nat
  for +c: Nat
  {Nat.mul(a, Nat.mul(b, c)) == Nat.mul(b, Nat.mul(a, c)) : Nat}

def mul_left_comm(a, b, c):
  %mul_assoc(a, b, c) : {_ == Nat.mul(b, Nat.mul(a, c)) : Nat}
  %mul_assoc(b, a, c) : {Nat.mul(Nat.mul(a, b), c) == _ : Nat}
  %mul_comm(a, b) : {Nat.mul(Nat.mul(a, b), c) == Nat.mul(_, c) : Nat}
  {==}

# left distributivity, the combined form on the right
law mul_add_left:
  for +a: Nat
  for +b: Nat
  for +c: Nat
  {Nat.add(Nat.mul(c, a), Nat.mul(c, b)) == Nat.mul(c, Nat.add(a, b)) : Nat}

def mul_add_left(a, b, c):
  %mul_comm(Nat.add(a, b), c) : {Nat.add(Nat.mul(c, a), Nat.mul(c, b)) == _ : Nat}
  %mul_add(a, b, c) : {Nat.add(Nat.mul(c, a), Nat.mul(c, b)) == _ : Nat}
  %mul_comm(a, c) : {Nat.add(_, Nat.mul(c, b)) == Nat.add(Nat.mul(a, c), Nat.mul(b, c)) : Nat}
  %mul_comm(b, c) : {Nat.add(Nat.mul(a, c), _) == Nat.add(Nat.mul(a, c), Nat.mul(b, c)) : Nat}
  {==}

# a * (b * (c * d)) == (b * c) * (a * d)
law rearr:
  for +a: Nat
  for +b: Nat
  for +c: Nat
  for +d: Nat
  {Nat.mul(a, Nat.mul(b, Nat.mul(c, d))) == Nat.mul(Nat.mul(b, c), Nat.mul(a, d)) : Nat}

def rearr(a, b, c, d):
  %Equal.sym(Nat, Nat.mul(Nat.mul(b, c), Nat.mul(a, d)), Nat.mul(b, Nat.mul(c, Nat.mul(a, d))), mul_assoc(b, c, Nat.mul(a, d))) : {Nat.mul(a, Nat.mul(b, Nat.mul(c, d))) == _ : Nat}
  %mul_left_comm(a, c, d) : {Nat.mul(a, Nat.mul(b, Nat.mul(c, d))) == Nat.mul(b, _) : Nat}
  %mul_left_comm(a, b, Nat.mul(c, d)) : {Nat.mul(a, Nat.mul(b, Nat.mul(c, d))) == _ : Nat}
  {==}

# Ratio: sun input, ring 1 fixed, ring 2 output
# ---------------------------------------------

# (S1 + R1) * wc == S1 * ws: the carrier step
law sun_carrier:
  for +S1: Nat
  for +P1: Nat
  for +R1: Nat
  for +ws: Nat
  for +wc: Nat
  for +Q: Nat
  for hs: {Nat.add(Nat.mul(S1, wc), Nat.mul(P1, Q)) == Nat.mul(S1, ws) : Nat}
  for hr1: {Nat.mul(R1, wc) == Nat.mul(P1, Q) : Nat}
  {Nat.mul(Nat.add(S1, R1), wc) == Nat.mul(S1, ws) : Nat}

def sun_carrier(S1, P1, R1, ws, wc, Q, hs, hr1):
  %hs : {Nat.mul(Nat.add(S1, R1), wc) == _ : Nat}
  %hr1 : {Nat.mul(Nat.add(S1, R1), wc) == Nat.add(Nat.mul(S1, wc), _) : Nat}
  %mul_add(S1, R1, wc) : {_ == Nat.add(Nat.mul(S1, wc), Nat.mul(R1, wc)) : Nat}
  {==}

# P1*R2*wr2 + P2*R1*wc == P1*R2*wc: the carrier to ring 2 step
law carrier_ring2:
  for +P1: Nat
  for +R1: Nat
  for +P2: Nat
  for +R2: Nat
  for +wc: Nat
  for +wr2: Nat
  for +Q: Nat
  for hr1: {Nat.mul(R1, wc) == Nat.mul(P1, Q) : Nat}
  for hr2: {Nat.add(Nat.mul(R2, wr2), Nat.mul(P2, Q)) == Nat.mul(R2, wc) : Nat}
  {Nat.add(Nat.mul(P1, Nat.mul(R2, wr2)), Nat.mul(P2, Nat.mul(R1, wc))) == Nat.mul(P1, Nat.mul(R2, wc)) : Nat}

def carrier_ring2(P1, R1, P2, R2, wc, wr2, Q, hr1, hr2):
  %hr2 : {Nat.add(Nat.mul(P1, Nat.mul(R2, wr2)), Nat.mul(P2, Nat.mul(R1, wc))) == Nat.mul(P1, _) : Nat}
  %mul_add_left(Nat.mul(R2, wr2), Nat.mul(P2, Q), P1) : {Nat.add(Nat.mul(P1, Nat.mul(R2, wr2)), Nat.mul(P2, Nat.mul(R1, wc))) == _ : Nat}
  %mul_left_comm(P2, P1, Q) : {Nat.add(Nat.mul(P1, Nat.mul(R2, wr2)), Nat.mul(P2, Nat.mul(R1, wc))) == Nat.add(Nat.mul(P1, Nat.mul(R2, wr2)), _) : Nat}
  %hr1 : {Nat.add(Nat.mul(P1, Nat.mul(R2, wr2)), Nat.mul(P2, Nat.mul(R1, wc))) == Nat.add(Nat.mul(P1, Nat.mul(R2, wr2)), Nat.mul(P2, _)) : Nat}
  {==}

# (S1+R1)*P1*R2*wr2 + P2*R1*S1*ws == P1*R2*S1*ws
# so wr2/ws = S1*(P1*R2 - P2*R1) / ((S1+R1)*P1*R2)
law sun_in_ring1_fixed:
  for +S1: Nat
  for +P1: Nat
  for +R1: Nat
  for +P2: Nat
  for +R2: Nat
  for +ws: Nat
  for +wc: Nat
  for +wr2: Nat
  for +Q: Nat
  for hs: {Nat.add(Nat.mul(S1, wc), Nat.mul(P1, Q)) == Nat.mul(S1, ws) : Nat}
  for +hr1: {Nat.mul(R1, wc) == Nat.mul(P1, Q) : Nat}
  for hr2: {Nat.add(Nat.mul(R2, wr2), Nat.mul(P2, Q)) == Nat.mul(R2, wc) : Nat}
  {Nat.add(Nat.mul(Nat.add(S1, R1), Nat.mul(P1, Nat.mul(R2, wr2))), Nat.mul(Nat.mul(P2, R1), Nat.mul(S1, ws))) == Nat.mul(Nat.mul(P1, R2), Nat.mul(S1, ws)) : Nat}

def sun_in_ring1_fixed(S1, P1, R1, P2, R2, ws, wc, wr2, Q, hs, hr1, hr2):
  %sun_carrier(S1, P1, R1, ws, wc, Q, hs, hr1) : {Nat.add(Nat.mul(Nat.add(S1, R1), Nat.mul(P1, Nat.mul(R2, wr2))), Nat.mul(Nat.mul(P2, R1), _)) == Nat.mul(Nat.mul(P1, R2), _) : Nat}
  %rearr(Nat.add(S1, R1), P2, R1, wc) : {Nat.add(Nat.mul(Nat.add(S1, R1), Nat.mul(P1, Nat.mul(R2, wr2))), _) == Nat.mul(Nat.mul(P1, R2), Nat.mul(Nat.add(S1, R1), wc)) : Nat}
  %rearr(Nat.add(S1, R1), P1, R2, wc) : {Nat.add(Nat.mul(Nat.add(S1, R1), Nat.mul(P1, Nat.mul(R2, wr2))), Nat.mul(Nat.add(S1, R1), Nat.mul(P2, Nat.mul(R1, wc)))) == _ : Nat}
  %carrier_ring2(P1, R1, P2, R2, wc, wr2, Q, hr1, hr2) : {Nat.add(Nat.mul(Nat.add(S1, R1), Nat.mul(P1, Nat.mul(R2, wr2))), Nat.mul(Nat.add(S1, R1), Nat.mul(P2, Nat.mul(R1, wc)))) == Nat.mul(Nat.add(S1, R1), _) : Nat}
  mul_add_left(Nat.mul(P1, Nat.mul(R2, wr2)), Nat.mul(P2, Nat.mul(R1, wc)), Nat.add(S1, R1))

# Assembly of one stage with N evenly spaced planets
# --------------------------------------------------
# With a free tooth offset on each planet, each stage assembles on its own:
# planet k fits when k * (S + R) is a multiple of N.

law stage_fits_eq:
  for +S: Nat
  for +R: Nat
  for +N: Nat
  for +m: Nat
  for h: {Nat.add(S, R) == Nat.mul(N, m) : Nat}
  for +k: Nat
  {Nat.mul(k, Nat.add(S, R)) == Nat.mul(N, Nat.mul(k, m)) : Nat}

def stage_fits_eq(S, R, N, m, h, k):
  %mul_left_comm(k, N, m) : {Nat.mul(k, Nat.add(S, R)) == _ : Nat}
  %h : {Nat.mul(k, Nat.add(S, R)) == Nat.mul(k, _) : Nat}
  {==}

# if (S + R) is a multiple of N, every planet k fits
law stage_fits:
  for +S: Nat
  for +R: Nat
  for +N: Nat
  for +m: Nat
  for h: {Nat.add(S, R) == Nat.mul(N, m) : Nat}
  for +k: Nat
  exs t: Nat
  {Nat.mul(k, Nat.add(S, R)) == Nat.mul(N, t) : Nat}

def stage_fits(S, R, N, m, h, k):
  (Nat.mul(k, m), stage_fits_eq(S, R, N, m, h, k))

# and if planet 1 fits, (S + R) is a multiple of N
law stage_needs:
  for +S: Nat
  for +R: Nat
  for +N: Nat
  for +t: Nat
  for e: {Nat.mul(1n, Nat.add(S, R)) == Nat.mul(N, t) : Nat}
  {Nat.add(S, R) == Nat.mul(N, t) : Nat}

def stage_needs(S, R, N, t, e):
  %add_zero(Nat.add(S, R)) : {_ == Nat.mul(N, t) : Nat}
  e

# Certificates for the selector's 3-planet pick
# ---------------------------------------------
# P2=24, S2=15, P1=13, S1=8, so R1=34, R2=63.
# Sun driven ratio is S1*(P1*R2 - P2*R1) / ((S1+R1)*P1*R2) = 24/34398 = 4/5733.

law cert_ratio:
  {(24 * 5733 : U32) == (4 * (42 * (13 * 63)) : U32) : U32}

def cert_ratio():
  {==}

law cert_stage1:
  {Nat.add(8n, 34n) == Nat.mul(3n, 14n) : Nat}

def cert_stage1():
  {==}

law cert_stage2:
  {Nat.add(15n, 63n) == Nat.mul(3n, 26n) : Nat}

def cert_stage2():
  {==}
