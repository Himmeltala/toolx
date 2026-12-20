/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \idex\web\tests\cronBuilder.test.js
 * @Description: 设置弹窗 Cron 周期构建器的回归：表达式生成、解析与校验。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCron,
  parseCronValue,
  validateCron,
} from '../src/features/settings/lib/cronBuilder.js'

test('常见周期生成 5 段表达式并正确解析回来', () => {
  const cases = [
    [{ mode: 'minutes', interval: 30 }, '*/30 * * * *', 'minutes'],
    [{ mode: 'minutes', interval: 1 }, '* * * * *', 'minutes'],
    [{ mode: 'hourly', minute: 15 }, '15 * * * *', 'hourly'],
    [{ mode: 'daily', hour: 9, minute: 30 }, '30 9 * * *', 'daily'],
    [{ mode: 'weekly', hour: 8, minute: 0, days: [5, 1, 3] }, '0 8 * * 1,3,5', 'weekly'],
    [{ mode: 'monthly', hour: 23, minute: 5, dayOfMonth: 12 }, '5 23 12 * *', 'monthly'],
  ]
  for (const [state, expected, mode] of cases) {
    const result = buildCron(state)
    assert.equal(result.valid, true, result.error)
    assert.equal(result.value, expected)
    const parsed = parseCronValue(expected)
    assert.equal(parsed.mode, mode)
  }
  const weekly = parseCronValue('0 8 * * 1,3,5')
  assert.deepEqual(weekly.days, [1, 3, 5])
  assert.equal(weekly.hour, 8)
})

test('解析不认识的合法表达式时停在自定义模式', () => {
  const parsed = parseCronValue('0 9 * * 1-5')
  assert.equal(parsed.mode, 'custom')
  assert.equal(parsed.custom, '0 9 * * 1-5')
  assert.equal(parsed.error, '')
})

test('自定义表达式校验范围与格式', () => {
  assert.equal(validateCron('*/10 8-20 1,15 * 1-5').valid, true)
  assert.equal(validateCron('* * * *').valid, false)
  assert.equal(validateCron('61 * * * *').valid, false)
  assert.equal(validateCron('* * * * 8').valid, false)
  assert.equal(validateCron('*/0 * * * *').valid, false)
  const invalid = parseCronValue('bad cron')
  assert.equal(invalid.mode, 'custom')
  assert.ok(invalid.error)
})

test('每周没选日期或数值越界时不产出表达式', () => {
  assert.equal(buildCron({ mode: 'weekly', hour: 9, minute: 0, days: [] }).valid, false)
  assert.equal(buildCron({ mode: 'minutes', interval: 0 }).valid, false)
  assert.equal(buildCron({ mode: 'monthly', hour: 9, minute: 0, dayOfMonth: 32 }).valid, false)
})
