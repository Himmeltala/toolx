/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\tests\layoutPlugins.test.js
 * @Description: 内置布局插件声明与布局贡献的回归。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import workbench from '../../../lib/exts/idex/workbench-layout-ext/src/index.js'
import focus from '../../../lib/exts/idex/focus-layout-ext/src/index.js'
import bottomDock from '../../../lib/exts/idex/bottom-dock-layout-ext/src/index.js'
import drawer from '../../../lib/exts/idex/drawer-layout-ext/src/index.js'
import leftDock from '../../../lib/exts/idex/left-dock-layout-ext/src/index.js'
import floatingDock from '../../../lib/exts/idex/floating-dock-layout-ext/src/index.js'

const PLUGINS = [workbench, focus, bottomDock, drawer, leftDock, floatingDock]

test('布局插件各贡献一套布局且声明合法', () => {
  for (const plugin of PLUGINS) {
    assert.equal(plugin.apiVersion, 3)
    assert.ok(plugin.id)
    const layouts = plugin.contributes['ui.layouts']
    assert.ok(Array.isArray(layouts))
    assert.equal(layouts.length, 1)
    assert.ok(layouts[0].id)
    assert.ok(layouts[0].title)
    assert.equal(typeof layouts[0].load, 'function')
  }
})

test('布局插件 id 与布局 id 互不重复', () => {
  const pluginIds = PLUGINS.map((plugin) => plugin.id)
  const layoutIds = PLUGINS.map((plugin) => plugin.contributes['ui.layouts'][0].id)
  assert.equal(new Set(pluginIds).size, pluginIds.length)
  assert.equal(new Set(layoutIds).size, layoutIds.length)
})
