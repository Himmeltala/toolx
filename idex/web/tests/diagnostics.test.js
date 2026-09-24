/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 00:15:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\diagnostics.test.js
 * @Description: 诊断的行号圆点与分类统计。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { markersOf, statsOf } from '../src/features/editor/core/diagnostics.js'

test('一行取最重的那一级，error 不被后到的覆盖，文案跟着选中的走', () => {
  const markers = markersOf([
    { line: 0, severity: 'warning', message: '先到的警告' },
    { line: 0, severity: 'error', message: '解析出错' },
    { line: 0, severity: 'info', message: '后到的信息' },
    { line: 2, severity: 'hint', message: '提示' },
  ])
  assert.deepEqual(markers, {
    1: { level: 'error', message: '解析出错' },
    3: { level: 'info', message: '提示' },
  })
})

test('没有诊断时两个函数都给空结果', () => {
  assert.deepEqual(markersOf([]), {})
  assert.deepEqual(markersOf(null), {})
  assert.deepEqual(statsOf([]), [])
  assert.deepEqual(statsOf(undefined), [])
})

test('分类统计只列真有的级别，按固定顺序', () => {
  const stats = statsOf([
    { severity: 'warning' },
    { severity: 'error' },
    { severity: 'error' },
  ])
  assert.deepEqual(
    stats.map((item) => [item.id, item.count]),
    [
      ['error', 2],
      ['warning', 1],
    ]
  )
})
