/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\gitGraph.test.js
 * @Description: 提交时间线分列的测试。
 */
// 时间线分列的纯函数测试：不跑浏览器，只验坐标与连线。
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph, CURVE, DOT_Y, LANE_W } from '../src/features/log/lib/gitGraph.js'

const PALETTE = ['#111111', '#222222', '#333333', '#444444']
const commit = (revision, ...parents) => ({ revision, parents })

const spans = (row) => row.segments.map((seg) => [seg.y1, seg.y2])

test('线性历史是一条竖线', () => {
  const { rows, width } = buildGraph(
    [commit('c', 'b'), commit('b', 'a'), commit('a')],
    PALETTE,
  )
  assert.equal(width, LANE_W + 8)
  assert.equal(rows.get('c').x, rows.get('a').x)
  // 顶端提交只有向下的一段；中间提交上下贯通；根提交到提交点为止。
  assert.deepEqual(spans(rows.get('c')), [[DOT_Y, '100%']])
  assert.deepEqual(spans(rows.get('b')), [
    [0, DOT_Y],
    [DOT_Y, '100%'],
  ])
  assert.deepEqual(spans(rows.get('a')), [[0, DOT_Y]])
})

test('合并提交引出两列，汇合点再并回一列', () => {
  const entries = [
    commit('m', 'a', 'f'),
    commit('f', 'z'),
    commit('a', 'z'),
    commit('z'),
  ]
  const { rows, width } = buildGraph(entries, PALETTE)
  const merge = rows.get('m')
  assert.equal(merge.segments.filter((seg) => seg.y1 === DOT_Y).length, 2)
  assert.equal(width, 2 * LANE_W + 8)

  const joint = rows.get('z')
  const incoming = joint.segments.filter((seg) => seg.y2 === DOT_Y)
  assert.equal(incoming.length, 2)
  // 两列都收到同一个提交点上。
  assert.ok(incoming.every((seg) => seg.x2 === joint.x))
})

test('平滑模式把分叉连线改成曲线', () => {
  const entries = [
    commit('m', 'a', 'f'),
    commit('f', 'z'),
    commit('a', 'z'),
    commit('z'),
  ]
  const { rows } = buildGraph(entries, PALETTE, 'smooth')
  const merge = rows.get('m')
  // 直线模式的两条斜线换成路径，横移收在提交点附近，余下仍走竖线。
  const curves = merge.segments.filter((seg) => seg.d)
  assert.equal(curves.length, 1)
  assert.match(curves[0].d, /^M .* C /)
  assert.ok(merge.segments.some((seg) => seg.key === 'pdown1' && seg.y2 === '100%'))

  const joint = rows.get('z')
  assert.equal(joint.segments.filter((seg) => seg.d).length, 1)
  // 圆润版从行顶直接起曲线，不再先走一小段竖线。
  assert.equal(CURVE, DOT_Y)
  assert.match(joint.segments.find((seg) => seg.d).d, /^M .* 0 C /)

  // 曲线高度可调：调小后上下各留一段竖线。
  const narrow = buildGraph(entries, PALETTE, 'smooth', 8)
  assert.ok(narrow.rows.get('z').segments.some((seg) => seg.key === 'intop1' && seg.y2 === DOT_Y - 8))
  assert.ok(narrow.rows.get('m').segments.some((seg) => seg.key === 'pdown1' && seg.y1 === DOT_Y + 8))
  // 线性历史没有分叉，平滑与默认画得一样。
  const linear = [commit('c', 'b'), commit('b', 'a'), commit('a')]
  assert.deepEqual(
    buildGraph(linear, PALETTE, 'smooth').rows.get('b').segments,
    buildGraph(linear, PALETTE).rows.get('b').segments,
  )
})

test('互不相连的分支头各占一列', () => {
  const entries = [
    commit('m2', 'm1'),
    commit('d', 'z'),
    commit('m1', 'z'),
    commit('z'),
  ]
  const { rows, width } = buildGraph(entries, PALETTE)
  assert.notEqual(rows.get('m2').x, rows.get('d').x)
  assert.equal(width, 2 * LANE_W + 8)
  // z 是两条线的汇合点。
  assert.equal(rows.get('z').segments.filter((seg) => seg.y2 === DOT_Y).length, 2)
})

test('父提交不在列表里时留一段向下的线', () => {
  const { rows } = buildGraph([commit('c', 'missing')], PALETTE)
  const row = rows.get('c')
  assert.equal(row.segments.length, 1)
  assert.equal(row.segments[0].y2, '100%')
})
