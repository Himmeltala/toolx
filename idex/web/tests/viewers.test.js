/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 23:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\viewers.test.js
 * @Description: 文件预览扩展：支持的扩展名与取址方式。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import viewers from '../../../lib/exts/idex/viewers-ext/src/index.js'

const list = viewers.contributes['editor.viewers']

test('图片与文档各有一个预览器', () => {
  assert.deepEqual(list.map((item) => item.id), ['image', 'office'])
  assert.equal(list[0].source, 'raw')
  assert.equal(list[1].source, 'preview')
})

test('常见图片与 Office/PDF 扩展名都认领', () => {
  const image = list.find((item) => item.id === 'image')
  const office = list.find((item) => item.id === 'office')
  for (const ext of ['png', 'jpg', 'svg', 'avif']) assert.ok(image.extensions.includes(ext), ext)
  for (const ext of ['doc', 'xlsx', 'pptx', 'pdf']) assert.ok(office.extensions.includes(ext), ext)
})

test('预览器都能动态加载组件', () => {
  for (const item of list) assert.equal(typeof item.load, 'function')
})
