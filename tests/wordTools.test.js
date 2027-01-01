import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assembleLineText, buildDocxBlob, buildPrintableHtml, cleanExtractedLine, countWords,
  groupItemsIntoLines, joinPdfPages, linesToText, parseTextBlocks, sanitizeHtml, textStats,
} from '../src/modules/files/wordTools.js'

const item = (str, x, y, extra = {}) => ({ str, transform: [1, 0, 0, 12, x, y], width: str.length * 6, height: 12, dir: 'rtl', ...extra })

test('parseTextBlocks يميز العناوين والقوائم والاقتباسات والفقرات', () => {
  const blocks = parseTextBlocks('# عنوان\n\nفقرة أولى\n- عنصر\n* عنصر آخر\n> اقتباس\n## عنوان فرعي')
  assert.deepEqual(blocks.map(block => block.type), ['heading', 'paragraph', 'bullet', 'bullet', 'quote', 'heading'])
  assert.equal(blocks[0].level, 1)
  assert.equal(blocks[5].level, 2)
  assert.equal(blocks[1].text, 'فقرة أولى')
})

test('parseTextBlocks يتجاهل الأسطر الفارغة ويتعامل مع CRLF', () => {
  const blocks = parseTextBlocks('سطر\r\n\r\n   \r\nسطر ثانٍ\r\n')
  assert.equal(blocks.length, 2)
  assert.equal(blocks[1].text, 'سطر ثانٍ')
})

test('parseTextBlocks يعيد مصفوفة فارغة لنص فارغ', () => {
  assert.deepEqual(parseTextBlocks('   \n\n '), [])
})

test('countWords يعد الكلمات العربية والإنجليزية', () => {
  assert.equal(countWords('هذا نص تجريبي'), 3)
  assert.equal(countWords('  '), 0)
})

test('groupItemsIntoLines يجمع العناصر على نفس السطر ويرتب العربية من اليمين', () => {
  const lines = groupItemsIntoLines([
    item('الثانية', 300, 700),
    item('الأولى', 400, 700),
    item('سطر تالٍ', 400, 660),
  ])
  assert.equal(lines.length, 2)
  assert.deepEqual(lines[0].items.map(entry => entry.str), ['الأولى', 'الثانية'])
  assert.equal(lines[0].rtl, true)
  assert.equal(lines[1].items[0].str, 'سطر تالٍ')
})

test('groupItemsIntoLines يرتب اللاتينية من اليسار ويعيد الترقيم لنهاية السطر', () => {
  const lines = groupItemsIntoLines([
    item('PDF 1.7', 488, 727, { dir: 'ltr' }),
    item('.', 485, 727, { dir: 'ltr' }),
  ])
  assert.deepEqual(lines[0].items.map(entry => entry.str), ['PDF 1.7', '.'])
})

test('groupItemsIntoLines يتجاهل العناصر الفارغة', () => {
  const lines = groupItemsIntoLines([item('', 10, 10), item('  ', 20, 10), item('نص', 30, 10)])
  assert.equal(lines.length, 1)
  assert.equal(lines[0].items.length, 1)
})

test('assembleLineText يضع المسافات بذكاء حول الترقيم والتشكيل', () => {
  const text = assembleLineText([{ str: 'النص' }, { str: 'منتهى' }, { str: '.' }])
  assert.equal(text, 'النص منتهى.')
  assert.equal(assembleLineText([{ str: 'ثان' }, { str: 'ٍ' }, { str: 'كلمة' }]), 'ثانٍ كلمة')
})

test('linesToText يضع سطراً فارغاً عند الفاصل الرأسي ويحوّل النقطة إلى عنصر قائمة', () => {
  const lines = [
    { y: 700, height: 12, items: [{ str: '●' }, { str: 'عنصر قائمة' }] },
    { y: 688, height: 12, items: [{ str: 'سطر ملاصق' }] },
    { y: 620, height: 12, items: [{ str: 'فقرة جديدة' }] },
  ]
  const text = linesToText(lines)
  assert.equal(text, '- عنصر قائمة\nسطر ملاصق\n\nفقرة جديدة')
})

test('cleanExtractedLine ينظف النقطة والعلامات الشاردة', () => {
  assert.equal(cleanExtractedLine('•  عنصر'), '- عنصر')
  assert.equal(cleanExtractedLine('ٍ نص'), 'نص')
  assert.equal(cleanExtractedLine('كلمة , أخرى'), 'كلمة, أخرى')
})

test('joinPdfPages وtextStats يعطيان إحصاء صحيحاً', () => {
  const joined = joinPdfPages([{ text: 'صفحة أولى' }, { text: '' }, { text: 'صفحة ثانية' }])
  assert.equal(joined, 'صفحة أولى\n\nصفحة ثانية')
  const stats = textStats(joined)
  assert.equal(stats.words, 4)
  assert.equal(stats.lines, 2)
  assert.ok(stats.characters > 0)
})

test('sanitizeHtml يحذف السكربتات والأحداث والروابط الخطرة', () => {
  const dirty = '<p onclick="alert(1)">نص</p><script>alert(2)</script><a href="javascript:alert(3)">رابط</a>'
  const clean = sanitizeHtml(dirty)
  assert.ok(!/script/i.test(clean))
  assert.ok(!/onclick/i.test(clean))
  assert.ok(!/javascript:/i.test(clean))
  assert.ok(clean.includes('نص'))
})

test('buildPrintableHtml يبني مستند A4 عربي مع الهامش والخط', () => {
  const html = buildPrintableHtml('<p>مرحبا</p>', { title: 'اختبار', pageSize: 'a4', font: 'Cairo', fontSize: 14 })
  assert.ok(html.startsWith('<!doctype html>'))
  assert.ok(html.includes('dir="rtl"'))
  assert.ok(html.includes('size: A4'))
  assert.ok(html.includes("'Cairo'"))
  assert.ok(html.includes('14pt'))
  assert.ok(html.includes('<title>اختبار</title>'))
  assert.ok(buildPrintableHtml('<p>x</p>', { pageSize: 'letter' }).includes('size: Letter'))
})

test('buildPrintableHtml يهرّب عنوان المستند', () => {
  const html = buildPrintableHtml('<p>x</p>', { title: '<b>خطر</b>' })
  assert.ok(html.includes('&lt;b&gt;خطر&lt;/b&gt;'))
  assert.ok(!html.includes('<b>خطر</b>'))
})

test('buildDocxBlob ينتج ملف docx حقيقياً من نص عربي', async () => {
  const output = await buildDocxBlob({ text: '# عنوان\nفقرة عربية\n- عنصر', title: 'مستند اختبار', font: 'Arial', fontSize: 14 })
  assert.ok(output.blob.size > 2000)
  assert.equal(output.blocks, 3)
  const head = new Uint8Array(await output.blob.slice(0, 2).arrayBuffer())
  assert.deepEqual([...head], [0x50, 0x4b]) // ZIP: كل ملفات Office تبدأ بـ PK
})

test('buildDocxBlob يرفض النص الفارغ', async () => {
  await assert.rejects(() => buildDocxBlob({ text: '   ' }), /اكتب النص/)
})
