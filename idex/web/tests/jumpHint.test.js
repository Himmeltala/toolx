/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 21:16:12
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \idex\web\tests\jumpHint.test.js
 * @Description: 
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { hintRangeAt, hintSymbolAt } from '../src/features/editor/core/jumpHint.js'

function docOf(text) {
  return EditorState.create({ doc: text }).doc
}

test('hintSymbolAt 带上问语言服务器要的行列与词', () => {
  const text = 'let a = 1\nlet beta = a'
  const doc = docOf(text)
  const symbol = hintSymbolAt(doc, text.indexOf('beta') + 1)
  assert.equal(symbol.word, 'beta')
  assert.equal(symbol.line, 1)
  assert.equal(symbol.character, 4)
  assert.equal(doc.sliceString(symbol.from, symbol.to), 'beta')
})

test('hintRangeAt 取光标所在标识符的整段范围', () => {
  const doc = docOf('const value = compute(1)')
  const range = hintRangeAt(doc, 10)
  assert.deepEqual(range, { from: 6, to: 11 })
  assert.equal(doc.sliceString(range.from, range.to), 'value')
})

test('hintRangeAt 点在词后空白时向前取该词', () => {
  const doc = docOf('const value = compute(1)')
  const range = hintRangeAt(doc, 11)
  assert.equal(doc.sliceString(range.from, range.to), 'value')
})

test('hintRangeAt 第二行按行首偏移计算', () => {
  const text = 'let a = 1\nlet beta = a'
  const doc = docOf(text)
  const pos = text.indexOf('beta') + 2
  const range = hintRangeAt(doc, pos)
  assert.equal(doc.sliceString(range.from, range.to), 'beta')
})

test('hintRangeAt 点在标点上返回 null', () => {
  const doc = docOf('foo + bar')
  assert.equal(hintRangeAt(doc, 4), null)
})

test('hintRangeAt 非法位置返回 null', () => {
  const doc = docOf('foo')
  assert.equal(hintRangeAt(doc, -1), null)
  assert.equal(hintRangeAt(doc, 99), null)
  assert.equal(hintRangeAt(doc, 1.5), null)
})
