import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clampCrop, cropToPixels, extensionForMime, fitImageOnPage, fitInside, formatBytes,
  formatPageList, outputFileName, parsePageRanges, ratioValue, sanitizeBaseName, sizePercentLabel,
} from '../src/modules/files/fileUtils.js'

test('formats byte sizes for Arabic output', () => {
  assert.equal(formatBytes(0), '0 كيلوبايت')
  assert.equal(formatBytes(900), '900 بايت')
  assert.equal(formatBytes(2048), '2.0 كيلوبايت')
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 ميجابايت')
})

test('sanitizes file names without destroying Arabic letters', () => {
  assert.equal(sanitizeBaseName('تقرير المشروع.pdf'), 'تقرير-المشروع')
  assert.equal(sanitizeBaseName('  a/b:c*.png '), 'b-c')
  assert.equal(sanitizeBaseName(''), 'vestra-file')
})

test('builds output file names from mime types', () => {
  assert.equal(extensionForMime('image/webp'), 'webp')
  assert.equal(extensionForMime('image/unknown'), 'jpg')
  assert.equal(outputFileName('صورة القماش.jpg', 'image/png', 'قص'), 'صورة-القماش-قص.png')
})

test('parses page ranges with Arabic and Latin separators', () => {
  assert.deepEqual(parsePageRanges('1-3, 5', 10).pages, [1, 2, 3, 5])
  assert.deepEqual(parsePageRanges('5،2', 10).pages, [5, 2])
  assert.deepEqual(parsePageRanges('3-1', 10).pages, [1, 2, 3])
  assert.deepEqual(parsePageRanges('1-3 3', 10).pages, [1, 2, 3])
})

test('reports invalid and out-of-range page tokens instead of silently clamping', () => {
  const result = parsePageRanges('1-99, x, 4', 10)
  assert.deepEqual(result.pages, [4])
  assert.deepEqual(result.invalid, ['1-99', 'x'])
  assert.equal(parsePageRanges('', 10).empty, true)
})

test('formats a page list back into readable ranges', () => {
  assert.equal(formatPageList([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10')
})

test('shrinks dimensions to fit a box without ever enlarging', () => {
  assert.deepEqual(fitInside({ width: 4000, height: 2000, maxWidth: 2000, maxHeight: 2000 }), { width: 2000, height: 1000, scale: 0.5 })
  const same = fitInside({ width: 800, height: 600, maxWidth: 2000, maxHeight: 2000 })
  assert.deepEqual({ width: same.width, height: same.height }, { width: 800, height: 600 })
})

test('centers an image on a PDF page with a margin', () => {
  const box = fitImageOnPage({ imageWidth: 1000, imageHeight: 500, pageWidth: 600, pageHeight: 800, margin: 20 })
  assert.ok(box.width <= 560)
  assert.equal(box.x, (600 - box.width) / 2)
  assert.equal(box.y, (800 - box.height) / 2)
})

test('keeps crop rectangles inside the image and honours aspect ratios', () => {
  const clamped = clampCrop({ x: -0.5, y: 0.9, width: 2, height: 0.2 })
  assert.equal(clamped.x, 0)
  assert.equal(clamped.width, 1)
  assert.ok(clamped.y + clamped.height <= 1)
  const square = clampCrop({ x: 0.1, y: 0.1, width: 0.5, height: 0.2 }, ratioValue('1:1'))
  assert.ok(Math.abs(square.width - square.height) < 1e-9)
})

test('converts normalized crop to pixel rectangles', () => {
  const pixels = cropToPixels({ x: 0.25, y: 0.5, width: 0.5, height: 0.25 }, 1600, 800)
  assert.deepEqual(pixels, { x: 400, y: 400, width: 800, height: 200 })
})

test('describes size change for the user', () => {
  assert.equal(sizePercentLabel(1000, 400), 'أصغر بنسبة 60%')
  assert.equal(sizePercentLabel(1000, 1500), 'أكبر بنسبة 50%')
  assert.equal(sizePercentLabel(1000, 1000), 'بنفس الحجم')
})
