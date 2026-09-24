/*
 * @Author: Himmeltala
 * @Date: 2026-11-15 18:16:53
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\tests\markdown.test.js
 * @Description: 
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { renderMarkdown } from '../src/utils/commons/markdown.js'

test('原始 HTML 一律转义', () => {
  const html = renderMarkdown('<script>alert(1)</script>')
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(!html.includes('<script>'))
})

test('表格与围栏代码块', () => {
  const html = renderMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |')
  assert.ok(html.includes('<table>'))
  const code = renderMarkdown('```js\nconst a = 1\n```')
  assert.ok(code.includes('<pre class="hljs">'))
  assert.ok(code.includes('hljs-keyword'))
})

test('不认识的代码块语言只转义，不抛错', () => {
  const html = renderMarkdown('```no-such-lang\n<a>\n```')
  assert.ok(html.includes('&lt;a&gt;'))
})

test('外链新开窗口，相对链接不加 target', () => {
  const out = renderMarkdown('[x](https://example.com) [y](./a.md)')
  assert.ok(out.includes('target="_blank"'))
  assert.equal((out.match(/target="_blank"/g) || []).length, 1)
})

test('空内容渲染成空串', () => {
  assert.equal(renderMarkdown(''), '')
})

test('mermaid 代码块留占位节点并转义源码', () => {
  const html = renderMarkdown('```mermaid\ngraph TD; A-->B\n```')
  assert.ok(html.includes('<pre class="mermaid">'))
  assert.ok(html.includes('graph TD'))
  const unsafe = renderMarkdown('```mermaid\n<script>x</script>\n```')
  assert.ok(!unsafe.includes('<script>'))
  assert.ok(unsafe.includes('&lt;script&gt;'))
})
