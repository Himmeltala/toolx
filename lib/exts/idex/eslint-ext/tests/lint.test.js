/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 10:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 10:20:00
 * @FilePath: \lib\exts\idex\eslint-ext\tests\lint.test.js
 * @Description: 浏览器内 ESLint 的回归：认领后缀、推荐规则、解析错误与 JSX 开关。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixText, lintText, supportedExtension } from '../src/lint.js'

test('只认纯 JS 后缀', () => {
  assert.equal(supportedExtension('src/a.js'), true)
  assert.equal(supportedExtension('src/a.mjs'), true)
  assert.equal(supportedExtension('src/a.cjs'), true)
  assert.equal(supportedExtension('src/a.jsx'), true)
  assert.equal(supportedExtension('src/a.ts'), false)
  assert.equal(supportedExtension('src/a.vue'), false)
})

test('推荐规则抓未使用变量，行号从 0 起', () => {
  const items = lintText('const a = 1\n')
  assert.equal(items.length, 1)
  assert.equal(items[0].severity, 'error')
  assert.equal(items[0].line, 0)
  assert.equal(items[0].source, 'eslint')
  assert.match(items[0].message, /no-unused-vars/)
})

test('浏览器与 Node 的全局名不算未定义', () => {
  assert.deepEqual(lintText('console.log(window.location, process.pid)\n'), [])
})

test('解析错误也变成一条诊断', () => {
  const items = lintText('function f( {\n')
  assert.equal(items.length, 1)
  assert.equal(items[0].severity, 'error')
  assert.match(items[0].message, /Parsing error/)
  assert.equal(items[0].line, 1)
})

test('JSX 开关生效', () => {
  const code = 'export const view = <div />\n'
  assert.equal(lintText(code, { path: 'a.jsx', jsx: true }).length, 0)
  const off = lintText(code, { path: 'a.jsx', jsx: false })
  assert.equal(off.length, 1)
  assert.match(off[0].message, /Parsing error/)
})

test('能自动修的规则就地修掉，没得修返回 null', () => {
  assert.equal(fixText('if (!!window.x) {}\n', { path: 'a.js' }), 'if (window.x) {}\n')
  assert.equal(fixText('const a = 1\n', { path: 'a.js' }), null)
})

test('.cjs 按 CommonJS 解析', () => {
  const items = lintText('const fs = require("fs")\nmodule.exports = fs\n', { path: 'a.cjs' })
  assert.deepEqual(items, [])
})
