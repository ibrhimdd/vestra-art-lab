import numpy as np

def build_hair(W, tris, N, front=1.668, slope=0.55, rim_drop_side=0.062, rim_drop_front=0.004):
    y = W[:,1]
    # hairline: above the brows at the front, dropping to the nape at the back
    thr = front - slope * np.maximum(0.0, -W[:,2])
    sel = y > thr
    sel &= y > 1.49
    idx = np.where(sel)[0]
    keep = set(idx.tolist())
    faces = [t for t in tris if all(v in keep for v in t)]
    if not faces:
        return None, None
    faces = np.array(faces)
    # vertex offset along the body normal, thicker at the crown
    ytop = y[idx].max()
    t = 0.005 + 0.013 * np.clip((y[idx] - thr[idx].mean()) / max(1e-6, ytop - thr[idx].mean()), 0, 1)
    P = W[idx] + N[idx] * t[:, None]
    local = {v:i for i,v in enumerate(idx)}
    out_tris = [tuple(local[v] for v in f) for f in faces]
    # boundary edges of the scalp patch
    edges = {}
    for f in faces:
        for a,b in ((f[0],f[1]),(f[1],f[2]),(f[2],f[0])):
            key = (min(a,b), max(a,b))
            edges[key] = edges.get(key, 0) + 1
    boundary = [k for k,c in edges.items() if c == 1]
    # ordered boundary loop
    adj = {}
    for a,b in boundary:
        adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    if not adj:
        return P, np.array(out_tris)
    start = next(iter(adj))
    loop = [start]; prev = None; cur = start
    while True:
        nxt = [v for v in adj[cur] if v != prev]
        if not nxt: break
        prev, cur = cur, nxt[0]
        if cur == start: break
        loop.append(cur)
    # rim ring: push the boundary outward/down, less at the forehead
    rim = {}
    for v in loop:
        p = P[local[v]]
        r = np.hypot(p[0], p[2])
        outward = np.array([p[0], 0, p[2]]) / r if r > 1e-6 else np.zeros(3)
        fz = np.clip((0.02 - p[2]) / 0.12, 0, 1)        # 0 at the forehead, 1 at the back
        drop = rim_drop_front + (rim_drop_side - rim_drop_front) * fz
        flare = 0.004 + 0.018 * fz
        rim[v] = p + outward * flare + np.array([0, -drop, 0])
    base = len(P)
    P2 = np.vstack([P, np.array([rim[v] for v in loop])])
    rim_index = {v: base + i for i, v in enumerate(loop)}
    tris2 = list(out_tris)
    n = len(loop)
    for i in range(n):
        a = loop[i]; b = loop[(i+1) % n]
        tris2.append((local[a], local[b], rim_index[b]))
        tris2.append((local[a], rim_index[b], rim_index[a]))
    return P2, np.array(tris2, dtype=np.int64)
