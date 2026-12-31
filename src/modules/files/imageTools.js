// عمليات الصور في المتصفح: تحميل، قص، تغيير مقاس، ضغط، وتحويل صيغة.
// كل شيء يتم على جهاز الطالب عبر canvas — لا رفع لأي خادم.
import { cropToPixels, MAX_IMAGE_EDGE } from './fileUtils.js'

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('تعذر فتح الصورة. جرّب صيغة أخرى مثل JPG أو PNG.'))
    image.src = url
  })
}

export async function fileToImage(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    return { image, url, width: image.naturalWidth, height: image.naturalHeight }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

export function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('تعذر إنشاء الملف الناتج. قد تكون الصيغة غير مدعومة في هذا المتصفح.'))
    }, mime, quality)
  })
}

// يرسم الصورة الناتجة على canvas ثم يعيد Blob بالصيغة والجودة المطلوبة.
export async function renderImageBlob({ image, crop = null, targetWidth = 0, targetHeight = 0, mime = 'image/jpeg', quality = 0.85 }) {
  const naturalWidth = image.naturalWidth || image.width
  const naturalHeight = image.naturalHeight || image.height
  const source = crop
    ? cropToPixels(crop, naturalWidth, naturalHeight)
    : { x: 0, y: 0, width: naturalWidth, height: naturalHeight }
  const width = Math.min(MAX_IMAGE_EDGE, Math.max(1, Math.round(targetWidth || source.width)))
  const height = Math.min(MAX_IMAGE_EDGE, Math.max(1, Math.round(targetHeight || source.height)))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('تعذر تهيئة مساحة معالجة الصورة في هذا المتصفح.')
  if (mime === 'image/jpeg') {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
  }
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, width, height)
  const blob = await canvasToBlob(canvas, mime, mime === 'image/png' ? undefined : quality)
  return { blob, width, height }
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function downloadBlobs(items, delay = 400) {
  items.forEach((item, index) => {
    window.setTimeout(() => downloadBlob(item.blob, item.name), index * delay)
  })
}
