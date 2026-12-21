import numpy as np

def sections(V, tris, ys, tol=1e-9):
    """Horizontal cross-sections: for each y, all triangle/plane intersection points (x,z)."""
    out = {}
    for y in ys:
        ty = V[:,1][tris]
        mn = ty.min(axis=1); mx = ty.max(axis=1)
        sel = (mn < y) & (mx > y)
        t = tris[sel]
        if len(t) == 0:
            continue
        pts = []
        for a, b in ((0,1),(1,2),(2,0)):
            va = V[t[:,a]]; vb = V[t[:,b]]
            ya = va[:,1]; yb = vb[:,1]
            cross = (ya - y) * (yb - y) < 0
            if not cross.any(): continue
            f = ((y - ya[cross]) / (yb[cross] - ya[cross]))[:,None]
            p = va[cross] + (vb[cross]-va[cross])*f
            pts.append(p[:,[0,2]])
        if pts:
            out[y] = np.vstack(pts)
    return out

def rings(points, gap):
    """Group 2D points into runs along x, return [(xmin,xmax,zmin,zmax,n)] sorted by x."""
    if len(points)==0: return []
    order = np.argsort(points[:,0]); p = points[order]
    groups=[]; start=0
    for i in range(1,len(p)):
        if p[i,0]-p[i-1,0] > gap:
            groups.append(p[start:i]); start=i
    groups.append(p[start:])
    return [(g[:,0].min(), g[:,0].max(), g[:,1].min(), g[:,1].max(), len(g)) for g in groups]

def torso_metrics(V, tris, gap=0.03):
    ys = np.arange(V[:,1].min()+0.005, V[:,1].max(), 0.01)
    sec = sections(V, tris, ys)
    rows=[]
    for y in sorted(sec):
        rs = rings(sec[y], gap)
        if not rs: continue
        torso=None
        for r in rs:
            if r[0]-1e-6 <= 0 <= r[1]+1e-6 and r[4]>=6:
                torso=r; break
        if torso is None: continue
        arms=[r for r in rs if r is not torso and (r[1]-r[0])>0.02 and r[4]>=6]
        rows.append(dict(y=float(y), half=(torso[1]-torso[0])/2, torso=torso, arms=arms,
                         depth=(torso[3]-torso[2])/2))
    return rows
