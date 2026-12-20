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
function pairEdges(aNodes, bNodes, run) {
  if (!aNodes.length || !bNodes.length) return []
  const orderedB = run === 'flip' ? [...bNodes].reverse() : bNodes
  const pairs = []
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
      const matched = row.run === 'ring' ? pairRing(aNodes, bNodes, limit) : pairEdges(aNodes, bNodes, row.run)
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
    // One waist ring, not two. When a seam has a pinned end and a free end, the
    // pinned end takes the free end's rest point as its pin target. Otherwise
    // the two panels hold their own waist landmarks and the gap between them is
    // permanent no matter what the solver does.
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
    } else if (pinnedA && pinnedB) {
      // Two pinned edges that must weld need one landmark, not two. Both ends
      // adopt the midpoint of their rest points, so the ring is shared.
      const restA = typeof solverA.getRestPosition === 'function' ? solverA.getRestPosition(indexA) : null
      const restB = typeof solverB.getRestPosition === 'function' ? solverB.getRestPosition(indexB) : null
      if (restA && restB) {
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
