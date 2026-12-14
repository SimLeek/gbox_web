# Thin ring under n equal point loads (radial Wr outward, tangential Wt) at the
# pitch-free centroid radius R, tangential loads balanced by a uniform shear flow.
# Cyclic symmetry: F0 from statics, M0 from Castigliano (dU/dM0 = 0).
import sympy as sp
phi, psi, th, R, Wr, Wt, M0 = sp.symbols('phi psi theta R W_r W_t M0', real=True)
er = lambda a: sp.Matrix([sp.cos(a), sp.sin(a)])
et = lambda a: sp.Matrix([-sp.sin(a), sp.cos(a)])
cross = lambda a, b: a[0]*b[1] - a[1]*b[0]
rot = lambda a: sp.Matrix([[sp.cos(a), -sp.sin(a)], [sp.sin(a), sp.cos(a)]])
W = Wr*er(0) + Wt*et(0)
q = Wt/(2*th*R)               # shear flow per length, opposite to Wt (n = pi/theta)
f = lambda a: -q*et(a)        # load per length
# F(phi) = F0 - int_0^phi f R dpsi ; cyclic: F(2th-) = Rot(2th) (F0 + W)
F0x, F0y = sp.symbols('F0x F0y')
F0 = sp.Matrix([F0x, F0y])
intf = lambda b: sp.Matrix([sp.integrate(f(psi)[i]*R, (psi, 0, b)) for i in range(2)])
sol = sp.solve(list(F0 - intf(2*th) - rot(2*th)*(F0 + W)), [F0x, F0y], dict=True)[0]
F0 = F0.subs(sol)
F = sp.simplify(F0 - intf(phi))
# M(phi) = M0 + (r(phi) - r(0)) x (-F0)... from moment balance of [0, phi]
r = lambda a: R*er(a)
Mphi = M0 - cross(r(0) - r(phi), -F0) * 1  # placeholder sign fixed below
# moment balance about section point: M(phi) - M0 + (r0 - rphi) x (-F0) + int (r(psi)-r(phi)) x f R dpsi = 0
integrand = cross(r(psi) - r(phi), f(psi)) * R
Mphi = M0 - cross(r(0) - r(phi), -F0) - sp.integrate(integrand, (psi, 0, phi))
Mphi = sp.simplify(Mphi)
U = sp.integrate(Mphi**2, (phi, 0, 2*th))
M0s = sp.solve(sp.diff(U, M0), M0)[0]
Mf = sp.simplify(Mphi.subs(M0, M0s))
Nf = sp.simplify(F.dot(et(phi)))   # hoop (axial) force, tension +
print("M(phi) =", sp.simplify(sp.expand_trig(Mf)))
print("N(phi) =", sp.simplify(Nf))
import pickle; pickle.dump((Mf, Nf), open('ring.pkl', 'wb'))
