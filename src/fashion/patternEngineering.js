const finite = value => Number.isFinite(Number(value)) && Number(value) >= 0
const positive = value => finite(value) && Number(value) > 0

/** Returns required body measurements that are missing, non-numeric, or not positive. */
export function findInvalidRequiredMeasurements(measurements = {}, requiredFields = []) {
  return requiredFields.filter(field => {
    const value = measurements[field]
    return value === '' || value == null || !Number.isFinite(Number(value)) || Number(value) <= 0
  })
}

/**
 * Validates the engineering fields currently supported by the VESTRA pattern
 * metadata adapter. Geometry remains SVG-based; this does not certify a pattern
 * for production.
 */
/** Build field-specific Arabic errors for required body measurements. */
export function buildRequiredMeasurementErrors(measurements = {}, requiredFields = [], fieldLabels = {}) {
  return Object.fromEntries(findInvalidRequiredMeasurements(measurements, requiredFields).map(field => [
    field,
    `${fieldLabels[field] || field}: لازم يكون أكبر من صفر`,
  ]))
}

/** Avoid presenting generated piece geometry as validated while required body measurements are invalid. */
export function getPatternPieceStatusLabel({ totalPieces = 0, invalidPieceCount = 0, hasInvalidMeasurements = false } = {}) {
  if (hasInvalidMeasurements) return 'مش بنحسب صلاحية القطع قبل تصحيح المقاسات'
  return `${Math.max(0, totalPieces - invalidPieceCount)} / ${totalPieces} قطع صالحة مبدئياً`
}

export function validatePatternPiece(piece = {}) {
  const errors = []
  if (!piece.pieceId && !piece.id) errors.push('missing-piece-id')
  if (typeof piece.path !== 'string' || !piece.path.trim()) errors.push('missing-svg-path')
  if (!positive(piece.width ?? piece.w)) errors.push('invalid-width')
  if (!positive(piece.height ?? piece.h)) errors.push('invalid-height')
  if (piece.seamAllowanceCm != null && !finite(piece.seamAllowanceCm)) errors.push('invalid-seam-allowance')
  if (piece.cutQuantity != null && (!Number.isInteger(Number(piece.cutQuantity)) || Number(piece.cutQuantity) < 1)) errors.push('invalid-cut-quantity')
  if (piece.unit && !['mm', 'cm', 'in'].includes(piece.unit)) errors.push('unsupported-unit')
  const grainline = piece.grainline
  if (grainline && ![grainline.x1, grainline.y1, grainline.x2, grainline.y2].every(Number.isFinite)) {
    errors.push('invalid-grainline')
  }
  return { valid: errors.length === 0, errors }
}

/** Compare two already-measured sewing edges in the same unit. */
export function compareSeamLengths(edgeA, edgeB, tolerance = 0.5) {
  if (!positive(edgeA) || !positive(edgeB) || !finite(tolerance)) {
    return { status: 'invalid', difference: null, tolerance: Number(tolerance) }
  }
  const difference = Math.abs(Number(edgeA) - Number(edgeB))
  return {
    status: difference <= Number(tolerance) ? 'match' : 'mismatch',
    difference: Number(difference.toFixed(4)),
    tolerance: Number(tolerance),
  }
}

/**
 * Fast rectangular shelf estimate for teaching material planning.
 * It uses piece bounding boxes, not polygon nesting, fabric stretch, nap,
 * print direction, or production-grade cutting constraints.
 */
export function estimateMarkerLayout(pieces = [], options = {}) {
  const fabricWidth = Number(options.fabricWidth)
  const margin = Number(options.margin ?? 0)
  const gap = Number(options.gap ?? 0)
  const allowRotation = options.allowRotation === true
  if (!positive(fabricWidth) || !finite(margin) || !finite(gap)) {
    throw new RangeError('Fabric width must be positive; margin and gap must be non-negative.')
  }

  const expanded = []
  for (const piece of pieces) {
    const width = Number(piece.width ?? piece.w)
    const height = Number(piece.height ?? piece.h)
    const quantity = Number(piece.cutQuantity ?? 1)
    if (!positive(width) || !positive(height) || !Number.isInteger(quantity) || quantity < 1) {
      throw new TypeError('Each piece needs positive dimensions and a positive integer cutQuantity.')
    }
    for (let index = 0; index < quantity; index += 1) {
      expanded.push({
        id: String(piece.pieceId || piece.id || 'piece'),
        copy: index + 1,
        width,
        height,
      })
    }
  }

  expanded.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height))
  const usableWidth = fabricWidth - margin * 2
  if (usableWidth <= 0) throw new RangeError('Margins leave no usable fabric width.')

  let x = margin
  let y = margin
  let shelfHeight = 0
  const placements = []
  for (const piece of expanded) {
    const normalFits = piece.width <= usableWidth
    const rotatedFits = allowRotation && piece.height <= usableWidth
    if (!normalFits && !rotatedFits) {
      throw new RangeError(`Piece ${piece.id} is wider than the usable fabric width.`)
    }
    const rotate = !normalFits && rotatedFits
    const width = rotate ? piece.height : piece.width
    const height = rotate ? piece.width : piece.height

    if (x > margin && x + width > fabricWidth - margin) {
      x = margin
      y += shelfHeight + gap
      shelfHeight = 0
    }
    if (x + width > fabricWidth - margin) {
      throw new RangeError(`Piece ${piece.id} cannot fit on the marker.`)
    }
    placements.push({ id: piece.id, copy: piece.copy, x, y, width, height, rotated: rotate })
    x += width + gap
    shelfHeight = Math.max(shelfHeight, height)
  }

  const usedLength = expanded.length ? y + shelfHeight + margin : margin * 2
  const fabricArea = fabricWidth * usedLength
  const pieceArea = expanded.reduce((sum, piece) => sum + piece.width * piece.height, 0)
  return {
    method: 'rectangular-shelf-estimate',
    placements,
    fabricWidth,
    usedLength,
    pieceArea: Number(pieceArea.toFixed(4)),
    fabricArea: Number(fabricArea.toFixed(4)),
    utilization: fabricArea > 0 ? Number((pieceArea / fabricArea).toFixed(4)) : 0,
    isProductionMarker: false,
  }
}
