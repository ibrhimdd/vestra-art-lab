// Position-based cloth solver: structural, shear and bend springs over the pattern's UV lattice.
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
// Body landmarks in metres, shared with the studio so the cloth collides with
// the figure that is actually drawn.
const ARM_X = 0.2
const LEG_X = 0.085
const HIP_Y = 0.92
const SLEEVE_MIN_RADIUS = 0.088
const TROUSER_MIN_RADIUS = 0.1
const distance3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * Lightweight position-based cloth solver for the triangulated pattern panel.
 * It welds duplicated non-indexed triangle vertices by their pattern UVs,
 * then solves structural, shear and two-hop bending constraints.
 */
export function createClothSolver(geometry, kind = 'bodice', measurements = {}, fitScale = 1, side = 1) {
  if (!geometry?.attributes?.position || !geometry?.attributes?.aPatternUv) return null

  const source = geometry.attributes.position
  const uv = geometry.attributes.aPatternUv
  const vertexCount = source.count
  const vertexNodeIndices = new Uint32Array(vertexCount)
  const nodes = []
  const lookup = new Map()

  for (let i = 0; i < vertexCount; i += 1) {
    const u = uv.getX(i)
    const v = uv.getY(i)
    const key = `${Math.round(u * 10000)}:${Math.round(v * 10000)}`
    let nodeIndex = lookup.get(key)
    if (nodeIndex === undefined) {
      nodeIndex = nodes.length
      lookup.set(key, nodeIndex)
      nodes.push({
        position: [source.getX(i), source.getY(i), source.getZ(i)],
        previous: [source.getX(i), source.getY(i), source.getZ(i)],
        rest: [source.getX(i), source.getY(i), source.getZ(i)],
        uv: [u, v],
        pinned: v < 0.035
      })
    }
    vertexNodeIndices[i] = nodeIndex
  }

  // Mass comes from the area each particle represents, not from a count. A
  // coarse panel and a fine panel then weigh the same per square metre, and the
  // coarse one no longer drags the fine one around at every seam.
  const nodeArea = new Float64Array(nodes.length)
  let totalArea = 0
  for (let i = 0; i + 2 < vertexCount; i += 3) {
    const ia = vertexNodeIndices[i], ib = vertexNodeIndices[i + 1], ic = vertexNodeIndices[i + 2]
    const pa = nodes[ia].rest, pb = nodes[ib].rest, pc = nodes[ic].rest
    const abx = pb[0] - pa[0], aby = pb[1] - pa[1], abz = pb[2] - pa[2]
    const acx = pc[0] - pa[0], acy = pc[1] - pa[1], acz = pc[2] - pa[2]
    const cx = aby * acz - abz * acy
    const cy = abz * acx - abx * acz
    const cz = abx * acy - aby * acx
    const area = Math.hypot(cx, cy, cz) * 0.5
    if (!Number.isFinite(area) || area <= 0) continue
    totalArea += area
    nodeArea[ia] += area / 3
    nodeArea[ib] += area / 3
    nodeArea[ic] += area / 3
  }
  const meanArea = totalArea > 0 ? totalArea / nodes.length : 1
  const inverseMass = new Float64Array(nodes.length)
  for (let i = 0; i < nodes.length; i += 1) {
    const area = nodeArea[i] > 1e-9 ? nodeArea[i] : meanArea * 0.05
    // A real pattern outline triangulates into slivers along its edge, so a
    // boundary node can own a thousandth of the mean area. Without a floor on
    // the mass that node answers every correction with a hundred times the
    // motion of its neighbours and the panel tears itself apart on frame one.
    inverseMass[i] = clamp(meanArea / area, 0.2, 4)
  }

  const adjacency = nodes.map(() => new Set())
  const constraints = []
  const edgeSet = new Set()
  const addConstraint = (a, b, stiffness, type) => {
    if (a === b) return
    const low = Math.min(a, b)
    const high = Math.max(a, b)
    const key = `${low}:${high}`
    if (edgeSet.has(key)) return
    edgeSet.add(key)
    const restLength = distance3(nodes[low].rest, nodes[high].rest)
    if (restLength > 0.0001) {
      constraints.push({ a: low, b: high, restLength, stiffness, type })
      adjacency[low].add(high)
      adjacency[high].add(low)
    }
  }

  // Triangle edges provide structural and diagonal/shear resistance.
  for (let i = 0; i + 2 < vertexCount; i += 3) {
    const a = vertexNodeIndices[i]
    const b = vertexNodeIndices[i + 1]
    const c = vertexNodeIndices[i + 2]
    addConstraint(a, b, 0.92, 'structural')
    addConstraint(b, c, 0.92, 'structural')
    addConstraint(c, a, 0.92, 'structural')
  }

  // A triangle mesh resists stretch through its edges but it shears and folds
  // freely without the other two spring families. Build them on the pattern's
  // own UV lattice so they follow the cloth, not the world-space shape.
  let cellU = Infinity, cellV = Infinity
  for (const constraint of constraints) {
    const du = Math.abs(nodes[constraint.a].uv[0] - nodes[constraint.b].uv[0])
    const dv = Math.abs(nodes[constraint.a].uv[1] - nodes[constraint.b].uv[1])
    if (du > 1e-6) cellU = Math.min(cellU, du)
    if (dv > 1e-6) cellV = Math.min(cellV, dv)
  }
  if (!Number.isFinite(cellU) || cellU <= 0) cellU = 1
  if (!Number.isFinite(cellV) || cellV <= 0) cellV = 1

  const lattice = new Map()
  const cellKey = (iu, iv) => `${iu}:${iv}`
  for (let index = 0; index < nodes.length; index += 1) {
    const key = cellKey(Math.round(nodes[index].uv[0] / cellU), Math.round(nodes[index].uv[1] / cellV))
    if (!lattice.has(key)) lattice.set(key, index)
  }
  const neighbour = (index, du, dv) => {
    const iu = Math.round(nodes[index].uv[0] / cellU) + du
    const iv = Math.round(nodes[index].uv[1] / cellV) + dv
    return lattice.get(cellKey(iu, iv))
  }

  for (let index = 0; index < nodes.length; index += 1) {
    // Shear springs across each cell diagonal: this is what stops the grid
    // collapsing into parallelograms and ribbons.
    for (const [du, dv] of [[1, 1], [1, -1]]) {
      const other = neighbour(index, du, dv)
      if (other !== undefined) addConstraint(index, other, 0.7, 'shear')
    }
    // Bend springs across two cells: resistance to folding without rigidity.
    for (const [du, dv] of [[2, 0], [0, 2]]) {
      const other = neighbour(index, du, dv)
      if (other !== undefined) addConstraint(index, other, 0.08, 'bend')
    }
  }

  const bustRadius = clamp((Number(measurements?.bust) || 92) / (2 * Math.PI * 100), 0.105, 0.19) * fitScale
  const waistRadius = clamp((Number(measurements?.waist) || 74) / (2 * Math.PI * 100), 0.085, 0.16) * fitScale
  const hipRadius = clamp((Number(measurements?.hip) || 98) / (2 * Math.PI * 100), 0.11, 0.20) * fitScale
  let frame = 0
  let disposed = false
  const seams = []

  const collideWithBody = node => {
    const v = node.uv[1]
    const x = node.position[0]
    const y = node.position[1]
    const z = node.position[2]

    if (kind === 'bodice' || kind === 'skirt') {
      const bodyRadius = kind === 'bodice'
        ? (v < 0.45
          ? bustRadius * (0.88 + 0.12 * (v / 0.45))
          : bustRadius + (waistRadius - bustRadius) * ((v - 0.45) / 0.55))
        // A skirt hangs from the hips; it does not inflate on the way down. The
        // old +0.13 m growth towards the hem ballooned the garment away from the
        // legs, which is what made the body read as coming through the cloth.
        : waistRadius + (hipRadius - waistRadius) * Math.min(1, v * 1.5) + v * 0.02 * fitScale
      // The body is an ellipse (wider across than deep), so the collision test
      // is the same ellipse the panel was projected onto. A circular test here
      // pushed the centre line of every panel outward and crumpled the sheet.
      const acrossRadius = bodyRadius * 1.24 + 0.018
      const depthRadius = bodyRadius * 0.94 + 0.018
      const ellipse = (x / acrossRadius) ** 2 + (z / depthRadius) ** 2
      if (ellipse > 0.000001 && ellipse < 1) {
        const scale = 1 / Math.sqrt(ellipse)
        node.position[0] *= scale
        node.position[2] *= scale
      }
      // Below the hip the body is two legs, not one column. Without them the
      // cloth has nothing to rest on under the hip and the legs show through it.
      if (kind === 'skirt') {
        const hipY = HIP_Y * fitScale
        if (y < hipY) {
          const drop = clamp((hipY - y) / hipY, 0, 1)
          const legRadius = lerp(0.082, 0.05, drop) * fitScale
          for (const sign of [-1, 1]) {
            const legX = sign * LEG_X * fitScale
            const dx = node.position[0] - legX
            const dz = node.position[2]
            const radial = Math.hypot(dx, dz)
            if (radial > 0.0001 && radial < legRadius) {
              const push = legRadius / radial
              node.position[0] = legX + dx * push
              node.position[2] = dz * push
            }
          }
        }
      }
    } else if (kind === 'sleeve') {
      // The sleeve hangs on the arm the studio actually draws: a vertical tube
      // centred on x = ±ARM_X, so the collision is a cylinder around that axis.
      const armX = side * ARM_X * fitScale
      const radial = Math.hypot(x - armX, z)
      const minimum = SLEEVE_MIN_RADIUS * fitScale
      if (radial > 0.0001 && radial < minimum) {
        const scale = minimum / radial
        node.position[0] = armX + (x - armX) * scale
        node.position[2] = z * scale
      }
    } else if (kind === 'trouser' || kind === 'trousers') {
      const legX = side * LEG_X * fitScale
      const radial = Math.hypot(x - legX, z)
      const minimum = TROUSER_MIN_RADIUS * fitScale
      if (radial > 0.0001 && radial < minimum) {
        const scale = minimum / radial
        node.position[0] = legX + (x - legX) * scale
        node.position[2] = z * scale
      }
    }
  }

  const reset = () => {
    for (const node of nodes) {
      node.position[0] = node.rest[0]
      node.position[1] = node.rest[1]
      node.position[2] = node.rest[2]
      node.previous[0] = node.rest[0]
      node.previous[1] = node.rest[1]
      node.previous[2] = node.rest[2]
    }
    writeToGeometry()
  }

  const writeToGeometry = () => {
    if (disposed) return
    const positions = geometry.attributes.position
    for (let i = 0; i < vertexCount; i += 1) {
      const point = nodes[vertexNodeIndices[i]].position
      positions.setXYZ(i, point[0], point[1], point[2])
    }
    positions.needsUpdate = true
  }

  const step = (delta, time, settings = {}) => {
    if (disposed) return
    const frameDelta = clamp(delta || 1 / 60, 1 / 120, 1 / 24)
    const gravity = Number(settings.gravity ?? 1)
    const damping = clamp(Number(settings.damping ?? 0.985), 0.9, 0.9995)
    const wind = clamp(Number(settings.wind ?? 0.15), 0, 1)
    const stretch = clamp(Number(settings.stiffness ?? 0.8), 0.25, 1)
    const substeps = 2
    const dt = frameDelta / substeps
    const gravityStep = -9.81 * gravity * dt * dt
    const iterations = 8

    for (let substep = 0; substep < substeps; substep += 1) {
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i]
        if (node.pinned) {
          node.position[0] = node.rest[0]
          node.position[1] = node.rest[1]
          node.position[2] = node.rest[2]
          node.previous[0] = node.rest[0]
          node.previous[1] = node.rest[1]
          node.previous[2] = node.rest[2]
          continue
        }
        const px = node.position[0]
        const py = node.position[1]
        const pz = node.position[2]
        const vx = (px - node.previous[0]) * damping
        const vy = (py - node.previous[1]) * damping
        const vz = (pz - node.previous[2]) * damping
        const phase = node.uv[0] * 11 + node.uv[1] * 7
        const gust = Math.sin(time * 1.35 + phase) * wind
        node.previous[0] = px
        node.previous[1] = py
        node.previous[2] = pz
        node.position[0] = px + vx + gust * 2.2 * dt * dt
        node.position[1] = py + vy + gravityStep
        node.position[2] = pz + vz + Math.cos(time * 0.9 + phase) * wind * 1.2 * dt * dt
      }

      for (let iteration = 0; iteration < iterations; iteration += 1) {
        for (const constraint of constraints) {
          const a = nodes[constraint.a]
          const b = nodes[constraint.b]
          const dx = b.position[0] - a.position[0]
          const dy = b.position[1] - a.position[1]
          const dz = b.position[2] - a.position[2]
          const length = Math.hypot(dx, dy, dz)
          if (length < 0.000001) continue
          const stiffness = constraint.type === 'bend'
            ? constraint.stiffness * (0.55 + stretch * 0.45)
            : constraint.stiffness * stretch
          const correction = ((length - constraint.restLength) / length) * stiffness
          const cx = dx * correction
          const cy = dy * correction
          const cz = dz * correction
          if (!a.pinned && !b.pinned) {
            const wa = inverseMass[constraint.a]
            const wb = inverseMass[constraint.b]
            const share = wa + wb > 0 ? wa / (wa + wb) : 0.5
            a.position[0] += cx * share
            a.position[1] += cy * share
            a.position[2] += cz * share
            b.position[0] -= cx * (1 - share)
            b.position[1] -= cy * (1 - share)
            b.position[2] -= cz * (1 - share)
          } else if (!a.pinned) {
            a.position[0] += cx
            a.position[1] += cy
            a.position[2] += cz
          } else if (!b.pinned) {
            b.position[0] -= cx
            b.position[1] -= cy
            b.position[2] -= cz
          }
        }
        for (const seam of seams) {
          const self = nodes[seam.index]
          const other = seam.solver?.getNodePosition(seam.otherIndex)
          if (!self || !other) continue
          if (self.pinned && seam.solver.isPinned(seam.otherIndex)) continue
          const dx = other[0] - self.position[0]
          const dy = other[1] - self.position[1]
          const dz = other[2] - self.position[2]
          const distance = Math.hypot(dx, dy, dz)
          if (distance < 0.000001) continue
          const pull = seam.stiffness * 0.5
          const selfMass = inverseMass[seam.index]
          const otherMass = seam.solver.getInverseMass ? seam.solver.getInverseMass(seam.otherIndex) : 1
          const share = selfMass + otherMass > 0 ? selfMass / (selfMass + otherMass) : 0.5
          if (!self.pinned) {
            self.position[0] += dx * pull * 2 * share
            self.position[1] += dy * pull * 2 * share
            self.position[2] += dz * pull * 2 * share
          }
          if (!seam.solver.isPinned(seam.otherIndex)) {
            other[0] -= dx * pull * 2 * (1 - share)
            other[1] -= dy * pull * 2 * (1 - share)
            other[2] -= dz * pull * 2 * (1 - share)
          }
        }
        for (const node of nodes) if (!node.pinned) collideWithBody(node)
      }
    }

    frame += 1
    writeToGeometry()
    if (frame % 3 === 0) geometry.computeVertexNormals()
  }

  return {
    step,
    reset,
    writeToGeometry,
    getNodePosition(index) { return nodes[index]?.position },
    getRestPosition(index) { return nodes[index]?.rest },
    adoptPinTarget(index, target) {
      const node = nodes[index]
      if (!node || !target) return false
      node.rest[0] = target[0]; node.rest[1] = target[1]; node.rest[2] = target[2]
      node.position[0] = target[0]; node.position[1] = target[1]; node.position[2] = target[2]
      node.previous[0] = target[0]; node.previous[1] = target[1]; node.previous[2] = target[2]
      return true
    },
    pinNode(index) {
      const node = nodes[index]
      if (!node) return false
      node.pinned = true
      return true
    },
    getInverseMass(index) { return inverseMass[index] ?? 1 },
    isPinned(index) { return Boolean(nodes[index]?.pinned) },
    getNodeCount() { return nodes.length },
    findBoundaryNodes(edge, tolerance = 0.03) {
      const matches = []
      // Panels cut on the fold span u = -1..1 after mirroring; sleeves and legs
      // span 0..1. Read the range from the nodes so both are addressed correctly.
      let minU = Infinity, maxU = -Infinity
      for (const node of nodes) {
        if (node.uv[0] < minU) minU = node.uv[0]
        if (node.uv[0] > maxU) maxU = node.uv[0]
      }
      for (let index = 0; index < nodes.length; index += 1) {
        const [u, v] = nodes[index].uv
        if (edge === 'left' && u <= minU + tolerance) matches.push({ index, t: v })
        else if (edge === 'right' && u >= maxU - tolerance) matches.push({ index, t: v })
        // A fold-cut piece is mirrored inside its own geometry: its u range runs
        // from -1 to 1 and BOTH ends are the side seam, one per half. Reading
        // only the positive end leaves the other half of the garment unsewn.
        else if (edge === 'sides' && (u >= maxU - tolerance || u <= minU + tolerance)) matches.push({ index, t: v })
        // A drafted edge is rarely straight: a skirt side seam runs from the
        // waist to a wider hem, so only its corner reaches the u extreme and an
        // extreme test sews the corner and leaves the rest of the seam open.
        // 'all' hands every node to the proximity matcher instead.
        else if (edge === 'all') matches.push({ index, t: v })
        else if (edge === 'top' && v <= tolerance) matches.push({ index, t: u })
        else if (edge === 'bottom' && v >= 1 - tolerance) matches.push({ index, t: u })
      }
      return matches.sort((a, b) => a.t - b.t)
    },
    commit() { writeToGeometry() },
    addSeam(index, otherSolver, otherIndex, stiffness = 0.7) {
      if (!otherSolver || index == null || otherIndex == null) return
      if (seams.some(seam => seam.index === index && seam.solver === otherSolver && seam.otherIndex === otherIndex)) return
      seams.push({ index, solver: otherSolver, otherIndex, stiffness })
    },
    clearSeams() { seams.length = 0 },
    get seamCount() { return seams.length },
    hasSeam(index, otherSolver, otherIndex) {
      return seams.some(seam => seam.index === index && seam.solver === otherSolver && seam.otherIndex === otherIndex)
    },
    dispose() { disposed = true },
    get nodeCount() { return nodes.length },
    getNodeUv(index) { return nodes[index] ? nodes[index].uv : null },
    get constraintCount() { return constraints.length }
  }
}
