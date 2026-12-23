/*
 * @Author: Himmeltala
 * @Date: 2026-11-16 13:32:21
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 01:40:00
 * @FilePath: \lib\web-shared\tests\workspaceLayout.test.js
 * @Description: 
 */

// 左侧分组结构的纯函数测试：平铺、折叠、环与孤儿的兜底、层级判断。
import test from 'node:test'
import assert from 'node:assert/strict'
import { adoptIntoGroup, flattenRows, fullNodes, fuzzyScore, hasCustomOrder, inSubtree, listGroups, searchRows, sortSiblings } from '../src/utils/services/workspaceLayout.js'

const ws = (id, root = `/work/${id}`, alias = '') => ({ id, root, alias })
const group = (id, name, parent = '') => ({ kind: 'group', id, name, parent })
const wsNode = (id, parent = '') => ({ kind: 'ws', id, parent })

const workspaces = [ws('w1'), ws('w2'), ws('w3')]
const groups = [
  group('g1', '前端'),
  wsNode('w1', 'g1'),
  group('g2', '子组', 'g1'),
  wsNode('w2', 'g1'),
  wsNode('w3'),
]

test('平铺：层级深度按父子关系，同级分组在前、按名称排序', () => {
  const rows = flattenRows(groups, workspaces, new Set())
  assert.deepEqual(
    rows.map((r) => `${r.kind}:${r.id}@${r.depth}`),
    ['group:g1@0', 'group:g2@1', 'ws:w1@1', 'ws:w2@1', 'ws:w3@0']
  )
})

test('同级排序：分组在前，首字按数字、英语、汉字', () => {
  const list = [
    ws('zh', '/work/中文'),
    ws('en', '/work/alpha'),
    ws('num', '/work/2号'),
    ws('num2', '/work/10号'),
    ws('alias', '/work/zzz', '3alias'),
  ]
  const nodes = [
    group('gz', '资料'),
    group('ge', 'docs'),
    group('gn', '9组'),
    ...list.map((w) => wsNode(w.id)),
  ]
  const rows = flattenRows(nodes, list, new Set())
  assert.deepEqual(
    rows.map((r) => r.id),
    ['gn', 'ge', 'gz', 'num', 'alias', 'num2', 'en', 'zh']
  )
})

test('节点带 order 时按 order 排序，可跨分组与首字规则', () => {
  const list = [ws('a', '/work/alpha'), ws('b', '/work/beta')]
  const nodes = [
    { ...group('g1', '资料'), order: 2 },
    { ...wsNode('a'), order: 1 },
    { ...wsNode('b'), order: 0 },
  ]
  const rows = flattenRows(nodes, list, new Set())
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a', 'g1'])
  assert.equal(hasCustomOrder(nodes), true)
  assert.equal(hasCustomOrder([group('g1', '资料')]), false)
  assert.deepEqual(
    sortSiblings(nodes, new Map(list.map((w) => [w.id, w]))).map((n) => n.id),
    ['b', 'a', 'g1']
  )
})

test('父级不存在的挂回最外层', () => {
  const rows = flattenRows([wsNode('w1', 'gone'), group('g1', '前端', 'gone')], workspaces, new Set())
  assert.deepEqual(
    rows.map((r) => `${r.id}@${r.depth}`),
    ['g1@0', 'w1@0', 'w2@0', 'w3@0']
  )
})

test('折叠的分组不带出子节点', () => {
  const rows = flattenRows(groups, workspaces, new Set(['g1']))
  assert.deepEqual(
    rows.map((r) => r.id),
    ['g1', 'w3']
  )
})

test('没排过的工作区补在最外层末尾', () => {
  const rows = flattenRows([group('g1', '前端'), wsNode('w1', 'g1')], workspaces, new Set())
  assert.deepEqual(
    rows.filter((r) => r.kind === 'ws').map((r) => r.id),
    ['w1', 'w2', 'w3']
  )
})

test('成环的分组也要列出来，不能无限递归', () => {
  const rows = flattenRows([group('a', 'A', 'b'), group('b', 'B', 'a')], workspaces, new Set())
  const ids = rows.filter((r) => r.kind === 'group').map((r) => r.id)
  assert.deepEqual(ids.sort(), ['a', 'b'])
  assert.equal(rows.length, 5)
})

test('移出的工作区节点直接忽略', () => {
  const rows = flattenRows([group('g1', '前端'), wsNode('gone', 'g1')], workspaces, new Set())
  assert.equal(rows.some((r) => r.id === 'gone'), false)
})

test('菜单里的分组清单带层级', () => {
  assert.deepEqual(listGroups(groups), [
    { id: 'g1', name: '前端', depth: 0 },
    { id: 'g2', name: '子组', depth: 1 },
  ])
})

test('判断子孙：自己、后代、无关的都要分得清', () => {
  assert.equal(inSubtree(groups, 'g1', 'g1'), true)
  assert.equal(inSubtree(groups, 'g1', 'g2'), true)
  assert.equal(inSubtree(groups, 'g2', 'g1'), false)
  assert.equal(inSubtree(groups, 'g1', ''), false)
})

test('补全节点表：补上没登记的工作区，丢掉已移出的', () => {
  const nodes = fullNodes([group('g1', '前端'), wsNode('w1', 'g1'), wsNode('gone', 'g1')], workspaces)
  assert.deepEqual(nodes, [
    group('g1', '前端'),
    { kind: 'ws', id: 'w1', parent: 'g1' },
    { kind: 'ws', id: 'w2', parent: '' },
    { kind: 'ws', id: 'w3', parent: '' },
  ])
})

test('新加的工作区挂到右键的那一级分组下', () => {
  const nodes = [group('g1', '前端'), wsNode('w1', '')]
  assert.deepEqual(adoptIntoGroup(nodes, ['w1'], 'g1'), [
    group('g1', '前端'),
    { kind: 'ws', id: 'w1', parent: 'g1' },
  ])
})

test('没点名的节点原样带回：分组、别的分组里的工作区都不动', () => {
  const nodes = [group('g1', '前端'), wsNode('w1', 'g1'), group('g2', '后端', 'g1'), wsNode('w2', 'g2')]
  assert.deepEqual(adoptIntoGroup(nodes, ['w9'], 'g1'), nodes)
  assert.deepEqual(adoptIntoGroup(nodes, [], 'g1'), nodes)
})

test('模糊搜索命中工作副本并保留完整上级分组', () => {
  assert.ok(fuzzyScore('tlx', 'toolx') >= 0)
  assert.equal(fuzzyScore('zzz', 'toolx'), -1)

  const rows = flattenRows(groups, workspaces, new Set())
  const hit = searchRows(rows, 'w2', (item) => `${item.alias} ${item.root}`)
  assert.deepEqual(hit.map((row) => row.key), ['group:g1', 'ws:w2'])

  const aliasHit = searchRows(rows, '别名', (item) => `${item.alias} ${item.root}`)
  assert.deepEqual(aliasHit, [])
})
