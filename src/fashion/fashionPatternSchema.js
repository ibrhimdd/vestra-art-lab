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
