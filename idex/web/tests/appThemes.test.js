/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \idex\web\tests\appThemes.test.js
 * @Description: 界面主题接管编辑器配色的测试。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultHighlightStyle } from '@codemirror/language'
import { editorThemeExtensions, minimapHighlight } from '../src/features/editor/core/themes.js'
import githubTheme from '../../../lib/exts/idex/github-theme-ext/src/index.js'
import oneTheme from '../../../lib/exts/idex/one-theme-ext/src/index.js'
import catppuccinTheme from '../../../lib/exts/idex/catppuccin-theme-ext/src/index.js'
import tokyoNightTheme from '../../../lib/exts/idex/tokyo-night-theme-ext/src/index.js'

const THEME_PLUGINS = [githubTheme, oneTheme, catppuccinTheme, tokyoNightTheme]
const THEMES = THEME_PLUGINS.flatMap((plugin) => plugin.contributes['ui.themes'])

test('一个主题插件只贡献一套界面主题', () => {
  for (const plugin of THEME_PLUGINS) {
    assert.equal(plugin.contributes['ui.themes'].length, 1)
  }
  assert.deepEqual(THEMES.map((item) => item.id), ['github', 'one', 'catppuccin', 'tokyo-night'])
})

test('整套界面主题同时提供白昼与黑夜两套变体', () => {
  for (const item of THEMES) {
    assert.ok(item.title)
    for (const variant of [item.light, item.dark]) {
      assert.ok(variant.colors)
      assert.equal(typeof variant.editor.build, 'function')
      assert.ok(variant.editor.highlight)
    }
  }
})

test('主题插件直接提供编辑器配色与语法高亮', () => {
  for (const theme of THEMES) {
    for (const variant of [theme.light, theme.dark]) {
      assert.ok(editorThemeExtensions(variant.editor).length > 0)
      assert.equal(minimapHighlight(variant.editor), variant.editor.highlight)
    }
  }
})

test('没有主题插件配色时编辑器跟随界面', () => {
  assert.ok(editorThemeExtensions(null).length > 0)
  assert.equal(minimapHighlight(null), defaultHighlightStyle)
})
