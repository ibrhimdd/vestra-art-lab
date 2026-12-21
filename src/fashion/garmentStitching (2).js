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

export function buildSeamPairs(panels, joins) {
  const entries = Array.isArray(panels) ? panels.filter(panel => panel?.solver) : []
  const activeJoins = Array.isArray(joins) ? joins : []
  const pairs = []

  if (activeJoins.includes('bodice-side-seams')) {
    const front = entriesFor(entries, 'front')
    const back = entriesFor(entries, 'back')
    pairs.push(...pairMatchingInstances(front, back, 'right', 'right', false))
    pairs.push(...pairMatchingInstances(front, back, 'left', 'left', false))
  }

  if (activeJoins.includes('skirt-side-seams')) {
    const front = entriesFor(entries, 'skirt-front')
    const back = entriesFor(entries, 'skirt-back')
    pairs.push(...pairMatchingInstances(front, back, 'right', 'right', false))
    pairs.push(...pairMatchingInstances(front, back, 'left', 'left', false))
  }

  if (activeJoins.includes('bodice-skirt-waist')) {
    for (const [bodiceId, skirtId] of [['front', 'skirt-front'], ['back', 'skirt-back']]) {
      const bodices = entriesFor(entries, bodiceId).filter(panel => panel.kind === 'bodice')
      const skirts = entriesFor(entries, skirtId).filter(panel => panel.kind === 'skirt')
      const count = Math.min(bodices.length, skirts.length)
      for (let i = 0; i < count; i += 1) {
        pairs.push(...pairBoundaries(bodices[i], 'bottom', skirts[i], 'top', false))
      }
    }
  }

  if (activeJoins.includes('sleeve-armholes')) {
    const bodiceEdges = []
    for (const bodice of entries.filter(panel => panel.kind === 'bodice')) {
      bodice.solver.findBoundaryNodes('right').filter(node => node.t < 0.18)
        .forEach(node => bodiceEdges.push({ solver: bodice.solver, index: node.index, t: node.t }))
    }
    for (const sleeve of entries.filter(panel => panel.kind === 'sleeve')) {
      const sleeveTop = sleeve.solver.findBoundaryNodes('top')
      for (const node of sleeveTop) {
        if (!bodiceEdges.length) break
        let nearest = bodiceEdges[0]
        let nearestDistance = Math.abs(nearest.t - node.t)
        for (let i = 1; i < bodiceEdges.length; i += 1) {
          const distance = Math.abs(bodiceEdges[i].t - node.t)
          if (distance < nearestDistance) {
            nearest = bodiceEdges[i]
            nearestDistance = distance
          }
        }
        pairs.push({ a: { solver: sleeve.solver, index: node.index }, b: { solver: nearest.solver, index: nearest.index } })
      }
    }
  }

  if (activeJoins.includes('trouser-inseams')) {
    const front = entriesFor(entries, 'trouser-front')
    const back = entriesFor(entries, 'trouser-back')
    pairs.push(...pairMatchingInstances(front, back, 'right', 'right', false))
    pairs.push(...pairMatchingInstances(front, back, 'left', 'left', false))
  }

  return pairs
}

export function registerSeams(pairs, stiffness = 0.7) {
  for (const pair of pairs || []) {
    const { solver: solverA, index: indexA } = pair.a
    const { solver: solverB, index: indexB } = pair.b
    if (!solverA || !solverB) continue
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
