const PIECE_IDS = Object.freeze({
  bodiceFront: 'front',
  bodiceBack: 'back',
  sleeve: 'sleeve',
  skirtFront: 'skirt-front',
  skirtBack: 'skirt-back',
  trouserFront: 'trouser-front',
  trouserBack: 'trouser-back',
})

const byId = pieces => new Map(pieces.map(piece => [String(piece.pieceId || piece.id || ''), piece]))
const has = (map, id) => map.has(id)

/**
 * Groups existing pattern panels into a wearable garment and describes the
 * shared construction edges. It is deliberately metadata-only: it never
 * rewrites a student's SVG paths or saved pattern layers.
 */
export function buildGarmentAssembly(pieces = [], garment = 'top') {
  const validPieces = Array.isArray(pieces) ? pieces.filter(Boolean) : []
  const index = byId(validPieces)
  const groups = []
  const addGroup = (id, label, pieceIds, joins, requiredPairs = []) => {
    const present = pieceIds.filter(pieceId => has(index, pieceId))
    if (!present.length) return
    const missingPairs = requiredPairs.filter(([a, b]) => !(has(index, a) && has(index, b)))
    groups.push({
      id,
      label,
      pieceIds: present,
      joins,
      complete: missingPairs.length === 0,
      missingPairs,
    })
  }

  const hasBodice = has(index, PIECE_IDS.bodiceFront) || has(index, PIECE_IDS.bodiceBack)
  const hasSkirt = has(index, PIECE_IDS.skirtFront) || has(index, PIECE_IDS.skirtBack)
  const hasTrousers = has(index, PIECE_IDS.trouserFront) || has(index, PIECE_IDS.trouserBack)
  const hasSleeve = has(index, PIECE_IDS.sleeve)

  if (garment === 'dress') {
    addGroup('dress', 'تجميع الفستان',
      [PIECE_IDS.bodiceFront, PIECE_IDS.bodiceBack, PIECE_IDS.sleeve, PIECE_IDS.skirtFront, PIECE_IDS.skirtBack],
      [
        ...(has(index, PIECE_IDS.bodiceFront) && has(index, PIECE_IDS.bodiceBack) ? ['bodice-side-seams'] : []),
        ...(hasSleeve && hasBodice ? ['sleeve-armholes'] : []),
        ...(hasBodice && hasSkirt ? ['bodice-skirt-waist'] : []),
        ...(has(index, PIECE_IDS.skirtFront) && has(index, PIECE_IDS.skirtBack) ? ['skirt-side-seams'] : []),
      ],
      [[PIECE_IDS.bodiceFront, PIECE_IDS.bodiceBack], [PIECE_IDS.skirtFront, PIECE_IDS.skirtBack]],
    )
  } else if (garment === 'skirt') {
    addGroup('skirt', 'تجميع التنورة',
      [PIECE_IDS.skirtFront, PIECE_IDS.skirtBack],
      has(index, PIECE_IDS.skirtFront) && has(index, PIECE_IDS.skirtBack) ? ['skirt-side-seams'] : [],
      [[PIECE_IDS.skirtFront, PIECE_IDS.skirtBack]],
    )
  } else if (garment === 'trousers') {
    addGroup('trousers', 'تجميع البنطلون',
      [PIECE_IDS.trouserFront, PIECE_IDS.trouserBack],
      has(index, PIECE_IDS.trouserFront) && has(index, PIECE_IDS.trouserBack) ? ['trouser-side-seams', 'trouser-inseams'] : [],
      [[PIECE_IDS.trouserFront, PIECE_IDS.trouserBack]],
    )
  } else {
    addGroup('upper', 'تجميع الجزء العلوي',
      [PIECE_IDS.bodiceFront, PIECE_IDS.bodiceBack, PIECE_IDS.sleeve],
      [
        ...(has(index, PIECE_IDS.bodiceFront) && has(index, PIECE_IDS.bodiceBack) ? ['bodice-side-seams'] : []),
        ...(hasSleeve && hasBodice ? ['sleeve-armholes'] : []),
      ],
      [[PIECE_IDS.bodiceFront, PIECE_IDS.bodiceBack]],
    )
  }

  const groupedIds = new Set(groups.flatMap(group => group.pieceIds))
  const ungroupedPieceIds = validPieces
    .map(piece => String(piece.pieceId || piece.id || ''))
    .filter(id => id && !groupedIds.has(id))

  return {
    garment,
    groups,
    ungroupedPieceIds,
    panelCount: groups.reduce((total, group) => total + group.pieceIds.length, 0) + ungroupedPieceIds.length,
    joinedEdgeCount: groups.reduce((total, group) => total + group.joins.length, 0),
  }
}

export function getAssemblySummary(assembly) {
  if (!assembly?.groups?.length) return 'لا توجد قطع قابلة للتجميع لهذا النوع.'
  const group = assembly.groups[0]
  const status = group.complete ? 'الأجزاء الأساسية متاحة' : 'توجد أجزاء ناقصة؛ ستظهر القطع المتاحة فقط'
  return `${group.label}: ${group.pieceIds.length} قطع · ${group.joins.length} وصلات · ${status}`
}
