/*
 * @Author: Himmeltala
 * @Date: 2026-11-30 10:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-30 10:00:00
 * @FilePath: \lib\web-shared\test\fileTree.test.js
 * @Description: 目录树的摊平顺序、目录计数与收起行为。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { treeRows } from '../src/composables/commons/useFileTree.js'

const items = [
  { path: 'b/x.js', action: 'M' },
  { path: 'a/y.js', action: 'A' },
  { path: 'a/z/deep.js', action: 'D' },
  { path: 'root.js', action: 'M' },
]

test('目录在前、文件在后，各自按名字排', () => {
  const rows = treeRows(items)
  assert.deepEqual(
    rows.map((row) => [row.kind, row.path, row.depth]),
    [
      ['dir', 'a', 0],
      ['dir', 'a/z', 1],
      ['file', 'a/z/deep.js', 2],
      ['file', 'a/y.js', 1],
      ['dir', 'b', 0],
      ['file', 'b/x.js', 1],
      ['file', 'root.js', 0],
    ],
  )
})

test('目录计数含子目录，收起后只留目录行', () => {
  const counted = treeRows(items).find((row) => row.path === 'a')
  assert.equal(counted.count, 2)
  const closed = treeRows(items, { a: true }).map((row) => row.path)
  assert.deepEqual(closed, ['a', 'b', 'b/x.js', 'root.js'])
})

test('decorate 给文件行补展示字段', () => {
  const rows = treeRows(items, {}, (file) => ({ label: file.name.toUpperCase() }))
  const file = rows.find((row) => row.path === 'a/y.js')
  assert.equal(file.label, 'Y.JS')
})
