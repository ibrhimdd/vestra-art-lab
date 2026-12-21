#!/usr/bin/env python3
"""Build public/models/female-mannequin.glb from MakeHuman CC0 assets.

Everything here comes from the MakeHuman project and is CC0 1.0 Universal
(assets are explicitly CC0 since September 2020, see
https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md):

  body      makehuman/data/3dobjs/base.obj                (basemesh hm08, group "body")
  female    makehuman/data/targets/macrodetails/caucasian-female-young.target
  eyes      makehuman/data/eyes/low-poly/low-poly.obj + data/eyes/materials/brown_eye_256.png
  hair      makehuman_system_assets/hair/elvs_short_hair (CC0 asset pack)
  eyebrows  makehuman_system_assets/eyebrows/eyebrow004  (CC0 asset pack)

Run: python3 tools/build-mannequin.py (needs numpy + the source files listed
in tools/mannequin-sources.md).
"""
import numpy as np, json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import load_obj
from lib2 import torso_metrics
from glb import Glb
from hair import build_hair
from shell import build_shell

SRC = os.environ.get('MH_SRC', '/tmp/mh')
OUT_GLB = os.environ.get('OUT_GLB', '/tmp/out/female-mannequin.glb')
OUT_JSON = os.environ.get('OUT_JSON', '/tmp/out/female-mannequin.landmarks.json')
HEIGHT = 1.72

def srgb_to_linear(c):
    c = np.array(c, dtype=float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

# ------------------------------------------------------------------ body
Vb, _, _ = load_obj(f'{SRC}/base.obj')
body_faces = []
group = None
for line in open(f'{SRC}/base.obj'):
    if line.startswith('g '):
        group = line.split()[1]
    elif line.startswith('f ') and group == 'body':
        body_faces.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])

T = np.loadtxt(f'{SRC}/caucasian-female-young.target', comments='#')
D = np.zeros_like(Vb)
D[T[:, 0].astype(int)] = T[:, 1:4]

used = sorted({i for vi in body_faces for i in vi})
remap = {o: i for i, o in enumerate(used)}
yv = (Vb + D)[used, 1]
ymin, ymax = yv.min(), yv.max()
scale = HEIGHT / (ymax - ymin)

def transform(P):
    W = (P - np.array([0.0, ymin, 0.0])) * scale
    return W

W = transform((Vb + D)[used])
W[:, 0] -= (W[:, 0].min() + W[:, 0].max()) / 2
W[:, 2] -= (W[:, 2].min() + W[:, 2].max()) / 2

tris = []
for vi in body_faces:
    for k in range(1, len(vi) - 1):
        tris.append((remap[vi[0]], remap[vi[k]], remap[vi[k + 1]]))
tris = np.array(tris, dtype=np.int64)

def normals(V, t):
    n = np.zeros_like(V)
    e1 = V[t[:, 1]] - V[t[:, 0]]
    e2 = V[t[:, 2]] - V[t[:, 0]]
    fn = np.cross(e1, e2)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    ln = np.linalg.norm(n, axis=1)
    ln[ln == 0] = 1.0
    return n / ln[:, None]

