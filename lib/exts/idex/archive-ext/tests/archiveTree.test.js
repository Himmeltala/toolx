/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 23:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 23:30:00
 * @FilePath: \lib\exts\idex\archive-ext\tests\archiveTree.test.js
 * @Description: 归档条目树的回归：补隐式目录、目录优先排序与折叠摊平。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTree, cleanEntry, flattenTree } from '../src/archiveTree.js'

test('条目名去掉开头的 ./ 与末尾斜杠', () => {
  assert.equal(cleanEntry('./a/b/'), 'a/b')
  assert.equal(cleanEntry('/a//b'), 'a/b')
  assert.equal(cleanEntry('./'), '')
})

test('隐式目录补出来，目录在前，同类按名排序', () => {
  const tree = buildTree([
    { name: 'b.txt', dir: false, size: 3, mtime: 10 },
    { name: 'src/z.js', dir: false, size: 5, mtime: 20 },
    { name: 'src/a.js', dir: false, size: 4, mtime: 21 },
    { name: 'lib/', dir: true, size: 0, mtime: 30 },
  ])
  assert.deepEqual(tree.map((node) => node.name), ['lib', 'src', 'b.txt'])
  assert.equal(tree[1].dir, true)
  assert.deepEqual(tree[1].children.map((node) => node.name), ['a.js', 'z.js'])
  assert.equal(tree[1].children[1].size, 5)
  assert.equal(tree[1].children[0].mtime, 21)
})

test('同名条目只留第一条，重复目录补时间', () => {
  const tree = buildTree([
    { name: 'a/x', dir: false, size: 1, mtime: 1 },
    { name: 'a', dir: true, size: 0, mtime: 9 },
    { name: 'a/x', dir: false, size: 99, mtime: 99 },
  ])
  assert.equal(tree[0].dir, true)
  assert.equal(tree[0].mtime, 9)
  assert.equal(tree[0].children.length, 1)
  assert.equal(tree[0].children[0].size, 1)
})

test('收起的目录不摊平子节点', () => {
  const tree = buildTree([
    { name: 'src/a.js', dir: false, size: 1, mtime: 0 },
    { name: 'src/deep/b.js', dir: false, size: 1, mtime: 0 },
    { name: 'top.txt', dir: false, size: 1, mtime: 0 },
  ])
  const all = flattenTree(tree)
  assert.deepEqual(all.map((row) => row.node.path), ['src', 'src/deep', 'src/deep/b.js', 'src/a.js', 'top.txt'])
  const folded = flattenTree(tree, new Set(['src']))
  assert.deepEqual(folded.map((row) => row.node.path), ['src', 'top.txt'])
})
