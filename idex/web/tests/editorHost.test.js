/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 15:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:50:00
 * @FilePath: \idex\web\tests\editorHost.test.js
 * @Description: 插件宿主与编辑器适配：贡献点、安装清单、菜单与格式化器。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EXTENSION_API, createExtensionHost } from '../src/features/extensions/lib/host.js'
import { createEditorApi } from '../src/features/extensions/lib/editor.js'
import { createCommandApi } from '../src/features/extensions/lib/commands.js'
import { onEvent } from '../src/features/extensions/lib/events.js'

function fakeExtension() {
  return {
    id: 'demo',
    apiVersion: EXTENSION_API,
    contributes: {
      'editor.menus': [
        { id: 'always', label: '总是', icon: 'mdi-x', run: () => 'ran' },
        { id: 'word', label: '有词', when: (ctx) => !!ctx.word, run: () => 'word' },
        { id: 'off', label: '禁用', disabled: () => true, run: () => 'off' },
      ],
      'editor.formatters': [
        {
          id: 'js',
          extensions: ['js'],
          format: (ctx) => (ctx.text === 'bad' ? 'good' : null),
        },
      ],
      'dock.views': [{ id: 'demo-view', title: '示例' }],
      'editor.saveHooks': [
        {
          id: 'js',
          extensions: ['js'],
          beforeSave: (ctx) => `${ctx.text}!`,
          afterSave: (ctx) => ctx.services.events.emit('ext.demo.saved', ctx.path),
        },
      ],
      'editor.decorations': [
        () => ({ lines: [{ line: 1, class: 'demo-line' }], gutter: [{ line: 1, text: '★' }] }),
      ],
      'explorer.menus': [
        {
          id: 'js-only',
          label: '只给 JS',
          icon: 'mdi-x',
          extensions: ['js'],
          run: (ctx) => ctx.path,
        },
        {
          id: 'dirs',
          label: '只给目录',
          when: (ctx) => ctx.isDir,
          run: (ctx) => ctx.selected.length,
        },
      ],
    },
  }
}

function setup(extensions, options = {}) {
  const host = createExtensionHost(extensions, {
    settingsFor: (extension) => ({ get: (key) => `${extension.id}:${key}` }),
    ...options,
  })
  return { host, editor: createEditorApi(host) }
}

test('贡献点按名字取，别处也能用', () => {
  const { host } = setup([fakeExtension()])
  assert.deepEqual(host.point('dock.views').map((item) => item.id), ['demo-view'])
  assert.deepEqual(host.point('nothing'), [])
})

test('菜单项按 when 过滤，action 带插件前缀', () => {
  const { editor } = setup([fakeExtension()])
  const items = editor.menuItems({ path: 'a.js', word: '' })
  assert.deepEqual(items.map((item) => item.action), ['ext.demo.always', 'ext.demo.off'])
  assert.equal(items[1].disabled, true)

  const withWord = editor.menuItems({ path: 'a.js', word: 'abc' })
  assert.deepEqual(withWord.map((item) => item.action), [
    'ext.demo.always',
    'ext.demo.word',
    'ext.demo.off',
  ])
})

test('插件菜单项的执行函数带上上下文与设置', () => {
  const ext = fakeExtension()
  ext.contributes['editor.menus'] = [{ id: 'run', label: '跑', run: (ctx) => ctx.settings.get('demoFlag') }]
  const { editor } = setup([ext], { settingsFor: (item) => ({ get: (key) => `${item.id}:${key}` }) })
  const item = editor.menuItems({ path: 'a.js', word: 'abc' }).find((entry) => entry.action === 'ext.demo.run')
  assert.equal(item.run(), 'demo:demoFlag')
})

test('格式化器按后缀认领文件，跳过没接的再回退', async () => {
  const { editor } = setup([fakeExtension()])
  assert.equal(editor.formattersFor('a.js').length, 1)
  assert.equal(editor.formattersFor('a.ts').length, 0)

  assert.equal(await editor.format({ path: 'a.js', text: 'bad' }), 'good')
  assert.equal(await editor.format({ path: 'a.js', text: 'plain' }), null)
  assert.equal(await editor.format({ path: 'a.ts', text: 'bad' }), null)
})

test('安装清单只放行装了的插件', async () => {
  const { host, editor } = setup([fakeExtension()])
  assert.deepEqual(editor.menuItems({ path: 'a.js', word: 'abc' }, []), [])
  assert.equal(editor.formattersFor('a.js', []).length, 0)
  assert.equal(await editor.format({ path: 'a.js', text: 'bad', enabled: [] }), null)
  assert.equal(await editor.format({ path: 'a.js', text: 'bad', enabled: ['demo'] }), 'good')
  assert.equal(editor.menuItems({ path: 'a.js', word: 'abc' }, ['demo']).length, 3)
  assert.deepEqual(host.point('dock.views', []), [])
})

test('接口版本高于宿主的插件不参与', async () => {
  const ext = fakeExtension()
  ext.apiVersion = EXTENSION_API + 1
  const { host, editor } = setup([ext])
  assert.deepEqual(host.extensions, [])
  assert.deepEqual(editor.menuItems({ path: 'a.js', word: 'abc' }), [])
  assert.equal(await editor.format({ path: 'a.js', text: 'bad' }), null)
})

