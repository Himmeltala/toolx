/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 23:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:50:00
 * @FilePath: \idex\web\tests\viewers.test.js
 * @Description: 文件预览插件：支持的后缀与取址方式。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import viewers from '../../../lib/exts/idex/viewers-ext/src/index.js'

const list = viewers.contributes['editor.viewers']

test('图片、文档与表格各有一个预览器', () => {
  assert.deepEqual(list.map((item) => item.id), ['image', 'office', 'sheet'])
  assert.equal(list[0].source, 'raw')
  assert.equal(list[1].source, 'preview')
  assert.equal(list[2].source, 'preview')
})

test('常见图片与 Office/PDF 后缀都认领', () => {
  const image = list.find((item) => item.id === 'image')
  const office = list.find((item) => item.id === 'office')
  for (const ext of ['png', 'jpg', 'svg', 'avif']) assert.ok(image.extensions.includes(ext), ext)
  for (const ext of ['doc', 'xls', 'pptx', 'pdf']) assert.ok(office.extensions.includes(ext), ext)
})

test('表格预览带 CSV 导出动作，且不预读二进制文本', () => {
  const sheet = list.find((item) => item.id === 'sheet')
  for (const ext of ['xlsx', 'xlsm']) assert.ok(sheet.extensions.includes(ext), ext)
  const action = sheet.actions.find((item) => item.id === 'csv')
  assert.equal(typeof action.run, 'function')
  assert.equal(action.needsText, false)
})

test('预览器都能动态加载组件', () => {
  for (const item of list) assert.equal(typeof item.load, 'function')
})
