/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 23:02:56
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:14:17
 * @FilePath: \idex\web\tests\dockWheel.test.js
 * @Description: 功能圆盘的配置顺序解析与方向命中规则。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WHEEL_HOST_ACTIONS,
  applyWheelDrop,
  normalizeWheelSlots,
  resolveWheelItems,
  wheelIndexAt,
  wheelSectorPath,
} from '../src/features/dock/lib/wheel.js'

const actions = [
  { id: 'view:terminal', title: '终端', kind: 'dock' },
  { id: 'view:logs', title: '日志', kind: 'dock' },
  { id: 'action:quickOpen', title: '快速打开', kind: 'action' },
  { id: 'action:settings', title: '打开设置', kind: 'action' },
]

test('未配置圆盘时按默认 Dock 内容排列，并可追加宿主功能', () => {
  assert.equal(WHEEL_HOST_ACTIONS.some((item) => item.id === 'quickOpen'), true)
  assert.deepEqual(
    resolveWheelItems(actions, [], ['view:terminal', 'view:logs']).map((item) => item.id),
    ['view:terminal', 'view:logs'],
  )
  assert.deepEqual(
    resolveWheelItems(
      actions,
      ['action:settings', 'view:logs', 'view:terminal', 'action:quickOpen'],
      ['view:terminal', 'view:logs'],
    ).map((item) => item.id),
    ['action:settings', 'view:logs', 'view:terminal', 'action:quickOpen'],
  )
})

test('圆盘配置跳过不存在、失效与重复的项', () => {
  assert.deepEqual(
    resolveWheelItems(
      actions,
      ['view:gone', 'view:logs', 'view:logs', 'action:quickOpen'],
      ['view:terminal'],
    ).map((item) => item.id),
    ['view:logs', 'action:quickOpen'],
  )
})

test('按鼠标相对圆心的方向命中扇区', () => {
  assert.equal(wheelIndexAt(0, 0, 4), -1)
  assert.equal(wheelIndexAt(0, -100, 4), 0)
  assert.equal(wheelIndexAt(100, 0, 4), 1)
  assert.equal(wheelIndexAt(0, 100, 4), 2)
  assert.equal(wheelIndexAt(-100, 0, 4), 3)
  assert.equal(wheelIndexAt(0, -100, 3), 0)
  assert.equal(wheelIndexAt(100, 0, 3), 1)
  assert.equal(wheelIndexAt(0, 100, 3), 2)
  assert.equal(wheelIndexAt(0, -10, 4, 26), -1)
  assert.equal(wheelIndexAt(0, -100, 0), -1)
})

test('每个扇区给定数量生成不同路径', () => {
  const paths = [0, 1, 2, 3].map((index) => wheelSectorPath(index, 4))
  assert.equal(paths.every((path) => path.startsWith('M') && path.endsWith('Z')), true)
  assert.equal(new Set(paths).size, 4)
  assert.equal(wheelSectorPath(0, 1).includes('A196 196'), true)
})

test('圆盘配置拖动：新增插入、圆盘内重排、拖回移除', () => {
  assert.deepEqual(applyWheelDrop(['view:terminal'], { kind: 'tray', id: 'action:settings' }, 0), [
    'action:settings',
    'view:terminal',
  ])
  assert.deepEqual(applyWheelDrop(['a', 'b', 'c'], { kind: 'tray', id: 'd' }, 99), ['a', 'b', 'c', 'd'])
  assert.deepEqual(applyWheelDrop(['a', 'b', 'c'], { kind: 'wheel', id: 'a' }, 2), ['b', 'c', 'a'])
  assert.deepEqual(applyWheelDrop(['a', 'b'], { kind: 'wheel', id: 'a' }, 0), ['a', 'b'])
})

test('槽位数量限制在 6 到 10，缺省为 8', () => {
  assert.equal(normalizeWheelSlots(undefined), 8)
  assert.equal(normalizeWheelSlots('x'), 8)
  assert.equal(normalizeWheelSlots(4), 6)
  assert.equal(normalizeWheelSlots(12), 10)
  assert.equal(normalizeWheelSlots(7), 7)
})

test('槽位已满时拖入圆盘槽位替换，拖到空白不新增', () => {
  assert.deepEqual(
    applyWheelDrop(['a', 'b', 'c'], { kind: 'tray', id: 'd' }, 1, 3),
    ['a', 'd', 'c'],
  )
  assert.deepEqual(
    applyWheelDrop(['a', 'b', 'c'], { kind: 'tray', id: 'd' }, 3, 3),
    ['a', 'b', 'c'],
  )
  assert.deepEqual(
    applyWheelDrop(['a', 'b'], { kind: 'tray', id: 'c' }, 2, 3),
    ['a', 'b', 'c'],
  )
})
