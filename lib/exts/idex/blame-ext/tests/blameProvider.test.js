/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 15:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 15:00:00
 * @FilePath: \lib\exts\idex\blame-ext\tests\blameProvider.test.js
 * @Description: blame 装饰提供者：行尾文字、gutter 文案与存盘后清缓存。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import extension from '../src/index.js'

function settingsOf(values = {}) {
  return { get: (key) => values[key] }
}

function ctx(overrides = {}) {
  return {
    wsId: 'w',
    path: 'a.js',
    // 只标光标所在行。
    line: 2,
    text: 'one\ntwo\n',
    settings: settingsOf(),
    services: {},
    ...overrides,
  }
}

const ROWS = [
  { line: 1, hash: 'abcdef1234567890', author: 'Alice', time: 1704157445, summary: 'init' },
  { line: 2, hash: '1234567890abcdef', author: 'Bob', time: 1704157445, summary: 'second' },
]

function withFetch(rows = ROWS) {
  const original = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ lines: rows }) })
  return () => {
    globalThis.fetch = original
  }
}

const provider = extension.contributes['editor.decorations'][0]

test('行尾只标光标行，gutter 整列给短哈希', async () => {
  const restore = withFetch()
  try {
    const out = await provider(ctx())
    assert.equal(out.lines.length, 1)
    assert.equal(out.lines[0].line, 2)
    assert.match(out.lines[0].text, /Bob/)
    assert.match(out.lines[0].text, /2024-01-02/)
    assert.deepEqual(out.gutter.map((item) => item.text), ['abcdef1', '1234567'])
    assert.equal(typeof out.gutter[1].hover.load, 'function')
    assert.equal(out.gutter[1].hover.props.short, '1234567')
    assert.equal(out.gutter[1].hover.props.summary, 'second')
    assert.equal(out.gutter[1].hover.props.author, 'Bob')
  } finally {
    restore()
  }
})

test('没有光标行号时只出 gutter', async () => {
  const restore = withFetch()
  try {
    const out = await provider(ctx({ line: 0, path: 'b.js' }))
    assert.deepEqual(out.lines, [])
    assert.equal(out.gutter.length, 2)
  } finally {
    restore()
  }
})

test('设置关掉作者或换成作者 gutter 都跟着变', async () => {
  const restore = withFetch()
  try {
    const out = await provider(
      ctx({
        settings: settingsOf({ author: false, gutter: 'author' }),
      }),
    )
    assert.doesNotMatch(out.lines[0].text, /Bob/)
    assert.deepEqual(out.gutter.map((item) => item.text), ['Alice', 'Bob'])
  } finally {
    restore()
  }
})

test('超过大小上限不请求', async () => {
  let asked = 0
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    asked += 1
    return { ok: true, json: async () => ({ lines: ROWS }) }
  }
  try {
    const out = await provider(
      ctx({ text: 'x'.repeat(2048), settings: settingsOf({ maxKB: 1 }) }),
    )
    assert.equal(out, null)
    assert.equal(asked, 0)
  } finally {
    globalThis.fetch = original
  }
})

test('非 Git 工作区不请求', async () => {
  let asked = 0
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    asked += 1
    return { ok: true, json: async () => ({ lines: ROWS }) }
  }
  try {
    const out = await provider(
      ctx({
        services: { workspace: { current: () => ({ id: 'w', vcs: 'svn' }) } },
      }),
    )
    assert.equal(out, null)
    assert.equal(asked, 0)
  } finally {
    globalThis.fetch = original
  }
})

test('activate 订阅存盘事件并注入右缘标签样式，返回清理函数', () => {
  const seen = []
  const styles = []
  const off = () => seen.push('off')
  const removeStyle = () => seen.push('removeStyle')
  const result = extension.activate({
    services: {
      ui: {
        injectStyle: (css) => {
          styles.push(css)
          return removeStyle
        },
      },
      events: {
        on: (name) => {
          seen.push(name)
          return off
        },
      },
    },
  })
  assert.deepEqual(seen, ['file.saved'])
  assert.equal(styles.length, 1)
  assert.match(styles[0], /blame-ext-label.*float: right/)
  assert.match(styles[0], /blame-ext-label.*position: sticky/)
  result()
  assert.deepEqual(seen, ['file.saved', 'off', 'removeStyle'])
})

test('光标行标签带 blame-ext-label 类', async () => {
  const restore = withFetch()
  try {
    const out = await provider(ctx())
    assert.equal(out.lines[0].class, 'blame-ext-label')
  } finally {
    restore()
  }
})
