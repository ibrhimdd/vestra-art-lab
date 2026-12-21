import numpy as np

def build_shell(V, tris, N, mask, offset=0.005, name='shell'):
    """A tight layer over the masked part of the body.

    Every vertex of the masked region is pushed out along its normal; the
    boundary of that patch is then joined back to the skin, so the layer has a
    hem that meets the body instead of a floating open edge.
    """
    idx = np.where(mask)[0]
    keep = set(idx.tolist())
    faces = np.array([t for t in tris if all(v in keep for v in t)], dtype=np.int64)
    if len(faces) == 0:
        return None, None
    local = {v: i for i, v in enumerate(idx)}
    P = V[idx] + N[idx] * offset
    out = [tuple(local[v] for v in f) for f in faces]
    edges = {}
    for f in faces:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            key = (min(a, b), max(a, b))
            edges[key] = edges.get(key, 0) + 1
    boundary = [k for k, c in edges.items() if c == 1]
    if not boundary:
        return P, np.array(out, dtype=np.int64)
    adj = {}
    for a, b in boundary:
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    start = next(iter(adj))
    loop = [start]
    prev = None
    cur = start
    while True:
        nxt = [v for v in adj[cur] if v != prev]
        if not nxt:
            break
        prev, cur = cur, nxt[0]
        if cur == start:
            break
        loop.append(cur)
    skin = np.array([V[v] for v in loop])
    P2 = np.vstack([P, skin])
    ring = {v: len(P) + i for i, v in enumerate(loop)}
    for i in range(len(loop)):
        a, b = loop[i], loop[(i + 1) % len(loop)]
        out.append((local[a], local[b], ring[b]))
        out.append((local[a], ring[b], ring[a]))
    return P2, np.array(out, dtype=np.int64)
