/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 20:56:49
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 20:56:49
 * @FilePath: \idex\web\tests\workspaceSwitcher.test.js
 * @Description: 工作副本切换面板的数据规则：最近项映射、初始选中与循环移动。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { initialActive, recentItems, stepActive } from '../src/features/workspaces/lib/switcher.js'

const workspaces = [
  { id: 'a', root: '/work/alpha', vcs: 'git', alias: '' },
  { id: 'b', root: '/work/beta', vcs: 'svn', alias: '乙项目' },
  { id: 'c', root: '/work/gamma', vcs: 'none', alias: '' },
]

test('按最近顺序生成条目，跳过登记表里没有的项', () => {
  const items = recentItems(workspaces, ['c', 'missing', 'b'])
  assert.deepEqual(
    items.map((item) => [item.id, item.name, item.icon]),
    [
      ['c', 'gamma', 'mdi-folder-outline'],
      ['b', '乙项目', 'mdi-source-repository'],
    ],
  )
})

test('初始选中当前项的下一个', () => {
  const items = recentItems(workspaces, ['a', 'b', 'c'])
  assert.equal(initialActive(items, 'a'), 1)
  assert.equal(initialActive(items, 'c'), 0)
  assert.equal(initialActive(items, 'missing'), 0)
  assert.equal(initialActive([], 'a'), 0)
})

test('循环移动越界回到另一端', () => {
  assert.equal(stepActive(0, 3, 1), 1)
  assert.equal(stepActive(2, 3, 1), 0)
  assert.equal(stepActive(0, 3, -1), 2)
  assert.equal(stepActive(1, 0, 1), 0)
})
