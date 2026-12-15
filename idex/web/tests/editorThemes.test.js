/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\editorThemes.test.js
 * @Description: 编辑器主题与插件的测试。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { editorThemeExtensions, editorThemeOf, editorThemes } from '../src/features/editor/core/themes.js'
import { registerThemes } from '../src/features/editor/core/themeRegistry.js'
import themesExt from '../../../lib/exts/idex/themes-ext/src/index.js'

registerThemes(themesExt.contributes['editor.themes'])

test('主题表包含六套预设', () => {
  assert.deepEqual(
    editorThemes().map((item) => item.id),
    ['auto', 'github-light', 'github-dark', 'one-light', 'one-dark', 'dracula'],
  )
})

test('整套界面主题同时提供白昼与黑夜两套变体', () => {
  const themes = themesExt.contributes['ui.themes']
  assert.deepEqual(themes.map((item) => item.id), ['github', 'one'])
  for (const item of themes) {
    assert.ok(item.title)
    assert.ok(item.light && item.light.colors && item.light.editor)
    assert.ok(item.dark && item.dark.colors && item.dark.editor)
    const editorIds = themesExt.contributes['editor.themes'].map((theme) => theme.id)
    assert.ok(editorIds.includes(item.light.editor), item.light.editor)
    assert.ok(editorIds.includes(item.dark.editor), item.dark.editor)
  }
})

test('未知主题回落跟随界面', () => {
  assert.equal(editorThemeOf('no-such-theme').id, 'auto')
})

test('每套主题都有插件', () => {
  for (const item of editorThemes()) {
    assert.ok(editorThemeExtensions(item.id).length > 0, item.id)
  }
})
