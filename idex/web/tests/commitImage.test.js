/*
 * @Author: Himmeltala
 * @Date: 2026-11-30 10:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\commitImage.test.js
 * @Description: 提交导出图的纯函数：颜色、断行与截断。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { clipText, palette, rgba, wrapText } from '../src/features/log/lib/commitImage.js'

const measure = (text) => String(text).length * 10

test('十六进制颜色转 rgba，认不出的原样返回', () => {
  assert.equal(rgba('#2563eb', 0.5), 'rgba(37, 99, 235, 0.5)')
  assert.equal(rgba('#ffffff', 1), 'rgba(255, 255, 255, 1)')
  assert.equal(rgba('var(--x)', 0.5), 'var(--x)')
})

test('主题色缺失时用默认色补齐', () => {
  const colors = palette({ primary: '#ff0000' })
  assert.equal(colors.primary, '#ff0000')
  assert.equal(colors.text, '#1d2129')
  assert.equal(typeof colors.muted, 'string')
})

test('按宽度逐字断行，空行保留', () => {
  assert.deepEqual(wrapText('abcdef', 30, measure), ['abc', 'def'])
  assert.deepEqual(wrapText('中文说明', 30, measure), ['中文说', '明'])
  assert.deepEqual(wrapText('a\n\nb', 100, measure), ['a', '', 'b'])
  assert.deepEqual(wrapText('', 100, measure), [''])
})

test('超宽文本截断加省略号，刚好放得下不动', () => {
  assert.equal(clipText('abcdef', 30, measure), 'ab…')
  assert.equal(clipText('abc', 30, measure), 'abc')
  assert.equal(clipText('', 30, measure), '')
})
