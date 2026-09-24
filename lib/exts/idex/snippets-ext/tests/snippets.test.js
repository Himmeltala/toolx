/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 18:55:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 18:55:00
 * @FilePath: \lib\exts\idex\snippets-ext\tests\snippets.test.js
 * @Description: 片段补全：按后缀挑语言、开关停用与 Vue 附带 JS 片段。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import extension from '../src/index.js'

const provide = extension.contributes['editor.completions'][0]

function ctx(path, settings = {}) {
  return {
    path,
    settings: { get: (key) => settings[key] },
  }
}

function labels(path, settings) {
  return provide(ctx(path, settings)).map((item) => item.label)
}

test('按后缀给对应语言的片段', () => {
  assert.ok(labels('a.js').includes('log'))
  assert.ok(labels('a.py').includes('def'))
  assert.ok(labels('a.java').includes('main'))
  assert.ok(labels('a.sh').includes('func'))
  assert.ok(labels('a.md').includes('table'))
  assert.deepEqual(labels('a.txt'), [])
})

test('Vue 同时带 Vue 与 JS 片段', () => {
  const found = labels('a.vue')
  assert.ok(found.includes('tpl'))
  assert.ok(found.includes('log'))
})

test('关掉某语言就不再给片段', () => {
  assert.deepEqual(labels('a.py', { py: false }), [])
  assert.ok(labels('a.js', { js: false }).length === 0)
})

test('片段项带插入文本与说明', () => {
  const [item] = provide(ctx('a.js'))
  assert.equal(typeof item.insertText, 'string')
  assert.equal(item.detail, '片段')
  assert.ok(item.insertText.length > 0)
})
