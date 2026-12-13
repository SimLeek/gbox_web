# Frame FE check of the thin ring formulas: polygon of Euler-Bernoulli elements.
import numpy as np, math
def fe(n, Wr, Wt, R=50.0, ne=720, E=2e3, b=10.0, t=0.5):
    A, I = b*t, b*t**3/12
    ang = np.arange(ne)*2*math.pi/ne
    xy = np.c_[R*np.cos(ang), R*np.sin(ang)]
    K = np.zeros((3*ne, 3*ne)); P = np.zeros(3*ne)
    for e in range(ne):
        i, j = e, (e+1) % ne
        d = xy[j]-xy[i]; L = np.hypot(*d); c, s = d/L
        k = np.zeros((6, 6))
        a, b1, b2, b3 = E*A/L, 12*E*I/L**3, 6*E*I/L**2, 4*E*I/L
        k[np.ix_([0,3],[0,3])] = [[a,-a],[-a,a]]
        k[np.ix_([1,2,4,5],[1,2,4,5])] = [[b1,b2,-b1,b2],[b2,b3,-b2,b3/2],[-b1,-b2,b1,-b2],[b2,b3/2,-b2,b3]]
        T = np.zeros((6,6)); r = np.array([[c,s,0],[-s,c,0],[0,0,1]]); T[:3,:3]=r; T[3:,3:]=r
        kg = T.T@k@T; idx = [3*i,3*i+1,3*i+2,3*j,3*j+1,3*j+2]
        K[np.ix_(idx,idx)] += kg
    step = ne//n
    for k_ in range(n):
        a_ = ang[k_*step]; node = k_*step
        P[3*node:3*node+2] += Wr*np.array([math.cos(a_), math.sin(a_)]) + Wt*np.array([-math.sin(a_), math.cos(a_)])
    q = n*Wt/(2*math.pi*R)
    for node in range(ne):   # lumped shear flow
        a_ = ang[node]; P[3*node:3*node+2] -= q*(2*math.pi*R/ne)*np.array([-math.sin(a_), math.cos(a_)])
    # remove rigid modes with tiny springs at all nodes (loads self-equilibrated)
    pass
    u = np.linalg.lstsq(K, P, rcond=1e-12)[0]
    # element end moments
    Ms = []
    for e in range(ne):
        i, j = e, (e+1) % ne
        d = xy[j]-xy[i]; L = np.hypot(*d); c, s = d/L
        r = np.array([[c,s,0],[-s,c,0],[0,0,1]])
        ul = np.r_[r@u[3*i:3*i+3], r@u[3*j:3*j+3]]
        b1, b2, b3 = 12*E*I/L**3, 6*E*I/L**2, 4*E*I/L
        Mi = b2*ul[1] + b3*ul[2] - b2*ul[4] + b3/2*ul[5]
        Ms.append(Mi)
    return ang, np.array(Ms)
def closed(n, Wr, Wt, R, phi):
    th = math.pi/n
    return -R*(Wr*th*np.cos(phi-th) - Wr*math.sin(th) - Wt*phi*math.sin(th) + Wt*th*math.sin(th) + Wt*th*np.sin(phi-th))/(2*th*math.sin(th))
for n in (2, 3, 4, 6):
    for Wr, Wt in ((1, 0), (0, 1), (0.36, 1)):
        ang, M = fe(n, Wr, Wt)
        th2 = 2*math.pi/n
        ph = np.mod(ang, th2)
        Mc = closed(n, Wr, Wt, 50.0, ph)
        # FE end-moment sign convention may differ: compare by best sign
        e1 = np.max(np.abs(M - Mc)); e2 = np.max(np.abs(M + Mc))
        print(n, Wr, Wt, 'max|M| closed %.4f fe %.4f  diff %.4f' % (np.max(np.abs(Mc)), np.max(np.abs(M)), min(e1, e2)))