def smooth_regions(V, tris, regions, weight=0.65, iterations=8):
    """Relax a soft region towards its neighbours.

    A dress form has no nipple or pelvic detail, and a real base mesh does.
    Averaging a vertex with its neighbours inside a falloff sphere removes the
    small protrusions while leaving the underlying breast and hip volume, so the
    body still reads as a human figure. Set MH_SMOOTH=0 to keep the anatomical
    mesh.
    """
    if not regions:
        return V, 0
    edges = np.vstack([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    edges = np.vstack([edges, edges[:, ::-1]])
    order = np.argsort(edges[:, 0])
    edges = edges[order]
    counts = np.bincount(edges[:, 0], minlength=len(V))
    starts = np.concatenate([[0], np.cumsum(counts)[:-1]])
    weights = np.zeros(len(V))
    for centre, radius in regions:
        d = np.linalg.norm(V - np.array(centre), axis=1)
        weights = np.maximum(weights, np.clip(1.0 - d / radius, 0, 1) ** 1.5)
    touched = weights > 0.01
    if not touched.any():
        return V, 0
    out = V.copy()
    safe_counts = np.maximum(counts, 1)[:, None]
    w = (weight * weights)[touched, None]
    for _ in range(iterations):
        acc = np.zeros_like(out)
        np.add.at(acc, edges[:, 0], out[edges[:, 1]])
        means = acc / safe_counts
        out[touched] = out[touched] * (1 - w) + means[touched] * w
    return out, int(touched.sum())

# ------------------------------------------------------------------ proxies
def load_proxy(name, obj_name):
    V, VT, F = load_obj(f'{SRC}/{obj_name}')
    # transfer the body morph to the proxy through its nearest body vertices
    base = Vb[used]
    d2 = ((V[:, None, :] - base[None, :, :]) ** 2).sum(axis=2)
    k = 6
    near = np.argsort(d2, axis=1)[:, :k]
    w = 1.0 / (np.sqrt(np.take_along_axis(d2, near, axis=1)) + 1e-4)
    w /= w.sum(axis=1, keepdims=True)
    disp = np.einsum('nk,nkd->nd', w, D[used][near])
    Vm = transform(V + disp)
    Vm[:, 0] -= (W[:, 0].min() + W[:, 0].max()) / 2 * 0  # same centre shift as body
    cx = (transform((Vb + D)[used])[:, 0].min() + transform((Vb + D)[used])[:, 0].max()) / 2
    cz = (transform((Vb + D)[used])[:, 2].min() + transform((Vb + D)[used])[:, 2].max()) / 2
    Vm[:, 0] -= cx; Vm[:, 2] -= cz
    t = []
    for vi, ti in F:
        for j in range(1, len(vi) - 1):
            t.append((vi[0], vi[j], vi[j + 1]))
    t = np.array(t, dtype=np.int64)
    uv = VT.copy()
    if uv.shape[0] != V.shape[0]:
        uv = None
    return Vm, t, uv

eyesV, eyesT, eyesUV = load_proxy('eyes', 'low-poly.obj')
browV, browT, browUV = load_proxy('brows', 'eyebrow004.obj')
browV = browV + normals(browV, browT) * 0.004      # sit the brows on the skin, not inside it
hairV, hairT, hairUV = load_proxy('hair', 'short_messy.obj')

# eyes: the low-poly eyeball maps the whole 0..1 UV range per eye, so a texture
# atlas of two eyes smears both of them over each ball. Shade them instead:
# a warm-white sclera and a dark iris cone facing forward.
def fit_sphere(P):
    A = np.hstack([2*P, np.ones((len(P),1))])
    b = (P**2).sum(axis=1)
    sol, *_ = np.linalg.lstsq(A, b, rcond=None)
    c = sol[:3]
    r = np.sqrt(sol[3] + (c**2).sum())
    return c, r

eye_centres = []
for sign in (-1, 1):
    m = eyesV[:, 0] * sign > 0
    if m.any():
        c, r = fit_sphere(eyesV[m])
        eye_centres.append((sign, c))
        print('eye', 'right' if sign > 0 else 'left', 'centre', np.round(c, 4), 'radius', round(float(r), 4))
iris_tris = []
sclera_tris = []
for t in eyesT:
    c = eyesV[list(t)].mean(axis=0)
    is_iris = False
    for sign, ctr in eye_centres:
        d = c - ctr
        if np.linalg.norm(d) < 1e-9:
            continue
        cosang = d[2] / np.linalg.norm(d)
        if cosang > np.cos(np.radians(26)):
            is_iris = True
    (iris_tris if is_iris else sclera_tris).append(tuple(t))
iris_tris = np.array(iris_tris, dtype=np.int64)
sclera_tris = np.array(sclera_tris, dtype=np.int64)
print('eye tris: sclera', len(sclera_tris), 'iris', len(iris_tris))

# ------------------------------------------------------------------ landmarks
rows = torso_metrics(W, tris)
prof = {round(r['y'], 2): r for r in rows}
H = W[:, 1].max()
def pick(pred):
    return [r for r in rows if pred(r)]
waist = min(pick(lambda r: 0.60 * H < r['y'] < 0.72 * H and r['half'] > 0.08), key=lambda r: r['half'])
hip = max(pick(lambda r: 0.45 * H < r['y'] < waist['y'] - 0.02 and r['half'] > 0.08), key=lambda r: r['half'])
bust = max(pick(lambda r: waist['y'] + 0.02 < r['y'] < 0.80 * H and 0.08 < r['half'] < 0.19), key=lambda r: r['half'])
shoulderY = max(r['y'] for r in rows if r['half'] > 0.13 and r['y'] > 0.78 * H)
arm = []
for r in rows:
    if r['y'] > shoulderY: continue
    c = [a for a in r['arms'] if (a[0] + a[1]) / 2 > 0.05]
    if not c: continue
    a = max(c, key=lambda q: q[1] - q[0])
    arm.append((r['y'], (a[0] + a[1]) / 2, (a[1] - a[0]) / 2))
upper = [(y, x) for y, x, rr in arm if 0.58 * H < y < shoulderY]
k, b = np.polyfit(np.array([p[0] for p in upper]), np.array([p[1] for p in upper]), 1)
radii = [rr for y, x, rr in arm if 0.58 * H < y < shoulderY]
legs = []
from lib2 import sections, rings
leg_ys = np.arange(0.15 * H, 0.34 * H, 0.01)
for y, pts in sorted(sections(W, tris, leg_ys).items()):
    for a in rings(pts, 0.03):
        c = (a[0] + a[1]) / 2
        if c > 0.02 and (a[1] - a[0]) > 0.04:
            legs.append(c)
# wrist: where the arm tube is thinnest below the elbow; the sleeve must stop there
lower = [(y, x, rr) for y, x, rr in arm if 0.60 * H < y < 0.645 * H]
wrist = min(lower, key=lambda q: q[2]) if lower else None
armLen = None
if wrist:
    dx = wrist[1] - (k * shoulderY + b)
    dy = shoulderY - wrist[0]
    armLen = float(np.hypot(dx, dy))
# A dress form has no nipple or pelvic detail. Relax those two regions only.
if os.environ.get('MH_SMOOTH', '1') != '0':
    chest = (W[:, 1] > 1.20) & (W[:, 1] < 1.36) & (np.abs(W[:, 0]) > 0.02) & (np.abs(W[:, 0]) < 0.12)
    regions = []
    for sign in (-1, 1):
        m = chest & (W[:, 0] * sign > 0)
        if m.any():
            idx = np.where(m)[0][np.argmax(W[m, 2])]
            regions.append((W[idx].copy(), 0.045))
    pelvis = (W[:, 1] > 0.80) & (W[:, 1] < 0.96) & (np.abs(W[:, 0]) < 0.09) & (W[:, 2] > 0.0)
    if pelvis.any():
        idx = np.where(pelvis)[0][np.argmax(W[pelvis, 2])]
        regions.append((W[idx].copy(), 0.06))
    W, moved = smooth_regions(W, tris, regions, weight=0.7, iterations=10)
    print('dress-form smoothing moved', moved, 'vertices around', [np.round(r[0], 3).tolist() for r in regions])

landmarks = {
    'armLength': round(armLen, 3),
    'height': round(float(H), 3),
    'shoulderY': round(float(shoulderY), 3),
    'bustY': round(float(bust['y']), 3),
    'bustHalfWidth': round(float(bust['half']), 3),
    'bustHalfDepth': round(float(bust['depth']), 3),
    'waistY': round(float(waist['y']), 3),
    'waistHalfWidth': round(float(waist['half']), 3),
    'waistHalfDepth': round(float(waist['depth']), 3),
    'hipY': round(float(hip['y']), 3),
    'hipHalfWidth': round(float(hip['half']), 3),
    'hipHalfDepth': round(float(hip['depth']), 3),
    'armXShoulder': round(float(k * shoulderY + b), 3),
    'armSlope': round(float(-k), 3),
    'armRadiusTop': round(float(max(radii)), 3),
    'armRadiusBottom': round(float(min(radii)), 3),
    'legX': round(float(np.median(legs)), 3),
}
print('eyes y', round(float(eyesV[:,1].min()),3), round(float(eyesV[:,1].max()),3),
      '| brows y', round(float(browV[:,1].min()),3), round(float(browV[:,1].max()),3),
      '| head top', round(float(W[:,1].max()),3), '| z head', round(float(W[:,2].max()),3), round(float(W[:,2].min()),3))
print(json.dumps(landmarks, indent=2))

# ------------------------------------------------------------------ glb
g = Glb(extras={'source': 'MakeHuman CC0 assets (base.obj hm08 + caucasian-female-young target, '
                          'low-poly eyes, system-assets short_messy hair, eyebrow004)',
                'licence': 'CC0 1.0 Universal',
                'licenceUrl': 'https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md',
                'builtBy': 'tools/build-mannequin.py', 'landmarks': landmarks})
skin = g.material({'name': 'MannequinSkin', 'pbrMetallicRoughness': {
    'baseColorFactor': [*srgb_to_linear([227, 203, 188]), 1.0],
    'metallicFactor': 0.0, 'roughnessFactor': 0.86}})
hair_col = g.material({'name': 'Hair', 'doubleSided': True, 'alphaMode': 'MASK', 'alphaCutoff': 0.35,
    'pbrMetallicRoughness': {'baseColorFactor': [*srgb_to_linear([92, 66, 52]), 1.0],
                             'metallicFactor': 0.0, 'roughnessFactor': 0.6}})
brow_col = g.material({'name': 'Eyebrows', 'doubleSided': True,
    'pbrMetallicRoughness': {'baseColorFactor': [*srgb_to_linear([62, 44, 34]), 1.0],
                             'metallicFactor': 0.0, 'roughnessFactor': 0.85}})
sm = g.sampler()
hair_tex = g.texture(g.image(f'{SRC}/short_messy_diffuse.png'), sm)
brow_tex = g.texture(g.image(f'{SRC}/eyebrow004_256.png'), sm)
eye_tex = g.texture(g.image(f'{SRC}/brown_eye_256.png'), sm)
hair_mat = g.material({'name': 'HairTextured', 'doubleSided': True, 'alphaMode': 'MASK', 'alphaCutoff': 0.3,
    'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'baseColorTexture': {'index': hair_tex},
                             'metallicFactor': 0.0, 'roughnessFactor': 0.55}})
brow_mat = g.material({'name': 'EyebrowTextured', 'doubleSided': True, 'alphaMode': 'MASK', 'alphaCutoff': 0.4,
    'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'baseColorTexture': {'index': brow_tex},
                             'metallicFactor': 0.0, 'roughnessFactor': 0.8}})
