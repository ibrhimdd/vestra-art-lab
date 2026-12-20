import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { createClothSolver } from '../src/components/clothPhysicsSolver.js'
import { buildSeamPairs, registerSeams } from '../src/fashion/garmentStitching.js'
import { getGarmentSeams } from '../src/fashion/fashionPatternSchema.js'

// A small flat sheet with pattern UVs, the same shape the studio hands the solver.
function sheet() {
  const geometry = new BufferGeometry()
  const positions = []
  const uvs = []
  const grid = 4
  for (let y = 0; y < grid; y += 1) {
    for (let x = 0; x < grid; x += 1) {
      positions.push(x / (grid - 1) * 0.2, -y / (grid - 1) * 0.3, 0)
      uvs.push(x / (grid - 1), y / (grid - 1))
    }
  }
  const indices = []
  for (let y = 0; y < grid - 1; y += 1) {
    for (let x = 0; x < grid - 1; x += 1) {
      const a = y * grid + x
      indices.push(a, a + 1, a + grid, a + 1, a + grid + 1, a + grid)
    }
  }
  const tri = []
  for (const index of indices) {
    tri.push(positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2])
  }
  const triUv = []
  for (const index of indices) triUv.push(uvs[index * 2], uvs[index * 2 + 1])
  geometry.setAttribute('position', new Float32BufferAttribute(tri, 3))
  geometry.setAttribute('aPatternUv', new Float32BufferAttribute(triUv, 2))
  return geometry
}

const seams = [{ from: { piece: 'front', edge: 'right' }, to: { piece: 'back', edge: 'right' }, run: 'same', label: 'side' }]

test('a seam pair is registered on both solvers and counts once per side', () => {
  const front = createClothSolver(sheet(), 'bodice', { bust: 92, waist: 74, hip: 98 }, 1, 1)
  const back = createClothSolver(sheet(), 'bodice', { bust: 92, waist: 74, hip: 98 }, 1, 1)
  const panels = [
    { pieceId: 'front', side: 1, solver: front },
    { pieceId: 'back', side: 1, solver: back }
  ]
  const pairs = buildSeamPairs(panels, seams)
  assert.ok(pairs.length > 0, 'the side seam produces pairs')
  registerSeams(pairs)
  assert.equal(front.seamCount, pairs.length)
  assert.equal(back.seamCount, pairs.length)
})

test('re-registering after a rebuild leaves the live pair count intact', () => {
  const build = () => {
    const front = createClothSolver(sheet(), 'bodice', { bust: 92, waist: 74, hip: 98 }, 1, 1)
    const back = createClothSolver(sheet(), 'bodice', { bust: 92, waist: 74, hip: 98 }, 1, 1)
    return [
      { pieceId: 'front', side: 1, solver: front },
      { pieceId: 'back', side: 1, solver: back }
    ]
  }
  const first = build()
  const firstPairs = buildSeamPairs(first, seams)
  registerSeams(firstPairs)
  assert.equal(first[0].solver.seamCount, firstPairs.length)

  // A rebuild throws the old solvers away; the fresh ones start empty and must
  // end up with exactly the same number of live pairs.
  const rebuilt = build()
  assert.equal(rebuilt[0].solver.seamCount, 0)
  for (const panel of rebuilt) panel.solver.clearSeams()
  const rebuiltPairs = buildSeamPairs(rebuilt, seams)
  registerSeams(rebuiltPairs)
  assert.equal(rebuiltPairs.length, firstPairs.length)
  assert.equal(rebuilt[0].solver.seamCount, firstPairs.length)
  assert.equal(rebuilt[1].solver.seamCount, firstPairs.length)
})

test('a fold row joins a piece to its own mirrored copy', () => {
  const left = createClothSolver(sheet(), 'bodice', { bust: 92, waist: 74, hip: 98 }, 1, 1)
  const right = createClothSolver(sheet(), 'bodice', { bust: 92, waist: 74, hip: 98 }, 1, -1)
  const panels = [
    { pieceId: 'front', side: 1, solver: left },
    { pieceId: 'front', side: -1, solver: right }
  ]
  const fold = [{ from: { piece: 'front', edge: 'left' }, to: { piece: 'front', edge: 'left' }, run: 'same', label: 'fold' }]
  const pairs = buildSeamPairs(panels, fold)
  assert.ok(pairs.length > 0, 'the fold produces pairs across the mirror')
  assert.ok(pairs.every(pair => pair.a.solver !== pair.b.solver), 'a fold never pairs a solver with itself')
})

test('a sleeve is a closed tube: a self row sews its own two edges', () => {
  const solver = createClothSolver(sheet(), 'sleeve', { bust: 92, waist: 74, hip: 98 }, 1, 1)
  const panels = [{ pieceId: 'sleeve', side: 1, solver }]
  const rows = [{ from: { piece: 'sleeve', edge: 'left' }, to: { piece: 'sleeve', edge: 'right' }, run: 'same', self: true, label: 'خط الكم' }]
  const pairs = buildSeamPairs(panels, rows)
  assert.ok(pairs.length > 0, 'the underarm seam produces pairs')
  assert.ok(pairs.every(pair => pair.a.solver === pair.b.solver), 'a self seam stays inside one panel')
  assert.ok(pairs.every(pair => pair.a.index !== pair.b.index), 'a self seam never welds a node to itself')
})

test('every garment kind with sleeves declares an underarm and an armhole seam', () => {
  for (const kind of ['dress', 'top', 'jacket']) {
    const rows = getGarmentSeams([], kind)
    assert.ok(rows.some(row => row.self === true && row.from.piece === 'sleeve'), kind + ' closes the sleeve tube')
    assert.ok(rows.some(row => row.run === 'ring' && row.from.piece === 'sleeve'), kind + ' joins the sleeve cap to the armhole')
  }
})
