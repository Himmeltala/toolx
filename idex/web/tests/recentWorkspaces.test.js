/*
 * @Author: Himmeltala
 * @Date: 2026-11-27 10:04:22
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 20:56:49
 * @FilePath: \idex\web\tests\recentWorkspaces.test.js
 * @Description: 最近打开工作区顺序的回归测试。
*/

import test from 'node:test'
import assert from 'node:assert/strict'
import { pruneRecent, pushRecent } from '../src/features/workspaces/lib/recent.js'
import { capabilitiesOf } from '../src/utils/vcs.js'

test('打开的工作区排到最前', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'c'), ['c', 'a', 'b'])
})

test('重复打开不添重复项', () => {
  assert.deepEqual(pushRecent(['a', 'b'], 'b'), ['b', 'a'])
})

test('依次打开则依次排到最前', () => {
  let list = ['a', 'b', 'c']
  list = pushRecent(list, 'b')
  assert.deepEqual(list, ['b', 'a', 'c'])
  list = pushRecent(list, 'c')
  assert.deepEqual(list, ['c', 'b', 'a'])
})

test('超出上限丢掉最旧的', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'd', 3), ['d', 'a', 'b'])
})

test('空 id 不改动顺序', () => {
  assert.deepEqual(pushRecent(['a', 'b'], ''), ['a', 'b'])
  assert.deepEqual(pushRecent(null, ''), [])
  assert.deepEqual(pushRecent(undefined, 'a'), ['a'])
})

test('清掉登记表里已经没有的工作区', () => {
  assert.deepEqual(pruneRecent(['a', 'b', 'c'], ['b', 'c']), ['b', 'c'])
  assert.deepEqual(pruneRecent(['a'], new Set(['a'])), ['a'])
  assert.deepEqual(pruneRecent(null, ['a']), [])
})

test('版本库类型图标', () => {
  assert.equal(capabilitiesOf('git').icon, 'mdi-git')
  assert.equal(capabilitiesOf('svn').icon, 'mdi-source-repository')
  assert.equal(capabilitiesOf('none').icon, 'mdi-folder-outline')
})
