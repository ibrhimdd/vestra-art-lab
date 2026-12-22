/**
 * Landmarks of the fitting-room mannequin, in metres above the floor for the
 * 1.72 m figure. They are measured from the mesh itself by
 * tools/build-mannequin.py (which also writes
 * public/models/female-mannequin.landmarks.json), because the garment
 * projection anchors every panel to these numbers: the bodice runs from
 * SHOULDER_Y to WAIST_Y, the skirt starts at WAIST_Y, and the sleeve is a tube
 * swept along the arm centreline in ARM_STATIONS, from the shoulder joint
 * through the elbow to the wrist.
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

// The arm is a jointed limb, not a straight column. Read from the shipped body,
// its centreline leaves the shoulder at about 33 degrees from vertical, reaches
// the elbow at x = 0.29, z = -0.09 and then bends forward, so the forearm runs
// down and out in front of the upper arm and the hand comes out angled. A sleeve
// built on one straight axis hangs vertical in side view while the forearm
// swings out in front of it, which is the gap that opens at the elbow.
// Each row is [arc length from the shoulder joint, y, x, z, half width across the
// arm, half depth front to back] in metres, measured on the +x arm; the -x arm is
// its mirror. The section is not round - it is wider across than deep, and it
// deepens again at the wrist - so the sleeve ring carries both numbers.
export const ARM_STATIONS = [
  // [arc from shoulder, y, x, z, half width across the arm, half depth front to back]
  [0.000, 1.400, 0.200, -0.089, 0.055, 0.052],
  [0.065, 1.340, 0.225, -0.089, 0.056, 0.052],
  [0.105, 1.300, 0.230, -0.086, 0.052, 0.048],
  [0.155, 1.260, 0.260, -0.086, 0.045, 0.045],
  [0.195, 1.230, 0.286, -0.086, 0.042, 0.044],
  [0.250, 1.190, 0.323, -0.080, 0.038, 0.044],
  [0.294, 1.160, 0.349, -0.062, 0.042, 0.046],
  [0.342, 1.130, 0.375, -0.034, 0.036, 0.034],
  [0.376, 1.110, 0.392, -0.013, 0.034, 0.033],
  [0.415, 1.090, 0.412, 0.014, 0.032, 0.028],
  [0.474, 1.060, 0.439, 0.057, 0.030, 0.027],
  [0.511, 1.040, 0.452, 0.086, 0.035, 0.039],
  [0.544, 1.020, 0.456, 0.112, 0.047, 0.042],
]

// The sleeve's top edge is a cap curve, so the tube is closed over a dome this
// far above the shoulder joint, which keeps the top of the sleeve buried in the
// bodice at the armhole.
export const ARM_CAP_ABOVE_SHOULDER = 0

// The body is shallower than it is wide: at the bust its half depth is 0.109 m
// against a half width of 0.155 m, and at the waist 0.089 against 0.125. The
// cloth uses the same ratio so the panels sit on the chest instead of floating
// in front of it.
export const BODY_DEPTH_RATIO = 0.75

// Cross-section of the torso every 5 cm, read from the shipped body
// (public/models/female-mannequin.glb): [height, centre z, half depth, half width].
// The scanned body is not centred on z = 0 - its back sits 4-5 cm further from
// the origin than its chest - so a garment built symmetric about z = 0 runs
// INSIDE the back and disappears there. The half width is what gives the dress
// its waist: the body narrows from 0.201 at the hip to 0.134 at the waist and
// opens again to 0.172 at the bust, so a garment that ignores it hangs as a box.
export const BODY_SECTION = [
  [0.45, -0.067, 0.068, 0.211],
  [0.50, -0.050, 0.063, 0.196],
  [0.55, -0.049, 0.067, 0.190],
  [0.60, -0.049, 0.083, 0.194],
  [0.65, -0.047, 0.087, 0.196],
  [0.70, -0.048, 0.091, 0.197],
  [0.75, -0.061, 0.102, 0.201],
  [0.80, -0.075, 0.111, 0.199],
  [0.85, -0.091, 0.121, 0.195],
  [0.90, -0.090, 0.123, 0.180],
  [0.95, -0.080, 0.127, 0.172],
  [1.00, -0.061, 0.114, 0.162],
  [1.05, -0.048, 0.098, 0.147],
  [1.10, -0.042, 0.094, 0.138],
  [1.15, -0.043, 0.098, 0.134],
  [1.20, -0.048, 0.103, 0.168],
  [1.25, -0.052, 0.118, 0.172],
  [1.30, -0.061, 0.118, 0.176],
  [1.35, -0.077, 0.101, 0.182],
  [1.40, -0.092, 0.084, 0.190],
]

/** Centre line, half depth and half width of the body at a given height. */
export function bodySectionAt(y) {
  const table = BODY_SECTION
  const first = table[0]
  const last = table[table.length - 1]
  if (!(y > first[0])) return { centerZ: first[1], halfDepth: first[2], halfWidth: first[3] }
  if (y >= last[0]) return { centerZ: last[1], halfDepth: last[2], halfWidth: last[3] }
  for (let i = 1; i < table.length; i += 1) {
    const [y1, c1, d1, w1] = table[i]
    if (y <= y1) {
      const [y0, c0, d0, w0] = table[i - 1]
      const t = (y - y0) / (y1 - y0)
      return {
        centerZ: c0 + (c1 - c0) * t,
        halfDepth: d0 + (d1 - d0) * t,
        halfWidth: w0 + (w1 - w0) * t,
      }
    }
  }
  return { centerZ: last[1], halfDepth: last[2], halfWidth: last[3] }
}