sclera_mat = g.material({'name': 'EyeWhite', 'pbrMetallicRoughness': {
    'baseColorFactor': [*srgb_to_linear([238, 233, 226]), 1.0],
    'metallicFactor': 0.0, 'roughnessFactor': 0.35}})
iris_mat = g.material({'name': 'EyeIris', 'pbrMetallicRoughness': {
    'baseColorFactor': [*srgb_to_linear([74, 48, 30]), 1.0],
    'metallicFactor': 0.0, 'roughnessFactor': 0.25}})

g.node('Body', g.mesh('Body', W, normals(W, tris), tris, skin))
eyeN = normals(eyesV, eyesT)
g.node('EyeWhites', g.mesh('EyeWhites', eyesV, eyeN, sclera_tris, sclera_mat))
g.node('EyeIrises', g.mesh('EyeIrises', eyesV, eyeN, iris_tris, iris_mat))
g.node('Eyebrows', g.mesh('Eyebrows', browV, normals(browV, browT), browT, brow_col))
hairP, hairTri = build_hair(W, tris, normals(W, tris))
g.node('Hair', g.mesh('Hair', hairP, normals(hairP, hairTri), hairTri, hair_col))

# A base layer the mannequin always wears: the fitting room is used by students
# and the skirt-only view must show a garment, not bare skin. It is a tight
# shell over the torso and hips in the mannequin's own neutral colour.
bodyN = normals(W, tris)
half = np.interp(W[:, 1], [0.55, 1.05, 1.28, 1.33], [0.205, 0.16, 0.175, 0.19])
base_mask = (W[:, 1] > 0.58) & (W[:, 1] < 1.315) & (np.abs(W[:, 0]) < half)
baseV, baseT = build_shell(W, tris, bodyN, base_mask, offset=0.006)
base_mat = g.material({'name': 'BaseLayer', 'doubleSided': False, 'pbrMetallicRoughness': {
    'baseColorFactor': [*srgb_to_linear([186, 181, 170]), 1.0],
    'metallicFactor': 0.0, 'roughnessFactor': 0.92}})
g.node('BaseLayer', g.mesh('BaseLayer', baseV, normals(baseV, baseT), baseT, base_mat))
print('base layer vertices', len(baseV))
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
size = g.write(OUT_GLB)
print('wrote', OUT_GLB, size, 'bytes')
json.dump(landmarks, open(OUT_JSON, 'w'), indent=2)
print('wrote', OUT_JSON)
