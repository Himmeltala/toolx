/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 19:31:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:31:00
 * @FilePath: \idex\web\tests\csvXlsx.test.js
 * @Description: CSV 插件导出 Excel：zip 结构、XML 转义、列名与上限。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EXCEL_MAX_CELL, xlsxBlob } from '../../../lib/exts/idex/csv-ext/src/xlsx.js'

async function contentOf(blob) {
  return new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()))
}

test('生成的 xlsx 是 zip，必需部件都在', async () => {
  const text = await contentOf(xlsxBlob([['a', 'b'], ['1', '2']], { sheet: '数据' }))
  assert.equal(text.slice(0, 2), 'PK')
  for (const part of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']) {
    assert.ok(text.includes(part), `缺少 ${part}`)
  }
  assert.ok(text.includes('name="数据"'))
})

test('XML 特殊字符转义，空单元格不写', async () => {
  const text = await contentOf(xlsxBlob([['a&b', '<c>'], ['', 'x']]))
  assert.ok(text.includes('a&amp;b'))
  assert.ok(text.includes('&lt;c&gt;'))
  assert.equal(text.includes('<c r="A2"'), false)
  assert.ok(text.includes('<c r="B2"'))
})

test('第 27 列是 AA，更宽的列继续进位', async () => {
  const text = await contentOf(xlsxBlob([Array.from({ length: 27 }, (_, index) => `c${index}`)]))
  assert.ok(text.includes('<c r="AA1"'))
})

test('超过 Excel 单元格字符上限直接报错，不截断', () => {
  assert.throws(
    () => xlsxBlob([['x'.repeat(EXCEL_MAX_CELL + 1)]]),
    /32767/,
  )
})

test('工作表名去掉非法字符并截到 31 字符', async () => {
  const text = await contentOf(xlsxBlob([['a']], { sheet: 'a/b:c?*[]' }))
  assert.ok(text.includes('name="a b c"'))
  const long = await contentOf(xlsxBlob([['a']], { sheet: '名'.repeat(40) }))
  assert.ok(long.includes(`name="${'名'.repeat(31)}"`))
})
