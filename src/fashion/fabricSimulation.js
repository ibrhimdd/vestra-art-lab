const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export const fabricPresets = Object.freeze([
  {
    id: 'cotton',
    label: 'قطن',
    description: 'نسيج متوازن بملمس مطفي وسقوط متوسط.',
    gravity: 1,
    damping: 0.988,
    stiffness: 0.86,
    roughness: 0.88,
    sheen: 0.02,
    sheenRoughness: 0.82,
    sheenColor: '#ffffff',
    windResponse: 0.9,
    textureRepeat: 3.2,
  },
  {
    id: 'linen',
    label: 'كتان',
    description: 'ملمس أوضح وثنيات أكثر ثباتًا وسقوط أقل انسيابًا.',
    gravity: 1.08,
    damping: 0.994,
    stiffness: 0.94,
    roughness: 0.96,
    sheen: 0,
    sheenRoughness: 1,
    sheenColor: '#ffffff',
    windResponse: 0.68,
    textureRepeat: 2.1,
  },
  {
    id: 'silk',
    label: 'حرير',
    description: 'سطح أنعم ولمعان أعلى وانسياب أسرع.',
    gravity: 0.78,
    damping: 0.979,
    stiffness: 0.62,
    roughness: 0.24,
    sheen: 0.85,
    sheenRoughness: 0.28,
    sheenColor: '#f5e8d5',
    windResponse: 1.25,
    textureRepeat: 4.4,
  },
  {
    id: 'jersey',
    label: 'جيرسيه',
    description: 'نسيج محبوك أكثر مرونة واستجابة للحركة.',
    gravity: 1.12,
    damping: 0.986,
    stiffness: 0.52,
    roughness: 0.72,
    sheen: 0.08,
    sheenRoughness: 0.72,
    sheenColor: '#ffffff',
    windResponse: 0.84,
    textureRepeat: 3.8,
  },
])

export function getFabricPreset(id) {
  return fabricPresets.find(preset => preset.id === id) || fabricPresets[0]
}

/**
 * Creates a small, repeatable grayscale weave tile. It is a visual teaching
 * texture, not a scan or physically measured textile sample.
 */
export function createFabricTextureData(id, size = 64) {
  const safeSize = clamp(Math.floor(Number(size) || 64), 8, 256)
  const data = new Uint8Array(safeSize * safeSize * 4)
  const type = getFabricPreset(id).id

  for (let y = 0; y < safeSize; y += 1) {
    for (let x = 0; x < safeSize; x += 1) {
      const cellX = Math.floor(x / (type === 'linen' ? 5 : 4))
      const cellY = Math.floor(y / (type === 'linen' ? 5 : 4))
      let shade = 238

      if (type === 'cotton') {
        shade += ((x % 4 === 0) !== (y % 4 === 0)) ? 7 : -3
      } else if (type === 'linen') {
        const irregular = ((cellX * 17 + cellY * 29 + cellX * cellY * 3) % 11) - 5
        shade += irregular * 2 + ((x % 5 === 0 || y % 5 === 0) ? -7 : 2)
      } else if (type === 'silk') {
        shade += Math.round(Math.sin((x + y) * 0.42) * 4) + ((x + y) % 9 === 0 ? 3 : 0)
      } else if (type === 'jersey') {
        const loop = Math.sin((x % 8) * Math.PI / 4) * Math.cos((y % 8) * Math.PI / 4)
        shade += Math.round(loop * 9) + ((x + y) % 8 === 0 ? -3 : 0)
      }

      const offset = (y * safeSize + x) * 4
      const value = clamp(shade, 210, 255)
      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }
  return data
}
