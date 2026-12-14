/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 10:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\terminalGroups.test.js
 * @Description: 终端分组的名称、数量、查看组回落与持久化布局的测试。
 */
// Dock 标题栏的分组与查看组：同一工作区可以有多个组，查看组失效时回落当前工作区的第一组。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  displayName,
  groupRows,
  hasAnyTerminal,
  layoutOf,
  layoutWsOf,
  mergeLayouts,
  resolveView,
} from '../src/features/terminal/lib/groups.js'

const ws = [
  { id: 'a', alias: '主工程', root: '/home/x/idex' },
  { id: 'b', alias: '', root: '/home/x/llmx' },
]
const groups = {
  a: { id: 'a', wsId: 'a', items: [{}, {}], activeKey: 't1' },
  b: { id: 'b', wsId: 'b', items: [{}], activeKey: 't2' },
  a2: { id: 'a2', wsId: 'a', items: [{}], activeKey: 't3' },
}

test('终端组按组表顺序列出，名称按工作区内创建顺序编号', () => {
  assert.deepEqual(groupRows(groups, ws), [
    { groupId: 'a', wsId: 'a', name: '主工程', count: 2 },
    { groupId: 'b', wsId: 'b', name: 'llmx', count: 1 },
    { groupId: 'a2', wsId: 'a', name: '主工程 2', count: 1 },
  ])
})

test('空组与已移除工作区不出现', () => {
  assert.deepEqual(groupRows({ a: { id: 'a', wsId: 'a', items: [] }, gone: { id: 'gone', wsId: 'gone', items: [{}] } }, ws), [])
})

test('查看组失效时回落到当前工作区的第一组', () => {
  assert.equal(resolveView('b', 'a', groups), 'b')
  assert.equal(resolveView('gone', 'a', groups), 'a')
  assert.equal(resolveView('gone', 'b', groups), 'b')
  assert.equal(resolveView('b', '', groups), 'b')
  assert.equal(resolveView('b', '', { b: { id: 'b', wsId: 'b', items: [] } }), '')
  assert.equal(resolveView('', '', groups), '')
})

test('没有别名时用目录名', () => {
  assert.equal(displayName(ws[1]), 'llmx')
  assert.equal(displayName({ root: '/tmp/x/idex/' }), 'idex')
})

test('只有任何工作区都没终端时才算首次', () => {
  assert.equal(hasAnyTerminal({}), false)
  assert.equal(hasAnyTerminal({ a: { id: 'a', wsId: 'a', items: [] } }), false)
  assert.equal(hasAnyTerminal({ a: { id: 'a', wsId: 'a', items: [{}] } }), true)
})

test('终端组名可以单独改，不动工作区别名', () => {
  const rows = groupRows(groups, ws, { b: '接口终端', a2: '构建' })
  assert.equal(rows[0].name, '主工程')
  assert.equal(rows[1].name, '接口终端')
  assert.equal(rows[2].name, '构建')
  assert.equal(ws[1].alias, '')
})

test('持久化布局记下组、会话与当前标签', () => {
  const layout = layoutOf({
    a: {
      id: 'a',
      wsId: 'a',
      items: [{ key: 't1', id: 's1' }, { key: 't2', id: '' }],
      activeKey: 't2',
    },
    b: { id: 'b', wsId: 'b', items: [{ key: 't3', id: 's3' }], activeKey: 't3' },
  })
  assert.deepEqual(layout, [
    { id: 'a', wsId: 'a', created: 0, ids: ['s1'], active: '' },
    { id: 'b', wsId: 'b', created: 0, ids: ['s3'], active: 's3' },
  ])
  assert.equal(layoutWsOf(layout, 'a'), 'a')
  assert.equal(layoutWsOf(layout, 'gone'), '')
})

test('布局只覆盖已接回的工作区，别的工作区保留', () => {
  const saved = [
    { id: 'a', wsId: 'a', ids: ['s1'] },
    { id: 'b', wsId: 'b', ids: ['s2'] },
  ]
  const snapshot = [{ id: 'a', wsId: 'a', ids: ['s1', 's3'], active: 's3' }]
  assert.deepEqual(mergeLayouts(saved, snapshot, ['a']), [
    { id: 'b', wsId: 'b', ids: ['s2'] },
    { id: 'a', wsId: 'a', ids: ['s1', 's3'], active: 's3' },
  ])
  assert.deepEqual(mergeLayouts(saved, snapshot, []), [...saved, ...snapshot])
})
