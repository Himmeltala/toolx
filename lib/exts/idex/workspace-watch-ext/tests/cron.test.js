/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \lib\exts\idex\workspace-watch-ext\tests\cron.test.js
 * @Description: Cron 解析与下一次执行时间计算回归。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidCron, nextRun, parseCron } from '../src/cron.js'

function at(year, month, day, hour, minute, second = 0) {
  return new Date(year, month - 1, day, hour, minute, second, 0).getTime()
}

function partsOf(timestamp) {
  const date = new Date(timestamp)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()]
}

test('解析字段与通配符', () => {
  const spec = parseCron('*/15 8-10 * * 1,3,5')
  assert.ok(spec)
  assert.deepEqual([...spec.minutes].sort((a, b) => a - b), [0, 15, 30, 45])
  assert.deepEqual([...spec.hours].sort((a, b) => a - b), [8, 9, 10])
  assert.deepEqual([...spec.dows].sort((a, b) => a - b), [1, 3, 5])
  assert.equal(spec.domStar, true)
  assert.equal(spec.dowStar, false)
})

test('星期 7 归到 0', () => {
  const spec = parseCron('0 9 * * 7')
  assert.deepEqual([...spec.dows], [0])
})

test('非法表达式返回空', () => {
  assert.equal(isValidCron('* * * *'), false)
  assert.equal(isValidCron('60 * * * *'), false)
  assert.equal(isValidCron('* 24 * * *'), false)
  assert.equal(isValidCron('* * 0 * *'), false)
  assert.equal(isValidCron('* * * 13 *'), false)
  assert.equal(isValidCron('*/0 * * * *'), false)
  assert.equal(isValidCron('1-0 * * * *'), false)
  assert.equal(nextRun('bad', at(2026, 12, 20, 10, 0)), null)
})

test('按分钟、小时、每天、每周、每月计算下一次', () => {
  assert.deepEqual(
    partsOf(nextRun('*/30 * * * *', at(2026, 12, 20, 10, 10))),
    [2026, 12, 20, 10, 30],
  )
  assert.deepEqual(
    partsOf(nextRun('15 * * * *', at(2026, 12, 20, 10, 0))),
    [2026, 12, 20, 10, 15],
  )
  assert.deepEqual(
    partsOf(nextRun('15 * * * *', at(2026, 12, 20, 10, 20))),
    [2026, 12, 20, 11, 15],
  )
  assert.deepEqual(
    partsOf(nextRun('30 9 * * *', at(2026, 12, 20, 10, 0))),
    [2026, 12, 21, 9, 30],
  )
  assert.deepEqual(
    partsOf(nextRun('0 8 * * 0', at(2026, 12, 20, 9, 0))),
    [2026, 12, 27, 8, 0],
  )
  assert.deepEqual(
    partsOf(nextRun('0 9 1 * *', at(2026, 12, 20, 9, 0))),
    [2027, 1, 1, 9, 0],
  )
})

test('从整分钟起算下一次要等到下一分钟', () => {
  assert.deepEqual(
    partsOf(nextRun('*/5 * * * *', at(2026, 12, 20, 10, 0, 0))),
    [2026, 12, 20, 10, 5],
  )
})

test('日期与星期都限定时任一命中即可', () => {
  // 2026-12-20 是周日，下一天 21 号既是 21 日又是周一。
  assert.deepEqual(
    partsOf(nextRun('0 9 25 * 1', at(2026, 12, 20, 10, 0))),
    [2026, 12, 21, 9, 0],
  )
})
