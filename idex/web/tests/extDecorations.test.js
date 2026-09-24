/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 12:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 12:40:00
 * @FilePath: \idex\web\tests\extDecorations.test.js
 * @Description: 扩展装饰换算的回归：行样式、行尾文字、区间与 gutter，越界行夹回文档。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { buildDecorationSet } from '../src/features/editor/core/extDecorations.js'

function docOf(text) {
  return EditorState.create({ doc: text }).doc
}

test('行样式与行尾文字各占一条装饰', () => {
  const { decor, gutter } = buildDecorationSet(docOf('aa\nbb'), {
    lines: [{ line: 1, class: 'blame', text: '作者', title: '谁' }],
  })
  assert.equal(decor.size, 2)
  assert.equal(gutter.size, 0)
})

test('区间夹在行内，起点不小于终点时丢掉', () => {
  const { decor } = buildDecorationSet(docOf('alpha\nbeta'), {
    marks: [
      { line: 1, from: 1, to: 3, class: 'hit' },
      { line: 2, from: 9, to: 4, class: 'bad' },
    ],
  })
  assert.equal(decor.size, 1)
  const ranges = []
  decor.between(0, 100, (from, to) => {
    ranges.push([from, to])
  })
  assert.deepEqual(ranges, [[1, 3]])
})

test('gutter 按行号收；越界行夹到末行', () => {
  const { gutter } = buildDecorationSet(docOf('aa\nbb\ncc'), {
    gutter: [
      { line: 2, text: '★', class: 'mark' },
      { line: 99, text: '!' },
    ],
  })
  assert.equal(gutter.get(2).text, '★')
  assert.equal(gutter.get(3).text, '!')
})

test('空装饰得到空集合', () => {
  const { decor, gutter } = buildDecorationSet(docOf('x'), null)
  assert.equal(decor.size, 0)
  assert.equal(gutter.size, 0)
})
