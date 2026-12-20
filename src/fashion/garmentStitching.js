// Seam pairing follows the pattern's own boundary parameter, so a rebuilt panel
// is re-stitched from the seam table rather than from inferred geometry.
const reverseNodes = nodes => [...nodes].reverse()

function pairBoundaries(a, edgeA, b, edgeB, reverseB = true) {
  if (!a?.solver || !b?.solver) return []
  const aNodes = a.solver.findBoundaryNodes(edgeA)
  const bNodes = reverseB ? reverseNodes(b.solver.findBoundaryNodes(edgeB)) : b.solver.findBoundaryNodes(edgeB)
  if (!aNodes.length || !bNodes.length) return []
  const pairs = []
  if (aNodes.length >= bNodes.length) {
    for (let i = 0; i < aNodes.length; i += 1) {
      const j = aNodes.length === 1 ? 0 : Math.round(i * (bNodes.length - 1) / (aNodes.length - 1))
      pairs.push({ a: { solver: a.solver, index: aNodes[i].index }, b: { solver: b.solver, index: bNodes[j].index } })
    }
  } else {
    for (let i = 0; i < bNodes.length; i += 1) {
      const j = bNodes.length === 1 ? 0 : Math.round(i * (aNodes.length - 1) / (bNodes.length - 1))
      pairs.push({ a: { solver: a.solver, index: aNodes[j].index }, b: { solver: b.solver, index: bNodes[i].index } })
    }
  }
  return pairs
}

const entriesFor = (panels, pieceId) => panels.filter(panel => panel.pieceId === pieceId)
const pairMatchingInstances = (front, back, edgeFront, edgeBack, reverseB = false) => {
  const pairs = []
  const count = Math.min(front.length, back.length)
  for (let i = 0; i < count; i += 1) pairs.push(...pairBoundaries(front[i], edgeFront, back[i], edgeBack, reverseB))
  return pairs
}

const sideOf = panel => (panel.side === -1 ? -1 : 1)

// Pair two boundary node lists along the seam direction the row declares:
// 'same' walks both edges in their own order, 'flip' reverses one side.
// Nodes are matched by where they actually sit, not by their position in the
// list. A drafted edge can cover a different length of the body than the edge it
// joins (a bodice hem narrower than the skirt it meets), and index-ratio
// matching then pairs nodes from opposite ends of the seam: that was the 3.9 cm
// waist gap, a distance between two mismatched points rather than cloth that
// would not close.
function pairEdges(aNodes, bNodes, run, aSolver, bSolver, limit = 0.025) {
  if (!aNodes.length || !bNodes.length) return []
  const orderedB = run === 'flip' ? [...bNodes].reverse() : bNodes
  const posA = index => (aSolver?.getRestPosition ? aSolver.getRestPosition(index) : null)
  const posB = index => (bSolver?.getRestPosition ? bSolver.getRestPosition(index) : null)
  const usable = aNodes.every(node => posA(node.index)) && orderedB.every(node => posB(node.index))
  const pairs = []
  if (!usable) {
    if (aNodes.length >= orderedB.length) {
      for (let i = 0; i < aNodes.length; i += 1) {
        const j = aNodes.length === 1 ? 0 : Math.round(i * (orderedB.length - 1) / (aNodes.length - 1))
        pairs.push([aNodes[i], orderedB[j]])
      }
    } else {
      for (let i = 0; i < orderedB.length; i += 1) {
        const j = orderedB.length === 1 ? 0 : Math.round(i * (aNodes.length - 1) / (orderedB.length - 1))
        pairs.push([aNodes[j], orderedB[i]])
      }
    }
    return pairs
  }
  const distance = (pa, pb) => Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2])
  // A piece cut on the fold is mirrored inside its own geometry, so its "right"
  // edge is really two edges in space: the side seam of each half. Walking them
  // in list order mixes the halves and only a handful of nodes meet. Match each
  // node to the nearest partner instead, which pairs both side seams at once.
  // Proximity stitch: every node of the two panels that sit within `limit` of
  // each other are sewn, closest first and one to one, so the pair never
  // doubles up on a node. This is what closes a seam whose drafted edge is a
  // diagonal line instead of a straight pattern edge.
  if (run === 'stitch') {
    const candidates = []
    for (const node of aNodes) {
      const here = posA(node.index)
      if (!here) continue
      for (const candidate of orderedB) {
        const there = posB(candidate.index)
        if (!there) continue
        const d = distance(here, there)
        if (d <= limit) candidates.push([d, node, candidate])
      }
    }
    candidates.sort((left, right) => left[0] - right[0])
    const usedA = new Set(), usedB = new Set(), out = []
    for (const [, node, candidate] of candidates) {
      if (usedA.has(node.index) || usedB.has(candidate.index)) continue
      usedA.add(node.index); usedB.add(candidate.index)
      out.push([node, candidate])
    }
    return out
  }
  if (run === 'nearest') {
    const out = []
    for (const node of aNodes) {
      const here = posA(node.index)
      if (!here) continue
      let best = null
      let bestDistance = Infinity
      for (const candidate of orderedB) {
        // A fold row sews a panel to itself, so a node is never its own partner;
        // on a welded fold there is no other node within reach and nothing is
        // sewn, which is correct because the two halves already share vertices.
        if (aSolver === bSolver && candidate.index === node.index) continue
        const there = posB(candidate.index)
        if (!there) continue
        const d = distance(here, there)
        if (d < bestDistance) { bestDistance = d; best = candidate }
      }
      if (best && bestDistance <= limit) out.push([node, best])
    }
    return out
  }
  const walk = (long, short, posLong, posShort) => {
    const out = []
    let cursor = 0
    for (const node of long) {
      const here = posLong(node.index)
      let best = cursor
      let bestDistance = Infinity
      for (let k = cursor; k < short.length; k += 1) {
        const d = distance(here, posShort(short[k].index))
        if (d < bestDistance) { bestDistance = d; best = k }
      }
      out.push([node, short[best]])
      cursor = best
    }
    return out
  }
  if (aNodes.length >= orderedB.length) return walk(aNodes, orderedB, posA, posB)
  return walk(orderedB, aNodes, posB, posA).map(([b, a]) => [a, b])
}

