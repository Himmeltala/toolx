/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 19:50:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:50:00
 * @FilePath: \idex\web\tests\extensionValidate.test.js
 * @Description: 插件声明校验与宿主生命周期。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeExtension } from '../src/features/extensions/lib/validate.js'
import { EXTENSION_API, createExtensionHost } from '../src/features/extensions/lib/host.js'

test('坏贡献项被剔掉并留下告警，好条目保留', () => {
  const { extension, warnings } = sanitizeExtension({
    id: 'demo',
    contributes: {
      'editor.menus': [
        { id: 'ok', label: '好', run: () => {} },
        { id: 'no-run', label: '缺执行' },
        null,
      ],
      'editor.formatters': [{ id: 'f', format: () => 'x', extensions: ['js'] }],
      'dock.views': [{ id: 'v', title: '视图', load: () => ({}) }, { id: 'bad' }],
      'custom.point': 'anything',
    },
  })
  assert.equal(extension.contributes['editor.menus'].length, 1)
  assert.equal(extension.contributes['editor.formatters'].length, 1)
  assert.equal(extension.contributes['dock.views'].length, 1)
  assert.equal(extension.contributes['custom.point'], 'anything')
  assert.equal(warnings.length, 3)
})

test('设置了坏行也剔掉', () => {
  const { extension, warnings } = sanitizeExtension({
    id: 'demo',
    settings: { schema: [{ key: 'ok', type: 'bool', default: true }, { key: 'bad', type: 'nope' }] },
  })
  assert.equal(extension.settings.schema.length, 1)
  assert.equal(warnings.length, 1)
})

test('命令、快捷键、提供者与权限也校验', () => {
  const { extension, warnings } = sanitizeExtension({
    id: 'demo',
    permissions: ['files', '', 3],
    contributes: {
      commands: [{ id: 'ok', label: '命令', run: () => {} }, { id: 'bad', label: '缺命令' }],
      keybindings: [{ command: 'ok', key: 'Ctrl+K' }, { command: 'x', key: '' }],
      'editor.completions': [() => [], 42],
      'editor.hovers': [{ provide: () => 'x' }],
    },
  })
  assert.equal(extension.permissions.length, 1)
  assert.equal(extension.contributes.commands.length, 1)
  assert.equal(extension.contributes.keybindings.length, 1)
  assert.equal(extension.contributes['editor.completions'].length, 1)
  assert.equal(extension.contributes['editor.hovers'].length, 1)
  assert.equal(warnings.length, 3)
})

test('apiVersion 缺失或不同都不登记', () => {
  const host = createExtensionHost([], { settingsFor: () => ({ get: () => undefined }) })
  host.setExtensions([{ id: 'none' }, { id: 'old', apiVersion: EXTENSION_API - 1 }])
  assert.deepEqual(host.extensions, [])
})

test('setExtensions 启动插件，替换清单前先清理', () => {
  const events = []
  const extension = {
    id: 'life',
    apiVersion: EXTENSION_API,
    activate: () => {
      events.push('on')
      return () => events.push('off')
    },
  }
  const host = createExtensionHost([], { settingsFor: () => ({ get: () => undefined }) })
  host.setExtensions([extension])
  // 宿主能力接上后才跑 activate。
  host.reactivate()
  assert.deepEqual(events, ['on'])
  host.setExtensions([])
  assert.deepEqual(events, ['on', 'off'])
  assert.deepEqual(host.extensions, [])
})

test('setEnabled 控制启动与清理，卸载即清理', () => {
  const events = []
  const extension = {
    id: 'life',
    apiVersion: EXTENSION_API,
    activate: () => {
      events.push('on')
      return () => events.push('off')
    },
  }
  const host = createExtensionHost([], { settingsFor: () => ({ get: () => undefined }) })
  host.setExtensions([extension])
  // 宿主能力接上后才跑 activate。
  host.reactivate()
  assert.deepEqual(events, ['on'])
  host.setEnabled([])
  assert.deepEqual(events, ['on', 'off'])
  host.setEnabled(['life'])
  assert.deepEqual(events, ['on', 'off', 'on'])
})

