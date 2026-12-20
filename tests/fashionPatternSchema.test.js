import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createFashionPatternMetadata,
  getFashionPatternPieces,
  normalizeFashionPatternMetadata,
} from '../src/fashion/fashionPatternSchema.js'

const piece = {
  id: 'front-bodice',
  name: 'صدر أمامي',
  kind: 'bodice',
  path: 'M 0 0 L 20 0 L 20 40 Z',
  w: 20,
  h: 40,
  darts: [{ d: 'M 5 40 L 8 20 L 11 40', label: 'بنسة' }],
}

test('creates versioned pattern metadata while retaining 3D legacy keys', () => {
  const metadata = createFashionPatternMetadata(piece, {
    selectedSize: 40,
    measurements: { bust: 92, waist: 74, seam: 1.25 },
    showAllowance: true,
  })

  assert.equal(metadata.schemaVersion, 1)
  assert.equal(metadata.pieceId, 'front-bodice')
  assert.equal(metadata.width, 20)
  assert.equal(metadata.height, 40)
  assert.equal(metadata.cutPath, piece.path)
  assert.equal(metadata.unit, 'cm')
  assert.equal(metadata.seamAllowanceCm, 1.25)
  assert.equal(metadata.measurements.bust, 92)
})

test('keeps an explicit cut outline separate from the sewing outline', () => {
  const cutPath = 'M -1 -1 L 21 -1 L 21 41 L -1 41 Z'
  const metadata = createFashionPatternMetadata(piece, { cutPath, measurements: {} })
  assert.equal(metadata.path, piece.path)
  assert.equal(metadata.cutPath, cutPath)
  const normalized = normalizeFashionPatternMetadata(metadata)
  assert.equal(normalized.cutPath, cutPath)
})

test('normalizes legacy metadata without losing the original piece identity', () => {
  const normalized = normalizeFashionPatternMetadata({
    pieceId: 'legacy-front',
    pieceName: 'Front',
    kind: 'bodice',
    path: 'M 0 0 L 10 0 L 10 20 Z',
    width: 10,
    height: 20,
    measurements: { seam: 1.5 },
  })

  assert.equal(normalized.schemaVersion, 1)
  assert.equal(normalized.source, 'legacy-pattern-metadata')
  assert.equal(normalized.pieceId, 'legacy-front')
  assert.equal(normalized.cutPath, normalized.path)
  assert.equal(normalized.seamAllowanceCm, 1.5)
})

test('ignores hidden, malformed, and unrelated layers', () => {
  const layers = [
    { id: 'valid', category: 'pattern-piece', visible: true, patternMetadata: createFashionPatternMetadata(piece, { selectedSize: 38, measurements: {} }) },
    { id: 'hidden', category: 'pattern-piece', visible: false, patternMetadata: createFashionPatternMetadata(piece, { selectedSize: 38, measurements: {} }) },
    { id: 'bad', category: 'pattern-piece', visible: true, patternMetadata: { path: '', width: 1, height: 1 } },
    { id: 'shape', category: 'shape', visible: true, patternMetadata: createFashionPatternMetadata(piece, { selectedSize: 38, measurements: {} }) },
  ]

  const result = getFashionPatternPieces(layers)
  assert.equal(result.length, 1)
  assert.equal(result[0].pieceId, 'front-bodice')
})

test('rejects pieces without stable ids or valid dimensions', () => {
  assert.throws(() => createFashionPatternMetadata({ ...piece, id: '' }, { measurements: {} }), /stable pattern piece id/)
  assert.throws(() => createFashionPatternMetadata({ ...piece, w: 0 }, { measurements: {} }), /width and height/)
})
