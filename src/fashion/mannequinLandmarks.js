/**
 * Landmarks of the fitting-room mannequin, in metres above the floor for the
 * 1.72 m figure. They are measured from the mesh itself by
 * tools/build-mannequin.py (which also writes
 * public/models/female-mannequin.landmarks.json), because the garment
 * projection anchors every panel to these numbers: the bodice runs from
 * SHOULDER_Y to WAIST_Y, the skirt starts at WAIST_Y, and the sleeve is a tube
 * around the arm centreline ARM_X_SHOULDER + drop * ARM_X_SLOPE.
 *
 * The asset is a MakeHuman CC0 base mesh (see public/models/README.md). If the
 * mesh is replaced, re-run the builder and update these numbers:
 * tests/mannequinModel.test.js fails when they no longer match the glb.
 */
export const BODY_HEIGHT = 1.72
export const BODY_ASSET = '/models/female-mannequin.glb'

export const SHOULDER_Y = 1.425
export const WAIST_Y = 1.115
export const HIP_Y = 0.775
export const ARM_X = 0.114
export const ARM_DROP = 0.015
export const ARM_X_SHOULDER = 0.114
export const ARM_X_SLOPE = 0.879
export const ARM_RADIUS_TOP = 0.053
export const ARM_RADIUS_BOTTOM = 0.02
export const ARM_LENGTH = 0.511
export const LEG_X = 0.158

// The body is shallower than it is wide: at the bust its half depth is 0.109 m
// against a half width of 0.155 m, and at the waist 0.089 against 0.125. The
// cloth uses the same ratio so the panels sit on the chest instead of floating
// in front of it.
export const BODY_DEPTH_RATIO = 0.75