test('可编辑文件处理器要求匹配条件、含源码模式且模式 id 合法', () => {
  const load = async () => ({})
  const { extension, warnings } = sanitizeExtension({
    id: 'demo',
    contributes: {
      'editor.fileHandlers': [
        {
          id: 'md',
          extensions: ['md'],
          modes: [{ id: 'source', title: '源码', load }],
        },
        {
          id: 'by-test',
          test: (path) => path.endsWith('.note'),
          defaultMode: 'render',
          modes: [
            { id: 'source', title: '源码', load },
            { id: 'render', title: '视图', load },
          ],
        },
        { id: 'no-match', modes: [{ id: 'source', title: '源码', load }] },
        { id: 'no-modes', extensions: ['x'] },
        { id: 'mode-no-load', extensions: ['y'], modes: [{ id: 'source', title: '源码' }] },
        { id: 'no-source', extensions: ['z'], modes: [{ id: 'render', title: '视图', load }] },
        {
          id: 'dup-ids',
          extensions: ['d'],
          modes: [
            { id: 'source', title: '源码', load },
            { id: 'source', title: '再来一份', load },
          ],
        },
        {
          id: 'bad-default',
          extensions: ['b'],
          defaultMode: 'render',
          modes: [{ id: 'source', title: '源码', load }],
        },
      ],
    },
  })
  assert.equal(extension.contributes['editor.fileHandlers'].length, 2)
  assert.equal(warnings.length, 6)
})

test('状态栏条目也校验', () => {
  const { extension, warnings } = sanitizeExtension({
    id: 'demo',
    contributes: {
      'statusbar.items': [
        { id: 'ok', text: '示例', run: () => {} },
        { id: 'dynamic', text: () => '实时', run: () => {} },
        { id: 'custom', component: { load: async () => ({}) }, run: () => {} },
        { id: 'no-run', text: '缺命令' },
      ],
    },
  })
  assert.equal(extension.contributes['statusbar.items'].length, 3)
  assert.equal(warnings.length, 1)
})

test('顶栏条目校验 id、加载器与排序', () => {
  const { extension, warnings } = sanitizeExtension({
    id: 'demo',
    contributes: {
      'header.items': [
        { id: 'ok', order: 2, load: async () => ({}) },
        { id: 'no-order', load: async () => ({}) },
        { id: 'no-load' },
        { id: 'bad-order', order: 'x', load: async () => ({}) },
      ],
    },
  })
  assert.equal(extension.contributes['header.items'].length, 2)
  assert.equal(warnings.length, 2)
})

test('界面主题要求白昼与黑夜两套合法变体', () => {
  const { extension, warnings } = sanitizeExtension({
    id: 'theme-demo',
    contributes: {
      'ui.themes': [
        {
          id: 'ok',
          title: '好主题',
          light: {
            colors: { primary: '#111111' },
            vars: { '--x': '1' },
            css: '.a{}',
            editor: { build: () => [] },
          },
          dark: {
            colors: { primary: '#222222' },
            variables: { 'high-emphasis-opacity': 1 },
            css: '.b{}',
          },
        },
        { id: 'no-dark', title: '缺黑夜', light: {} },
        { id: 'bad-color', title: '坏颜色', light: { colors: { primary: 3 } }, dark: {} },
        { id: 'bad-css', title: '坏样式', light: { css: 1 }, dark: {} },
        { id: 'bad-editor', title: '坏编辑器外观', light: { editor: 'e1' }, dark: {} },
      ],
    },
  })
  assert.equal(extension.contributes['ui.themes'].length, 1)
  assert.equal(extension.contributes['ui.themes'][0].id, 'ok')
  assert.equal(warnings.length, 4)
})

test('一个插件只保留一套界面主题', () => {
  const theme = (id) => ({ id, title: id, light: {}, dark: {} })
  const { extension, warnings } = sanitizeExtension({
    id: 'multi-theme',
    contributes: { 'ui.themes': [theme('a'), theme('b')] },
  })
  assert.equal(extension.contributes['ui.themes'].length, 1)
  assert.equal(extension.contributes['ui.themes'][0].id, 'a')
  assert.equal(warnings.length, 1)
})

test('工作区页签校验 id、标题、加载器与排序', () => {
  const load = async () => ({})
  const { extension, warnings } = sanitizeExtension({
    id: 'tab-demo',
    contributes: {
      'workspace.tabs': [
        { id: 'ok', title: '示例', icon: 'mdi-star', order: 60, available: () => true, load },
        { id: 'plain', title: '无排序', load },
        { id: 'bad-order', title: '坏排序', order: 'x', load },
        { id: 'no-load', title: '缺加载器' },
      ],
    },
  })
  assert.equal(extension.contributes['workspace.tabs'].length, 2)
  assert.equal(warnings.length, 2)
})

test('activate 抛错不影响其他插件登记', () => {
  const host = createExtensionHost([], { settingsFor: () => ({ get: () => undefined }) })
  host.setExtensions([
    { id: 'boom', apiVersion: EXTENSION_API, activate: () => { throw new Error('boom') } },
    { id: 'ok', apiVersion: EXTENSION_API, contributes: { 'x.y': [{ v: 1 }] } },
  ])
  assert.deepEqual(host.extensions.map((item) => item.id), ['boom', 'ok'])
  assert.deepEqual(host.point('x.y'), [{ v: 1 }])
})
