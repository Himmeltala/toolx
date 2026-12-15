/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 01:55:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\useBrowseEditors.test.js
 * @Description: 浏览页页签、草稿与编辑器实例的配合。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { useBrowseEditors } from '../src/features/browse/composables/useBrowseEditors.js'

function fakeEditor(path) {
  return {
    path,
    text: '磁盘内容',
    dirty: false,
    restored: '',
    leave: true,
    async open(name, line) {
      this.path = name
      this.text = '磁盘内容'
      this.line = line || 0
      return true
    },
    async restore(text) {
      this.restored = text
      this.text = text
      this.dirty = true
    },
    async confirmLeave() {
      return this.leave
    },
    locate(line) {
      this.located = line
    },
    async reload() {},
  }
}

function setup() {
  const editors = useBrowseEditors({ kept: null, refreshDiagnostics: () => {} })
  return { ...editors, editorsReady: true }
}

test('打开文件建页签并切换过去，重复打开不重复建', async () => {
  const view = setup()
  const editor = fakeEditor('')
  view.setEditor('a.js', editor)
  await view.show({ path: 'a.js', name: 'a.js', type: 'file', size: 10 })
  await nextTick()
  assert.equal(view.tabs.value.length, 1)
  assert.equal(view.activePath.value, 'a.js')
  assert.equal(view.activeTab.value.path, 'a.js')

  await view.show({ path: 'a.js', name: 'a.js', type: 'file', size: 20 })
  assert.equal(view.tabs.value.length, 1)
  assert.equal(view.tabs.value[0].size, 20)
})

test('已打开的文件跳行直接定位，不重读也不问草稿', async () => {
  const view = setup()
  const editor = fakeEditor('a.js')
  editor.dirty = true
  let asked = 0
  editor.confirmLeave = async () => {
    asked += 1
    return true
  }
  let opened = 0
  const open = editor.open.bind(editor)
  editor.open = async (name, line) => {
    opened += 1
    return open(name, line)
  }
  view.setEditor('a.js', editor)
  await view.show({ path: 'a.js', name: 'a.js', type: 'file' }, 12)
  assert.equal(editor.located, 12)
  assert.equal(asked, 0)
  assert.equal(opened, 0)
  assert.equal(editor.dirty, true)
})

test('跳转前报一次当前位置，定位回来时不报', async () => {
  const seen = []
  const view = useBrowseEditors({
    kept: null,
    refreshDiagnostics: () => {},
    onNavigate: (pos) => seen.push(pos),
    position: () => ({ path: 'a.js', line: 3, column: 1 }),
  })
  await view.show({ path: 'b.js', name: 'b.js', type: 'file' }, 5)
  assert.deepEqual(seen, [{ path: 'a.js', line: 3, column: 1 }])

  await view.show({ path: 'a.js', name: 'a.js', type: 'file' }, 3, { record: false })
  assert.equal(seen.length, 1)
})

test('草稿取出来再放回去，未保存标记跟着回来', async () => {
  const view = setup()
  const editor = fakeEditor('a.js')
  view.setEditor('a.js', editor)
  await view.show({ path: 'a.js', name: 'a.js', type: 'file' })
  editor.text = '改了一半'
  editor.dirty = true
  view.takeDrafts()
  assert.equal(view.drafts.get('a.js'), '改了一半')

  const fresh = fakeEditor('a.js')
  view.setEditor('a.js', fresh)
  view.restoreDraft('a.js', fresh)
  assert.equal(fresh.restored, '改了一半')
  assert.equal(view.tabs.value[0].dirty, true)
})

test('视图位置按文件保存，重新挂载打开时还原', async () => {
  const kept = {
    tabs: [{ path: 'a.js', name: 'a.js', type: 'file' }],
    active: 'a.js',
    drafts: new Map(),
    views: { 'a.js': { top: 120, left: 0, anchor: 3, head: 3 } },
  }
  const view = useBrowseEditors({ kept, refreshDiagnostics: () => {} })
  const editor = fakeEditor('')
  editor.open = async function (name, _line, _column, state) {
    this.path = name
    this.viewState = state
    return true
  }
  editor.getViewState = () => ({ top: 240, left: 0, anchor: 8, head: 8 })
  view.setEditor('a.js', editor)
  await view.show(kept.tabs[0], 0, { record: false })
  assert.deepEqual(editor.viewState, kept.views['a.js'])
  assert.deepEqual(view.takeViews(), {
    'a.js': { top: 240, left: 0, anchor: 8, head: 8 },
  })
})

test('有未保存草稿时关页签先问，取消就留下', async () => {
  const view = setup()
  const editor = fakeEditor('a.js')
  editor.dirty = true
  editor.leave = false
  view.setEditor('a.js', editor)
  await view.show({ path: 'a.js', name: 'a.js', type: 'file' })
  await view.closeTab(view.tabs.value[0])
  assert.equal(view.tabs.value.length, 1)

  editor.leave = true
  await view.closeTab(view.tabs.value[0])
  assert.equal(view.tabs.value.length, 0)
  assert.equal(view.activePath.value, '')
})
