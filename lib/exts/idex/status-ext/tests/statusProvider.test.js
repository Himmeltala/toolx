/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 15:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 15:05:00
 * @FilePath: \lib\exts\idex\status-ext\tests\statusProvider.test.js
 * @Description: 状态栏条目：编码、换行符与大小的取值与开关。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import extension from '../src/index.js'

const items = Object.fromEntries(
  extension.contributes['statusbar.items'].map((item) => [item.id, item]),
)

function ctx(overrides = {}) {
  return {
    path: 'a.txt',
    text: 'one\ntwo\n',
    newline: 'LF',
    settings: { get: () => true },
    ...overrides,
  }
}

test('编码与换行符跟上下文走', () => {
  assert.equal(items.encoding.text(ctx()), 'UTF-8')
  assert.equal(items.encoding.text(ctx({ text: '\uFEFFone' })), 'UTF-8 BOM')
  assert.equal(items.newline.text(ctx({ newline: 'CRLF' })), 'CRLF')
  assert.equal(items.newline.text(ctx({ newline: '', text: 'a\r\nb' })), 'CRLF')
})

test('大小按 UTF-8 字节算', () => {
  assert.equal(items.size.text(ctx({ text: 'abc' })), '3 B')
  assert.equal(items.size.text(ctx({ text: 'x'.repeat(1024) })), '1.0 KB')
  assert.equal(items.size.text(ctx({ text: '中' })), '3 B')
})

test('设置关掉就不出文案', () => {
  const off = { get: () => false }
  assert.equal(items.encoding.text(ctx({ settings: off })), '')
  assert.equal(items.newline.text(ctx({ settings: off })), '')
  assert.equal(items.size.text(ctx({ settings: off })), '')
})
