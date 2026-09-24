/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 18:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\extensionSettings.test.js
 * @Description: 插件设置项校验、展平与插件设置读取。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeSettingValue,
  extensionSettingKey,
  extensionSettingRows,
  extensionSettingValues,
  extensionSettingStorageKey,
  extensionSettingValue,
  validSettingRow,
} from '../src/features/extensions/lib/extensionSettings.js'

function catalog() {
  return [
    {
      id: 'prettier',
      name: 'Prettier 格式化',
      extension: {
        settings: {
          category: 'Prettier',
          icon: 'mdi-code-json',
          schema: [
            { key: 'semi', type: 'bool', default: true },
            { key: 'broken', type: 'nope', default: 1 },
            { key: '', type: 'bool', default: true },
            { key: 'mode', type: 'enum', default: 'a', choices: [] },
          ],
        },
      },
    },
    { id: 'plain', name: '普通插件', extension: {} },
  ]
}

test('设置键带扩展前缀', () => {
  assert.equal(extensionSettingKey('prettier', 'semi'), 'extension.prettier.semi')
})

test('不合法设置行被丢掉，合法的补上分类与图标', () => {
  const warnings = []
  const rows = extensionSettingRows(catalog(), ['prettier', 'plain'], (text) => warnings.push(text))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].key, 'extension.prettier.semi')
  assert.equal(rows[0].group, 'Prettier')
  // 扩展分类路径的顶层固定是「扩展」。
  assert.deepEqual(rows[0].groupPath, ['扩展', 'Prettier'])
  assert.equal(rows[0].icon, 'mdi-code-json')
  assert.equal(rows[0].extensionId, 'prettier')
  assert.equal(warnings.length, 3)
})

test('没安装的扩展不贡献设置项', () => {
  assert.deepEqual(extensionSettingRows(catalog(), []), [])
})

test('分类路径取自插件声明：字符串一层，数组可嵌套，非法值回落扩展名', () => {
  const rows = extensionSettingRows(
    [
      {
        id: 'lang',
        name: '语言：X',
        extension: {
          settings: {
            category: [' 语言 ', '', 'X'],
            schema: [{ key: 'enabled', type: 'bool', default: true }],
          },
        },
      },
      {
        id: 'bad',
        name: '坏值',
        extension: {
          settings: {
            category: 42,
            schema: [{ key: 'flag', type: 'bool', default: true }],
          },
        },
      },
    ],
    ['lang', 'bad'],
  )
  assert.deepEqual(rows[0].groupPath, ['扩展', '语言', 'X'])
  assert.equal(rows[0].group, 'X')
  assert.deepEqual(rows[1].groupPath, ['扩展', '坏值'])
})

test('设置组绑定语言服务器时，自动带齐标准项与服务器 id', () => {
  const rows = extensionSettingRows(
    [
      {
        id: 'python',
        name: '语言：Python',
        extension: {
          settings: {
            group: '语言：Python',
            server: 'python',
            schema: [{ key: 'enabled', type: 'bool', default: true }],
          },
        },
      },
    ],
    ['python'],
  )
  assert.equal(rows[0].server, 'python')
  // 绑定服务器的分类自动带齐五项约定设置。
  assert.deepEqual(
    rows.map((row) => row.extensionKey),
    ['enabled', 'command', 'args', 'options', 'env'],
  )
})

test('绑定语言服务器的约定键类型不对就丢掉', () => {
  const warnings = []
  const rows = extensionSettingRows(
    [
      {
        id: 'python',
        name: '语言：Python',
        extension: {
          settings: {
            group: '语言：Python',
            server: 'python',
            schema: [
              { key: 'enabled', type: 'string', default: 'yes' },
              { key: 'command', type: 'string', default: '' },
              { key: 'other', type: 'bool', default: true },
            ],
          },
        },
      },
    ],
    ['python'],
    (text) => warnings.push(text),
  )
  assert.deepEqual(
    rows.map((row) => row.extensionKey),
    ['enabled', 'command', 'args', 'options', 'env', 'other'],
  )
  assert.equal(rows[0].type, 'bool')
  assert.equal(warnings.length, 1)
})

test('设置按扩展 id 收拢成后端同步值表', () => {
  const rows = [
    { extensionId: 'python', extensionKey: 'enabled', key: 'extension.python.enabled' },
    { extensionId: 'python', extensionKey: 'args', key: 'extension.python.args' },
    { extensionId: 'prettier', extensionKey: 'semi', key: 'extension.prettier.semi' },
  ]
  const values = extensionSettingValues(rows, (key) => (key.endsWith('args') ? '--x' : true))
  assert.deepEqual(values, {
    python: { enabled: true, args: '--x' },
    prettier: { semi: true },
  })
})

test('枚举没有候选项、数值没有默认值都算不合法', () => {
  assert.equal(validSettingRow({ key: 'a', type: 'bool', default: true }), true)
  assert.equal(validSettingRow({ key: 'a', type: 'enum', default: 'x', choices: [{ title: 'X', value: 'x' }] }), true)
  assert.equal(validSettingRow({ key: 'a', type: 'enum', default: 'x', choices: [] }), false)
  assert.equal(validSettingRow({ key: 'a', type: 'int', default: 'x' }), false)
  assert.equal(validSettingRow(null), false)
})

test('读回的值按声明校验：类型、范围、枚举都对不上就回默认', () => {
  const width = { type: 'int', default: 80, minimum: 40, maximum: 200 }
  assert.equal(normalizeSettingValue(width, 120), 120)
  assert.equal(normalizeSettingValue(width, 10), 40)
  assert.equal(normalizeSettingValue(width, 400), 200)
  assert.equal(normalizeSettingValue(width, 'x'), 80)
  assert.equal(normalizeSettingValue(width, undefined), 80)

  const flags = { type: 'bool', default: true }
  assert.equal(normalizeSettingValue(flags, false), false)
  assert.equal(normalizeSettingValue(flags, 'no'), true)

  const mode = { type: 'enum', default: 'all', choices: [{ title: '全部', value: 'all' }] }
  assert.equal(normalizeSettingValue(mode, 'all'), 'all')
  assert.equal(normalizeSettingValue(mode, 'gone'), 'all')

  assert.equal(normalizeSettingValue({ type: 'string', default: '' }, 5), '')
})

test('工作区作用域按工作区各存一份', () => {
  const row = { key: 'width', type: 'int', default: 80, scope: 'workspace' }
  assert.equal(extensionSettingStorageKey('demo', row, 'ws1'), 'extension.demo.width@ws1')
  assert.equal(extensionSettingStorageKey('demo', row, 'ws2'), 'extension.demo.width@ws2')
  assert.equal(extensionSettingStorageKey('demo', { key: 'width' }, 'ws1'), 'extension.demo.width')

  const values = { 'extension.demo.width@ws1': 120, 'extension.demo.width@ws2': 100 }
  assert.equal(extensionSettingValue(values, 'demo', row, 'ws1'), 120)
  assert.equal(extensionSettingValue(values, 'demo', row, 'ws3'), 80)
})

