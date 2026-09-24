/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \idex\web\tests\filePaneRegistry.test.js
 * @Description: idex 文件视图分派：扩展处理器优先，未匹配的文本回落源码。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultModeOf,
  handlerOf,
  modesOf,
  resolveMode,
  usesEditorSlot,
  viewForOpen,
  viewLoadFailure,
} from '../src/features/editor/file-pane/registry.js'

const markdown = {
  id: 'markdown',
  extensions: ['md'],
  defaultMode: 'split',
  modes: [
    { id: 'source', title: '源码', load: async () => ({}) },
    { id: 'render', title: '视图', load: async () => ({}) },
    { id: 'split', title: '双栏', load: async () => ({}) },
  ],
}

test('扩展处理器优先并保留自己的视图列表', () => {
  assert.equal(handlerOf('README.md', [markdown]).id, 'markdown')
  assert.equal(defaultModeOf('README.md', [markdown]), 'split')
  assert.deepEqual(modesOf('README.md', [markdown]).map((mode) => mode.id), ['source', 'render', 'split'])
})

test('没有插件接管时 Markdown 只按源码打开', () => {
  assert.equal(handlerOf('README.md', []).id, 'code')
  assert.deepEqual(modesOf('README.md', []).map((mode) => mode.id), ['source'])
  assert.equal(handlerOf('README.md', null).id, 'code')
})

test('代码与纯文本都走内置源码视图', () => {
  assert.equal(handlerOf('a.ts', []).id, 'code')
  assert.equal(handlerOf('a.txt', []).id, 'plain')
  assert.equal(handlerOf('Makefile', []).id, 'plain')
})

test('test 函数也能匹配扩展处理器', () => {
  const special = {
    id: 'special',
    test: (path) => path.endsWith('SPECIAL'),
    modes: [{ id: 'source', title: '源码', load: async () => ({}) }],
  }
  assert.equal(handlerOf('docs/SPECIAL', [special]).id, 'special')
  assert.equal(handlerOf('docs/other', [special]).id, 'plain')
})

test('坏处理器跳过，不影响后面的匹配', () => {
  const broken = { id: 'broken', extensions: ['md'] }
  assert.equal(handlerOf('README.md', [broken, markdown]).id, 'markdown')
})

test('只有内置源码视图允许编辑器插槽接管', () => {
  assert.equal(usesEditorSlot('a.ts', true, []), true)
  assert.equal(usesEditorSlot('a.txt', true, []), true)
  assert.equal(usesEditorSlot('README.md', true, [markdown]), false)
  assert.equal(usesEditorSlot('a.ts', false, []), false)
})

test('视图回退与跳行规则', () => {
  assert.equal(resolveMode('render', modesOf('README.md', [markdown])), 'render')
  assert.equal(resolveMode('render', modesOf('a.ts', [])), 'source')
  assert.equal(viewForOpen('render', 12), 'source')
  assert.equal(viewForOpen('render', 12, modesOf('README.md', [markdown])), 'source')
  assert.equal(viewForOpen('render', 12, [{ id: 'render' }]), 'render')
  assert.equal(viewForOpen('render', 0), 'render')
  assert.equal(viewForOpen('split', 12), 'split')
  assert.equal(viewLoadFailure(new Error('分块没了')).mode, 'source')
})
