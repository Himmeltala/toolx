/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 15:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \lib\exts\idex\prettier-ext\tests\config.test.js
 * @Description: Prettier 配置查找：就近优先、YAML 与 package.json、JS 配置回退。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { findConfig } from '../src/config.js'
import { languageOf, languageExtensions } from '../src/languages.js'
import prettierExtension from '../src/index.js'

function reader(files) {
  return async (path) => {
    if (!(path in files)) throw new Error('not found')
    return { path, text: files[path] }
  }
}

test('就近的 .prettierrc 优先于上级', async () => {
  const readFile = reader({
    '.prettierrc': '{"semi": false}',
    'src/.prettierrc': '{"singleQuote": true}',
  })
  const found = await findConfig(readFile, 'src/a.js')
  assert.equal(found.path, 'src/.prettierrc')
  assert.deepEqual(found.config, { singleQuote: true })
})

test('没有扩展名的配置按 YAML 读', async () => {
  const readFile = reader({ '.prettierrc': 'singleQuote: true\nprintWidth: 100\n' })
  const found = await findConfig(readFile, 'a.js')
  assert.deepEqual(found.config, { singleQuote: true, printWidth: 100 })
})

test('package.json 的 prettier 字段也算配置', async () => {
  const readFile = reader({ 'package.json': '{"name":"demo","prettier":{"semi":false}}' })
  const found = await findConfig(readFile, 'src/a.js')
  assert.deepEqual(found.config, { semi: false })
  assert.equal(found.path, 'package.json')
})

test('坏配置跳过，继续向上找', async () => {
  const readFile = reader({ 'src/.prettierrc': '{oops', '.prettierrc.json': '{"semi":true}' })
  const found = await findConfig(readFile, 'src/a.js')
  assert.equal(found.path, '.prettierrc.json')
})

test('JS 配置标记为读不了，交回语言服务器', async () => {
  const readFile = reader({ '.prettierrc.js': 'module.exports = {}' })
  const found = await findConfig(readFile, 'a.js')
  assert.equal(found.config, null)
  assert.equal(found.jsConfig, true)
})

test('什么也没有时返回空配置', async () => {
  const found = await findConfig(reader({}), 'deep/dir/a.js')
  assert.equal(found.config, null)
  assert.equal(found.path, '')
})

test('语言表覆盖常见源码与配置文件', () => {
  assert.equal(languageOf('a.js').parser, 'babel')
  assert.equal(languageOf('a.tsx').parser, 'typescript')
  assert.equal(languageOf('a.json').parser, 'json')
  assert.equal(languageOf('style.scss').parser, 'scss')
  assert.equal(languageOf('README.md').parser, 'markdown')
  assert.equal(languageOf('a.yml').parser, 'yaml')
  assert.equal(languageOf('index.vue').parser, 'vue')
  assert.equal(languageOf('a.txt'), null)
  assert.ok(languageExtensions().includes('js'))
})

test('有配置时真的用 Prettier 格式化', async () => {
  const formatter = prettierExtension.contributes['editor.formatters'][0]
  const readFile = reader({ '.prettierrc': '{"semi": false}' })
  const out = await formatter.format({
    wsId: 'w',
    path: 'a.js',
    text: 'const a = 1;\n',
    readFile,
    settings: { get: () => undefined },
  })
  assert.equal(out, 'const a = 1\n')
})

test('关掉「有配置才启用」后，没配置也按默认值格式化', async () => {
  const formatter = prettierExtension.contributes['editor.formatters'][0]
  const out = await formatter.format({
    wsId: 'w3',
    path: 'a.js',
    text: 'const a=1',
    readFile: reader({}),
    settings: { get: (key) => (key === 'requireConfig' ? false : undefined) },
  })
  assert.equal(out, 'const a = 1;\n')
})

test('插件设置当兜底，工作区配置文件优先', async () => {
  const formatter = prettierExtension.contributes['editor.formatters'][0]
  const values = { requireConfig: false, singleQuote: true, semi: false }
  const settings = { get: (key) => values[key] }
  const noConfig = await formatter.format({
    wsId: 'w4',
    path: 'a.js',
    text: 'const a = "x";\n',
    readFile: reader({}),
    settings,
  })
  assert.equal(noConfig, "const a = 'x'\n")

  const withConfig = await formatter.format({
    wsId: 'w5',
    path: 'a.js',
    text: 'const a = "x";\n',
    readFile: reader({ '.prettierrc': '{"singleQuote": false, "semi": true}' }),
    settings,
  })
  assert.equal(withConfig, 'const a = "x";\n')
})

test('设置项按约定声明在插件里', () => {
  const settings = prettierExtension.settings
  assert.equal(settings.category, 'Prettier')
  const row = settings.schema.find((item) => item.key === 'requireConfig')
  assert.equal(row.type, 'bool')
  assert.equal(row.default, true)
})

test('没有配置时不接管，返回 null', async () => {
  const formatter = prettierExtension.contributes['editor.formatters'][0]
  const out = await formatter.format({
    wsId: 'w2',
    path: 'a.js',
    text: 'const a = 1;\n',
    readFile: reader({}),
    settings: { get: () => undefined },
  })
  assert.equal(out, null)
})