test('菜单项抛错只丢这一项，其余照常', () => {
  const bad = fakeExtension()
  bad.contributes['editor.menus'] = [
    { id: 'boom', label: '坏', when: () => { throw new Error('boom') }, run: () => {} },
    { id: 'ok', label: '好', run: () => 'ok' },
  ]
  const { editor } = setup([bad])
  const items = editor.menuItems({ path: 'a.js' })
  assert.deepEqual(items.map((item) => item.action), ['ext.demo.ok'])
})

test('命令与快捷键：列表带前缀，快捷键指向命令', () => {
  const ext = fakeExtension()
  ext.contributes.commands = [{ id: 'hello', label: '问候', run: (ctx) => ctx.wsId }]
  ext.contributes.keybindings = [{ command: 'hello', key: 'Ctrl+Alt+K' }]
  const { host } = setup([ext])
  const commands = createCommandApi(host)
  const list = commands.list(['demo'])
  assert.equal(list[0].id, 'ext.demo.hello')
  assert.equal(list[0].run({ wsId: 'w1' }), 'w1')

  const bindings = commands.keybindings(['demo'])
  assert.equal(bindings.length, 1)
  assert.equal(bindings[0].key, 'Ctrl+Alt+K')
  assert.equal(bindings[0].commandId, 'ext.demo.hello')
  assert.equal(commands.keybindings([]).length, 0)
})

test('补全、悬停、诊断提供者按顺序返回内容', async () => {
  const ext = fakeExtension()
  ext.contributes['editor.completions'] = [
    () => ({ items: [{ label: 'alpha' }] }),
    { provide: async () => [{ label: 'beta' }] },
  ]
  ext.contributes['editor.hovers'] = [() => '']
  ext.contributes['editor.diagnostics'] = [async () => [{ line: 0, severity: 'warning', message: '注意' }]]
  const { editor } = setup([ext])
  const items = await editor.completions({ path: 'a.js', text: '' }, ['demo'])
  assert.deepEqual(items.map((item) => item.label), ['alpha', 'beta'])
  assert.equal(await editor.hover({ path: 'a.js', text: '' }, ['demo']), '')
  const diags = await editor.diagnostics({ path: 'a.js', text: '' }, ['demo'])
  assert.equal(diags.length, 1)
  assert.equal(diags[0].message, '注意')
})

test('菜单项支持子菜单与提示', () => {
  const ext = fakeExtension()
  ext.contributes['editor.menus'] = [
    {
      id: 'more',
      label: '更多',
      hint: 'Alt+M',
      children: [{ id: 'child', label: '子项', run: () => 'child-run' }],
    },
  ]
  const { editor } = setup([ext])
  const [item] = editor.menuItems({ path: 'a.js' })
  assert.equal(item.hint, 'Alt+M')
  assert.equal(item.children[0].action, 'ext.demo.more.child')
  assert.equal(item.children[0].run(), 'child-run')
})

test('设置来源晚到也能 activate，真取值时才要来源', () => {
  const started = []
  const ext = {
    id: 'late',
    apiVersion: EXTENSION_API,
    activate: (ctx) => {
      started.push(typeof ctx.settings.get)
    },
  }
  const host = createExtensionHost([])
  host.setExtensions([ext])
  host.reactivate()
  assert.deepEqual(started, ['function'])
  assert.throws(() => host.settingsOf(ext), /插件设置还没接上/)
})

test('没有插件时菜单为空，格式化返回 null', async () => {
  const { editor } = setup([])
  assert.deepEqual(editor.menuItems({ path: 'a.js' }), [])
  assert.equal(await editor.format({ path: 'a.js', text: 'x' }), null)
})

test('保存钩子：保存前按顺序改写文本，保存后发事件', async () => {
  const { editor } = setup([fakeExtension()])
  const text = await editor.beforeSave({ path: 'a.js', text: 'x' }, ['demo'])
  assert.equal(text, 'x!')
  assert.equal(await editor.beforeSave({ path: 'a.ts', text: 'x' }, ['demo']), 'x')

  const seen = []
  const off = onEvent('ext.demo.saved', (path) => seen.push(path))
  editor.afterSave({ path: 'a.js' }, ['demo'])
  await Promise.resolve()
  off()
  assert.deepEqual(seen, ['a.js'])
})

test('编辑器装饰按插件合并三类', async () => {
  const { editor } = setup([fakeExtension()])
  const spec = await editor.decorations({ path: 'a.js', text: '' }, ['demo'])
  assert.deepEqual(spec.lines, [{ line: 1, class: 'demo-line' }])
  assert.deepEqual(spec.gutter, [{ line: 1, text: '★' }])
  assert.deepEqual(spec.marks, [])
})

test('资源管理器菜单按后缀与 when 过滤，run 拿到节点上下文', () => {
  const { editor } = setup([fakeExtension()])
  const js = editor.explorerMenuItems(
    { path: 'src/a.js', name: 'a.js', isDir: false, selected: [] },
    ['demo'],
  )
  assert.deepEqual(js.map((item) => item.label), ['只给 JS'])

  const ts = editor.explorerMenuItems(
    { path: 'src/a.ts', name: 'a.ts', isDir: false, selected: [] },
    ['demo'],
  )
  assert.deepEqual(ts, [])

  const dir = editor.explorerMenuItems(
    { path: 'src', name: 'src', isDir: true, selected: ['src', 'src/a.ts'] },
    ['demo'],
  )
  assert.deepEqual(dir.map((item) => item.label), ['只给目录'])
  assert.equal(dir[0].run(), 2)
})
