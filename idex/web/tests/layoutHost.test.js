/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\tests\layoutHost.test.js
 * @Description: 布局贡献点校验与选中回落规则的回归。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_LAYOUT_ID, selectLayout } from '../src/features/shell/lib/layouts.js'
import { sanitizeExtension } from '../src/features/extensions/lib/validate.js'

const load = async () => ({})

test('布局贡献要求 id、标题与加载器，每个插件只留一套', () => {
  const { extension, warnings } = sanitizeExtension({
    id: 'layout-demo',
    contributes: {
      'ui.layouts': [
        { id: 'ok', title: '好布局', load },
        { id: 'no-title', load },
        { id: 'no-load', title: '缺加载器' },
        { id: 'ok2', title: '第二套', load },
      ],
    },
  })
  assert.equal(extension.contributes['ui.layouts'].length, 1)
  assert.equal(extension.contributes['ui.layouts'][0].id, 'ok')
  assert.equal(warnings.length, 3)
})

test('选中布局不可用时回落内置布局', () => {
  const contributions = [
    { extension: { id: 'ext-a' }, value: { id: 'a-layout', title: 'A 布局', load } },
  ]
  assert.equal(selectLayout(contributions, 'a-layout').extension.id, 'ext-a')
  assert.equal(selectLayout(contributions, DEFAULT_LAYOUT_ID), null)
  assert.equal(selectLayout(contributions, ''), null)
  assert.equal(selectLayout(contributions, 'missing'), null)
  assert.equal(selectLayout([{ extension: { id: 'bad' }, value: { id: 'bad' } }], 'bad'), null)
})
