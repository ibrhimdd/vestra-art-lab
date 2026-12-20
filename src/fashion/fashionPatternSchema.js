const finiteNumber = (value, fallback = 0) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

const normalizeMeasurements = (measurements = {}) => Object.fromEntries(
  Object.entries(measurements || {})
    .filter(([, value]) => Number.isFinite(Number(value)))
    .map(([key, value]) => [key, Number(value)])
)

/**
 * Creates the versioned metadata carried by a pattern-piece layer.
 * Keeps the legacy keys used by existing saved designs and the 3D preview.
 */
export function createFashionPatternMetadata(piece, options = {}) {
  if (!piece || typeof piece.path !== 'string' || !piece.path.trim()) {
    throw new TypeError('A pattern piece with a non-empty SVG path is required.')
  }

  const measurements = normalizeMeasurements(options.measurements)
  const pieceId = String(piece.id || piece.pieceId || '').trim()
  if (!pieceId) throw new TypeError('A stable pattern piece id is required.')

  const width = finiteNumber(piece.w ?? piece.width, 0)
  const height = finiteNumber(piece.h ?? piece.height, 0)
  if (width <= 0 || height <= 0) {
    throw new RangeError('Pattern piece width and height must be greater than zero.')
  }

  const seamAllowanceCm = Math.max(
    0,
    finiteNumber(measurements.seam, 1.5)
  )

  return {
    schemaVersion: 1,
    source: 'vestra-pattern-drafting',
    pieceId,
    pieceName: String(piece.name || pieceId),
    kind: String(piece.kind || 'unknown'),
    path: piece.path,
    cutPath: typeof (options.cutPath || piece.cutPath) === 'string' && (options.cutPath || piece.cutPath).trim()
      ? (options.cutPath || piece.cutPath).trim()
      : piece.path,
    darts: Array.isArray(piece.darts) ? piece.darts : [],
    width,
    height,
    size: options.selectedSize == null ? '' : String(options.selectedSize),
    unit: 'cm',
    measurements,
    seamAllowanceCm,
    showAllowance: options.showAllowance !== false,
  }
}

/**
 * Reads both the current versioned shape and older patternMetadata objects.
 * This adapter is intentionally tolerant so saved student projects continue
 * to open after the shared contract is introduced.
 */
export function normalizeFashionPatternMetadata(metadata, fallback = {}) {
  if (!metadata || typeof metadata.path !== 'string' || !metadata.path.trim()) return null

  const pieceId = String(metadata.pieceId || metadata.id || fallback.id || '').trim()
  if (!pieceId) return null

  const width = finiteNumber(metadata.width ?? metadata.w, 0)
  const height = finiteNumber(metadata.height ?? metadata.h, 0)
  if (width <= 0 || height <= 0) return null

  const measurements = normalizeMeasurements(metadata.measurements)
  const seamAllowanceCm = Math.max(
    0,
    finiteNumber(metadata.seamAllowanceCm ?? measurements.seam, 1.5)
  )

  return {
    ...metadata,
    schemaVersion: Number(metadata.schemaVersion) || 1,
    source: metadata.source || 'legacy-pattern-metadata',
    pieceId,
    pieceName: String(metadata.pieceName || metadata.name || fallback.name || pieceId),
    kind: String(metadata.kind || 'unknown'),
    path: metadata.path,
    cutPath: typeof metadata.cutPath === 'string' && metadata.cutPath.trim() ? metadata.cutPath : metadata.path,
    darts: Array.isArray(metadata.darts) ? metadata.darts : [],
    width,
    height,
    size: metadata.size == null ? '' : String(metadata.size),
    unit: metadata.unit || 'cm',
    measurements,
    seamAllowanceCm,
  }
}

export function getFashionPatternPieces(layers = []) {
  return (Array.isArray(layers) ? layers : [])
    .filter(layer => layer?.category === 'pattern-piece' && layer.visible !== false)
    .map(layer => normalizeFashionPatternMetadata(layer.patternMetadata, layer))
    .filter(Boolean)
}

/**
 * How a garment goes together, written the way a tailor reads a construction
 * sheet: each row says "this edge of this piece is sewn to that edge of that
 * piece", and `run` says whether the two edges travel the same way or opposite
 * ways when they are joined.
 *
 * Edge names are the piece's own sides in the flat pattern: `left` and `right`
 * are the two vertical edges as drawn, `top` the neckline/shoulder edge and
 * `bottom` the waist or hem edge.
 *
 * The 3D fitting room, the sewing sheet and the industrial export all read this
 * table, so the flat pattern and the mannequin cannot disagree about the
 * construction.
 */
