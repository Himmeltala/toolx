/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 18:50:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 18:50:00
 * @FilePath: \lib\exts\idex\formatters-ext\tests\format.test.js
 * @Description: SQL 与 XML 格式化：方言、大小写、缩进与失败提示。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import extension from '../src/index.js'

const formatters = Object.fromEntries(
  extension.contributes['editor.formatters'].map((item) => [item.id, item]),
)

function ctx(text, settings = {}) {
  return {
    text,
    settings: { get: (key) => settings[key] },
    services: { notify: () => {} },
  }
}

test('SQL 按设置的大写与缩进排版', async () => {
  const out = await formatters.sql.format(
    ctx('select a,b from t where a=1', { keywordCase: 'upper', tabWidth: 2 }),
  )
  assert.match(out, /SELECT/)
  assert.match(out, /FROM/)
})

test('SQL 方言设置可换成小写关键字', async () => {
  const out = await formatters.sql.format(
    ctx('SELECT 1', { keywordCase: 'lower', sqlDialect: 'mysql' }),
  )
  assert.match(out, /select/)
})

test('XML 缩进并折叠纯文本内容', async () => {
  const out = await formatters.xml.format(
    ctx('<root><item>a</item></root>', { tabWidth: 2, xmlCollapse: true }),
  )
  assert.equal(out, '<root>\n  <item>a</item>\n</root>')
})

test('XML 解析失败时不返回半成品', async () => {
  const seen = []
  const bad = {
    text: '<root><',
    settings: { get: () => undefined },
    services: { notify: (message) => seen.push(message) },
  }
  assert.equal(await formatters.xml.format(bad), null)
  assert.equal(seen.length, 1)
})
