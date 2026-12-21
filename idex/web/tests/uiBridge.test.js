/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 01:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 01:30:00
 * @FilePath: \idex\web\tests\uiBridge.test.js
 * @Description: 插件界面桥接：主题快照、变更订阅与样式注入的清理约定。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createUiBridge } from '../src/features/extensions/lib/ui.js'

function fakeTheme() {
  const current = ref({ dark: false, colors: { primary: '#111111' } })
  const name = ref('light')
  return { current, global: { name }, name }
}

test('主题快照带深浅色、主题名与调色板', () => {
  const fake = fakeTheme()
  const ui = createUiBridge(fake)
  assert.deepEqual(ui.theme.current(), {
    dark: false,
    name: 'light',
    colors: { primary: '#111111' },
  })
})

test('换主题时回调拿到新快照，退订后不再触发', () => {
  const fake = fakeTheme()
  const ui = createUiBridge(fake)
  const seen = []
  const off = ui.theme.onChange((state) => seen.push(state))

  fake.current.value = { dark: true, colors: { primary: '#222222' } }
  fake.name.value = 'dark'
  assert.equal(seen.length, 2)
  assert.equal(seen[seen.length - 1].dark, true)
  assert.equal(seen[seen.length - 1].name, 'dark')

  off()
  fake.name.value = 'light'
  assert.equal(seen.length, 2)
})

test('主题可切换与指定模式，优先走记忆回调', () => {
  const fake = fakeTheme()
  const calls = []
  const ui = createUiBridge(fake, { setTheme: (name) => calls.push(name) })
  ui.theme.toggle()
  assert.deepEqual(calls, ['dark'])
  fake.current.value = { dark: true, colors: {} }
  ui.theme.toggle()
  ui.theme.set('light')
  ui.theme.set('bad')
  assert.deepEqual(calls, ['dark', 'light', 'light'])

  const plain = fakeTheme()
  const direct = createUiBridge(plain)
  direct.theme.set('dark')
  assert.equal(plain.name.value, 'dark')
})

test('没有 DOM 时注入样式返回空清理函数', () => {
  const ui = createUiBridge(fakeTheme())
  const dispose = ui.injectStyle('body {}')
  assert.equal(typeof dispose, 'function')
  dispose()
})

test('弹层层级给三层常量', () => {
  const ui = createUiBridge(fakeTheme())
  assert.deepEqual(ui.zIndex, { dock: 3090, menu: 3200, dialog: 3300 })
})
