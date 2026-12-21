import numpy as np

def load_obj(path):
    V=[];VT=[];F=[]
    for line in open(path):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '):
            VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('f '):
            vi=[];ti=[]
            for tok in line.split()[1:]:
                p=tok.split('/')
                vi.append(int(p[0])-1)
                ti.append(int(p[1])-1 if len(p)>1 and p[1] else -1)
            F.append((vi,ti))
    return np.array(V,dtype=np.float64), (np.array(VT,dtype=np.float64) if VT else None), F

def split_runs(xs, gap):
    """xs sorted; return list of (lo,hi) runs separated by gaps > gap"""
    s=np.sort(xs)
    runs=[]; start=s[0]; prev=s[0]
    for v in s[1:]:
        if v-prev>gap:
            runs.append((start,prev)); start=v
        prev=v
    runs.append((start,prev))
    return runs

def torso_profile(V, ymin, step=0.01, slab=0.008, gap=0.02, minpts=4):
    """For each height: runs of x. torso = run containing x=0."""
    ymax=V[:,1].max()
    rows=[]
    y=ymin
    while y < ymax:
        m=np.abs(V[:,1]-y)<slab
        if m.sum()>=minpts:
            runs=split_runs(V[m,0], gap)
            torso=None
            for a,b in runs:
                if a-1e-6 <= 0 <= b+1e-6: torso=(a,b); break
            if torso is None:
                # nearest run to 0
                torso=min(runs, key=lambda r: min(abs(r[0]),abs(r[1])))
            arms=[r for r in runs if r is not torso and r!=torso]
            zs=V[m,2]
            rows.append(dict(y=y, half=(torso[1]-torso[0])/2, torso=torso, runs=runs,
                             arms=[r for r in arms if (r[1]-r[0])>0.01],
                             zmin=zs.min(), zmax=zs.max()))
        y+=step
    return rows

def arm_track(rows, ymin, ymax_arm, xsign=1):
    pts=[]
    for r in rows:
        if r['y']>ymax_arm: continue
        cand=[a for a in r['arms'] if (a[0]+a[1])/2*xsign>0]
        if not cand: continue
        a=max(cand,key=lambda c:c[1]-c[0])
        pts.append((r['y'],(a[0]+a[1])/2,(a[1]-a[0])/2))
    return pts

def normals_for(V, tris):
    n=np.zeros_like(V)
    for a,b,c in tris:
        e1=V[b]-V[a]; e2=V[c]-V[a]
        fn=np.cross(e1,e2)
        n[a]+=fn; n[b]+=fn; n[c]+=fn
    ln=np.linalg.norm(n,axis=1); ln[ln==0]=1
    return n/ln[:,None]

def triangulate(F):
    tris=[]
    for vi,ti in F:
        for k in range(1,len(vi)-1):
            tris.append((vi[0],vi[k],vi[k+1]))
    return np.array(tris,dtype=np.int64)
