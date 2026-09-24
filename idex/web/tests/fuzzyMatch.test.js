/*
 * @Author: Himmeltala
 * @Date: 2026-11-19 02:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\fuzzyMatch.test.js
 * @Description: 快速打开的模糊匹配与排序。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  filterPaths,
  filterPrepared,
  fuzzyScore,
  preparePaths,
} from '../src/features/browse/lib/fuzzyMatch.js'

test('按顺序命中才算，没命中返回 -1', () => {
  assert.equal(fuzzyScore('ab', 'a/b.js') >= 0, true)
  assert.equal(fuzzyScore('ba', 'a/b.js'), -1)
  assert.equal(fuzzyScore('', 'anything'), 0)
})

test('命中越靠前分数越小', () => {
  assert.ok(fuzzyScore('a', 'a.js') < fuzzyScore('a', 'x/a.js'))
})

test('过滤后按分数与路径排，限制条数', () => {
  const paths = ['src/app.js', 'app/main.js', 'docs/readme.md', 'deep/app/x.js']
  const hits = filterPaths(paths, 'app')
  assert.equal(hits.length, 3)
  assert.deepEqual(hits, ['app/main.js', 'src/app.js', 'deep/app/x.js'])
  assert.equal(filterPaths(paths, 'zzz').length, 0)
  assert.equal(filterPaths(paths, '', 2).length, 2)
})

test('预处理后空查询按最近打开排，再补其余文件', () => {
  const items = preparePaths(['a.md', 'b.md', 'c.md'])
  assert.deepEqual(filterPrepared(items, '', 4, ['c.md']), ['c.md', 'a.md', 'b.md'])
  assert.deepEqual(filterPrepared(items, 'B'), ['b.md'])
  assert.deepEqual(filterPrepared(items, '', 1, ['c.md']), ['c.md'])
})