export const DEFAULT_GARMENT_SEAMS = Object.freeze({
  dress: Object.freeze([
    { from: { piece: 'front', edge: 'right' }, to: { piece: 'back', edge: 'right' }, run: 'same', label: 'الخط الجانبي' },
    { from: { piece: 'front', edge: 'left' }, to: { piece: 'front', edge: 'left' }, run: 'same', label: 'طية منتصف الأمام' },
    { from: { piece: 'back', edge: 'left' }, to: { piece: 'back', edge: 'left' }, run: 'same', label: 'طية منتصف الخلف' },
    { from: { piece: 'front', edge: 'top' }, to: { piece: 'back', edge: 'top' }, run: 'same', label: 'خط الكتف' },
    { from: { piece: 'front', edge: 'bottom' }, to: { piece: 'skirt-front', edge: 'top' }, run: 'same', label: 'خط الوسط الأمامي' },
    { from: { piece: 'back', edge: 'bottom' }, to: { piece: 'skirt-back', edge: 'top' }, run: 'same', label: 'خط الوسط الخلفي' },
    { from: { piece: 'skirt-front', edge: 'right' }, to: { piece: 'skirt-back', edge: 'right' }, run: 'same', label: 'جانب التنورة' },
    { from: { piece: 'skirt-front', edge: 'left' }, to: { piece: 'skirt-front', edge: 'left' }, run: 'same', label: 'طية منتصف التنورة الأمامية' },
    { from: { piece: 'skirt-back', edge: 'left' }, to: { piece: 'skirt-back', edge: 'left' }, run: 'same', label: 'طية منتصف التنورة الخلفية' },
  ]),
  top: Object.freeze([
    { from: { piece: 'front', edge: 'right' }, to: { piece: 'back', edge: 'right' }, run: 'same', label: 'الخط الجانبي' },
    { from: { piece: 'front', edge: 'left' }, to: { piece: 'front', edge: 'left' }, run: 'same', label: 'طية منتصف الأمام' },
    { from: { piece: 'back', edge: 'left' }, to: { piece: 'back', edge: 'left' }, run: 'same', label: 'طية منتصف الخلف' },
    { from: { piece: 'front', edge: 'top' }, to: { piece: 'back', edge: 'top' }, run: 'same', label: 'خط الكتف' },
  ]),
  jacket: Object.freeze([
    { from: { piece: 'front', edge: 'right' }, to: { piece: 'back', edge: 'right' }, run: 'same', label: 'الخط الجانبي' },
    { from: { piece: 'front', edge: 'left' }, to: { piece: 'front', edge: 'left' }, run: 'same', label: 'طية منتصف الأمام' },
    { from: { piece: 'back', edge: 'left' }, to: { piece: 'back', edge: 'left' }, run: 'same', label: 'طية منتصف الخلف' },
    { from: { piece: 'front', edge: 'top' }, to: { piece: 'back', edge: 'top' }, run: 'same', label: 'خط الكتف' },
  ]),
  skirt: Object.freeze([
    { from: { piece: 'skirt-front', edge: 'right' }, to: { piece: 'skirt-back', edge: 'right' }, run: 'same', label: 'جانب التنورة' },
    { from: { piece: 'skirt-front', edge: 'left' }, to: { piece: 'skirt-front', edge: 'left' }, run: 'same', label: 'طية منتصف التنورة الأمامية' },
    { from: { piece: 'skirt-back', edge: 'left' }, to: { piece: 'skirt-back', edge: 'left' }, run: 'same', label: 'طية منتصف التنورة الخلفية' }
  ]),
  trousers: Object.freeze([
    { from: { piece: 'trouser-front', edge: 'right' }, to: { piece: 'trouser-back', edge: 'right' }, run: 'same', label: 'حبة البنطلون' },
    { from: { piece: 'trouser-front', edge: 'left' }, to: { piece: 'trouser-back', edge: 'left' }, run: 'same', label: 'الخط الجانبي' }
  ])
})

/**
 * Seam rows for a garment. Saved designs may carry their own `seams` list in
 * the piece metadata; anything older falls back to the per-kind default table,
 * so no migration is needed.
 */
export function getGarmentSeams(pieces = [], garment = 'dress') {
  const declared = (Array.isArray(pieces) ? pieces : [])
    .map(piece => (Array.isArray(piece?.seams) ? piece.seams : []))
    .flat()
  if (declared.length) return declared
  return DEFAULT_GARMENT_SEAMS[garment] || DEFAULT_GARMENT_SEAMS.dress
}