// Nearest-t ring stitch: every node of the cap edge grabs the closest node of
// the armhole stretch, so the cap closes onto the bodice instead of collapsing
// onto a single point.
function pairRing(aNodes, bNodes, limit) {
  const window = bNodes.filter(node => node.t < limit)
  if (!window.length) return []
  return aNodes.map(node => {
    let best = window[0]
    for (const candidate of window) {
      if (Math.abs(candidate.t - node.t) < Math.abs(best.t - node.t)) best = candidate
    }
    return [node, best]
  })
}

export function buildSeamPairs(panels, seams, stats) {
  const entries = (Array.isArray(panels) ? panels : []).filter(panel => panel?.solver)
  const rows = Array.isArray(seams) ? seams : []
  const pairs = []
  const panelsOf = pieceId => entries.filter(panel => panel.pieceId === pieceId)

  for (const row of rows) {
    if (!row?.from || !row?.to) continue
    const fromPanels = panelsOf(row.from.piece)
    const toPanels = panelsOf(row.to.piece)
    if (!fromPanels.length || !toPanels.length) continue
    // A mirrored piece is drawn twice, once per side. Each instance only ever
    // joins the instance on its own side, so the left sleeve never grabs the
    // right armhole.
    // A self seam closes one panel onto itself: a sleeve is a tube, so its two
    // vertical edges are sewn together at the underarm. Without it the panel
    // stays an open sheet and reads as a flat strip beside the arm.
    if (row.self === true) {
      for (const a of fromPanels) {
        const aNodes = a.solver.findBoundaryNodes(row.from.edge)
        const bNodes = a.solver.findBoundaryNodes(row.to.edge)
        if (!aNodes.length || !bNodes.length) continue
        const matched = pairEdges(aNodes, bNodes, row.run, a.solver, a.solver)
        if (stats) stats.push({ label: row.label, from: row.from.piece, to: row.to.piece, edge: row.from.edge, count: matched.length })
        for (const [nodeA, nodeB] of matched) {
          if (nodeA.index === nodeB.index) continue
          pairs.push({ label: row.label, spec: `${row.from.piece}.${row.from.edge}->${row.to.piece}.${row.to.edge}`, tA: nodeA.t, tB: nodeB.t, a: { solver: a.solver, index: nodeA.index }, b: { solver: a.solver, index: nodeB.index } })
        }
      }
      continue
    }
    for (const a of fromPanels) {
      // A fold joins a piece to its own mirror copy across the centre line, so
      // it looks for the other side; every other seam looks for its own side.
      const isFold = row.from.piece === row.to.piece
      const partners = toPanels.filter(panel => isFold
        ? sideOf(panel) !== sideOf(a)
        : sideOf(panel) === sideOf(a))
      if (!partners.length) continue
      const b = partners[0]
      const aNodes = a.solver.findBoundaryNodes(row.from.edge)
      const bNodes = b.solver.findBoundaryNodes(row.to.edge)
      if (!aNodes.length || !bNodes.length) continue
      const limit = Number(row.to.limit ?? row.from.limit) || 0.18
      const matched = row.run === 'ring' ? pairRing(aNodes, bNodes, limit) : pairEdges(aNodes, bNodes, row.run, a.solver, b.solver, limit)
      if (stats) stats.push({ label: row.label, from: row.from.piece, to: row.to.piece, edge: row.from.edge, count: matched.length })
      for (const [nodeA, nodeB] of matched) {
        pairs.push({ label: row.label, spec: `${row.from.piece}.${row.from.edge}->${row.to.piece}.${row.to.edge}`, tA: nodeA.t, tB: nodeB.t, a: { solver: a.solver, index: nodeA.index }, b: { solver: b.solver, index: nodeB.index } })
      }
    }
  }
  return pairs
}

