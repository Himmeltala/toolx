/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 23:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\fileIcons.test.js
 * @Description: 扩展图标表优先，未命中回落共享库。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { iconResolver, themedIconSets } from '../src/features/extensions/lib/fileIcons.js'
import { fileIcon } from '../../../lib/web-shared/src/utils/commons/fileIcons.js'
import iconsExt from '../../../lib/exts/idex/icons-ext/src/index.js'

test('扩展图标表按名字与扩展名命中', () => {
  const icon = iconResolver([
    {
      names: { 'package.json': { icon: 'mdi-npm', color: '#cb3837' } },
      extensions: { ts: { icon: 'mdi-language-typescript', color: '#3178c6' } },
      default: { icon: 'mdi-file', color: '' },
    },
  ], fileIcon)
  assert.equal(icon('package.json').icon, 'mdi-npm')
  assert.equal(icon('src/a.ts').icon, 'mdi-language-typescript')
  assert.equal(icon('a.unknown').icon, 'mdi-file')
})

test('图标扩展同时管文件与目录', () => {
  const icon = iconResolver(iconsExt.contributes['ui.fileIcons'], fileIcon)
  assert.equal(icon('src/a.ts').icon, 'mdi-language-typescript')
  assert.equal(icon('package.json').icon, 'mdi-npm')
  assert.equal(icon('src', { dir: true, open: false }).icon, 'mdi-folder-outline')
  assert.equal(icon('src', { dir: true, open: true }).icon, 'mdi-folder-open-outline')
  assert.equal(icon('tests', { dir: true, open: false }).icon, 'mdi-folder-check-outline')
  assert.equal(icon('node_modules', { dir: true, open: true }).icon, 'mdi-folder-multiple')
  // 语言文件与工程文件名也认。
  assert.equal(icon('main.go').icon, 'mdi-language-go')
  assert.equal(icon('main.rs').icon, 'mdi-language-rust')
  assert.equal(icon('docker-compose.yml').icon, 'mdi-docker')
  assert.equal(icon('go.mod').icon, 'mdi-language-go')
  assert.equal(icon('docker', { dir: true, open: true }).icon, 'mdi-docker')
})

test('目录按展开状态取扩展给的 folders', () => {
  const icon = iconResolver([
    { folders: { closed: { icon: 'mdi-folder', color: '#888' }, open: { icon: 'mdi-folder-open' } } },
  ], fileIcon)
  assert.deepEqual(icon('src', { dir: true, open: false }), { icon: 'mdi-folder', color: '#888' })
  assert.equal(icon('src', { dir: true, open: true }).icon, 'mdi-folder-open')
  assert.deepEqual(icon('a.ts', { dir: false }), fileIcon('a.ts'))
})

test('目录名特判优先于通用目录图标，可固定也可分展开收起', () => {
  const icon = iconResolver([
    {
      folders: {
        closed: { icon: 'mdi-folder-outline' },
        open: { icon: 'mdi-folder-open-outline' },
        names: {
          tests: { closed: { icon: 'mdi-folder-check-outline' }, open: { icon: 'mdi-folder-check' } },
          '.git': { icon: 'mdi-git' },
        },
      },
    },
  ], fileIcon)
  assert.equal(icon('tests', { dir: true, open: false }).icon, 'mdi-folder-check-outline')
  assert.equal(icon('tests', { dir: true, open: true }).icon, 'mdi-folder-check')
  assert.equal(icon('.git', { dir: true, open: true }).icon, 'mdi-git')
  assert.equal(icon('other', { dir: true, open: true }).icon, 'mdi-folder-open-outline')
})

test('自定义解析函数拿得到目录与展开状态', () => {
  const seen = []
  const icon = iconResolver([
    { resolve: (name, state) => (seen.push([name, state]), { icon: state.dir ? 'folder-x' : 'file-x' }) },
  ], fileIcon)
  assert.equal(icon('src', { dir: true, open: true }).icon, 'folder-x')
  assert.deepEqual(seen[0], ['src', { dir: true, open: true }])
})

test('图标主题只取选中的扩展，选中的没启用就退回全部', () => {
  const entries = [
    { extension: { id: 'icons' }, value: { folders: { closed: { icon: 'icons-closed' } } } },
    { extension: { id: 'material' }, value: { folders: { closed: { icon: 'material-closed' } } } },
  ]
  assert.deepEqual(themedIconSets(entries, 'material'), [entries[1].value])
  assert.deepEqual(themedIconSets(entries, 'gone'), entries.map((item) => item.value))
  assert.deepEqual(themedIconSets([], 'icons'), [])
})

test('扩展没给目录图标时返回空，由树回落内置文件夹图标', () => {
  const icon = iconResolver([], fileIcon)
  assert.equal(icon('src', { dir: true, open: true }), null)
})

test('没给扩展图标表时文件回落共享库', () => {
  const icon = iconResolver([], fileIcon)
  assert.deepEqual(icon('a.ts'), fileIcon('a.ts'))
})
