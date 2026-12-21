# Fitting-room mannequin asset

`female-mannequin.glb` is the body the 3D fitting room renders.

## Provenance and licence

Built from **MakeHuman** assets, all of them **CC0 1.0 Universal** (public domain
dedication). MakeHuman releases every graphical asset - the base mesh, targets,
proxies, textures - under CC0; only the program code is AGPL, and none of it is
used here.

| Part | Source | Licence |
| --- | --- | --- |
| Body base mesh (basemesh hm08, group `body`) | https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj | CC0 1.0 |
| Female proportions | https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/targets/macrodetails/caucasian-female-young.target | CC0 1.0 |
| Eyeballs (low-poly proxy) | https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/eyes/low-poly/low-poly.obj | CC0 1.0 |
| Hair (short_messy, used for the hairline reference only) | makehuman_system_assets, `hair/elvs_short_hair` | CC0 1.0 |
| Eyebrows (eyebrow004) | makehuman_system_assets, `eyebrows/eyebrow004` | CC0 1.0 |

Licence statement: https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md
("The assets ... have been released under CC0 1.0 Universal") and
https://static.makehumancommunity.org/about/license.html

No attribution is required; it is recorded here so the asset can be traced and
replaced if the project ever wants a different body.

## Two bodies, one default

| File | What it is |
| --- | --- |
| `female-mannequin.glb` | the default: the same mesh with the areola and pelvic detail relaxed away (`MH_SMOOTH=1`), so the torso reads as a dress form |
| `female-mannequin-anatomical.glb` | the untouched base mesh, kept so the anatomical figure can be switched back on without rebuilding anything |

The smoothing is a falloff-limited Laplacian pass over two spheres (one per
breast apex, radius 4.5 cm, and the pubic region, radius 6 cm); it removes the
small protrusions and keeps the breast and hip volume. Rebuild either file with
`MH_SMOOTH=1` or `MH_SMOOTH=0`.

## What the default file contains

| Mesh | Material | Notes |
| --- | --- | --- |
| `Body` | `MannequinSkin` | hm08 base mesh with the female target applied, 13,380 vertices / 26,756 triangles |
| `EyeWhites` | `EyeWhite` | low-poly eyeballs, shaded white |
| `EyeIrises` | `EyeIris` | the forward 26 degree cone of each eyeball |
| `Eyebrows` | `Eyebrows` | eyebrow004 proxy, pushed 4 mm onto the skin |
| `Hair` | `Hair` | a shell built from the scalp: a short bob with a hairline above the brows |
| `BaseLayer` | `BaseLayer` | a tight neutral layer over the torso and hips, always worn under the garment |

Everything is metres, Y up, feet on the floor, facing +Z, scaled to 1.72 m and
centred on the origin, so `Fashion3DStudio`'s auto-scale is a no-op and the
landmarks in `src/fashion/mannequinLandmarks.js` are the real heights.

`female-mannequin.landmarks.json` holds the numbers measured from the mesh by
the builder. The garment projection is anchored to them, and
`tests/mannequinModel.test.js` fails if the glb and the constants drift apart.

## Base layer

`BaseLayer` is a 6 mm shell over the torso and hips in the mannequin's neutral
colour, with its hem joined back to the skin so it has no open edge. The fitting
room is used by students and the skirt-only view has to show a garment rather
than bare skin. It is a separate mesh, so it can be hidden: the fitting room has
a "الطبقة الأساسية" toggle, and any other consumer can hide the node by name.

## Rebuilding

```
python3 tools/mannequin/build.py
```

The script needs numpy and the source files listed above (it reads them from
`MH_SRC`, default `/tmp/mh`). It rewrites both the glb and the landmarks json.