export function registerSeams(pairs, stiffness = 0.95) {
  for (const pair of pairs || []) {
    const { solver: solverA, index: indexA } = pair.a
    const { solver: solverB, index: indexB } = pair.b
    if (!solverA || !solverB) continue
    // One waist ring, not two. A waist seam is a band fixed to one landmark:
    // both panels' waist rows take the same point (the midpoint of the two rest
    // points) and both are pinned there. Leaving each panel to pin its own edge
    // makes the distance between the two landmarks permanent, which is exactly
    // what the 3.9 cm waist gap was.
    const specParts = String(pair.spec || '').split('->')
    const edgeA = specParts[0] ? specParts[0].split('.').pop() : ''
    const edgeB = specParts[1] ? specParts[1].split('.').pop() : ''
    const isWaist = /waist|وسط/i.test(pair.label || '') || (edgeA === 'bottom' && edgeB === 'top')
    const restA = typeof solverA.getRestPosition === 'function' ? solverA.getRestPosition(indexA) : null
    const restB = typeof solverB.getRestPosition === 'function' ? solverB.getRestPosition(indexB) : null
    if (isWaist && restA && restB) {
      const mid = [(restA[0] + restB[0]) / 2, (restA[1] + restB[1]) / 2, (restA[2] + restB[2]) / 2]
      if (typeof solverA.adoptPinTarget === 'function') solverA.adoptPinTarget(indexA, mid)
      if (typeof solverB.adoptPinTarget === 'function') solverB.adoptPinTarget(indexB, mid)
      if (typeof solverA.pinNode === 'function') solverA.pinNode(indexA)
      if (typeof solverB.pinNode === 'function') solverB.pinNode(indexB)
    } else {
      const pinnedA = typeof solverA.isPinned === 'function' && solverA.isPinned(indexA)
      const pinnedB = typeof solverB.isPinned === 'function' && solverB.isPinned(indexB)
      if (pinnedA !== pinnedB) {
        const pinnedSolver = pinnedA ? solverA : solverB
        const pinnedIndex = pinnedA ? indexA : indexB
        const freeSolver = pinnedA ? solverB : solverA
        const freeIndex = pinnedA ? indexB : indexA
        const freeRest = typeof freeSolver.getRestPosition === 'function' ? freeSolver.getRestPosition(freeIndex) : null
        if (freeRest && typeof pinnedSolver.adoptPinTarget === 'function') {
          pinnedSolver.adoptPinTarget(pinnedIndex, freeRest)
        }
      } else if (pinnedA && pinnedB && restA && restB) {
        const gap = Math.hypot(restA[0] - restB[0], restA[1] - restB[1], restA[2] - restB[2])
        if (gap > 0.002) {
          const mid = [(restA[0] + restB[0]) / 2, (restA[1] + restB[1]) / 2, (restA[2] + restB[2]) / 2]
          if (typeof solverA.adoptPinTarget === 'function') solverA.adoptPinTarget(indexA, mid)
          if (typeof solverB.adoptPinTarget === 'function') solverB.adoptPinTarget(indexB, mid)
        }
      }
    }
    if (typeof solverA.addSeam === 'function') solverA.addSeam(indexA, solverB, indexB, stiffness)
    if (typeof solverB.addSeam === 'function') solverB.addSeam(indexB, solverA, indexA, stiffness)
  }
}

export function applyStitching(pairs, stiffness = 0.35) {
  const touched = new Set()
  for (const pair of pairs || []) {
    const { solver: solverA, index: indexA } = pair.a
    const { solver: solverB, index: indexB } = pair.b
    if (!solverA || !solverB) continue
    const positionA = solverA.getNodePosition(indexA)
    const positionB = solverB.getNodePosition(indexB)
    if (!positionA || !positionB) continue
    const pinnedA = solverA.isPinned(indexA)
    const pinnedB = solverB.isPinned(indexB)
    if (pinnedA && pinnedB) continue
    const midpoint = [
      (positionA[0] + positionB[0]) / 2,
      (positionA[1] + positionB[1]) / 2,
      (positionA[2] + positionB[2]) / 2
    ]
    if (!pinnedA) {
      positionA[0] += (midpoint[0] - positionA[0]) * stiffness
      positionA[1] += (midpoint[1] - positionA[1]) * stiffness
      positionA[2] += (midpoint[2] - positionA[2]) * stiffness
      touched.add(solverA)
    }
    if (!pinnedB) {
      positionB[0] += (midpoint[0] - positionB[0]) * stiffness
      positionB[1] += (midpoint[1] - positionB[1]) * stiffness
      positionB[2] += (midpoint[2] - positionB[2]) * stiffness
      touched.add(solverB)
    }
  }
  for (const solver of touched) solver.commit()
}
