/*
 * @Author: Himmeltala
 * @Date: 2026-12-18 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-18 00:00:00
 * @FilePath: \lib\exts\idex\svn-blame-ext\tests\blameProvider.test.js
 * @Description: SVN blame 装饰提供者：行尾文字、gutter 文案、缓存与存盘后清缓存。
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
    path: 'a.txt',
    // 只标光标所在行。
    line: 2,
    text: 'one\ntwo\n',
    settings: settingsOf(),
    services: { workspace: { current: () => ({ id: 'w', vcs: 'svn' }) } },
    ...overrides,
  }
}

const ROWS = [
  { line: 1, revision: '1', author: 'Alice', time: 1704157445 },
  { line: 2, revision: '2', author: 'Bob', time: 1704157445 },
  { line: 3, revision: '', author: '', time: 0 },
]

function withFetch(rows = ROWS) {
  const original = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ lines: rows }) })
  return () => {
    globalThis.fetch = original
  }
}

const provider = extension.contributes['editor.decorations'][0]

test('行尾只标光标行，gutter 整列给版本号', async () => {
  const restore = withFetch()
  try {
    const out = await provider(ctx())
    assert.equal(out.lines.length, 1)
    assert.equal(out.lines[0].line, 2)
    assert.match(out.lines[0].text, /Bob/)
    assert.match(out.lines[0].text, /2024-01-02/)
    assert.deepEqual(out.gutter.map((item) => item.text), ['r1', 'r2', '本地'])
    assert.equal(typeof out.gutter[1].hover.load, 'function')
    assert.equal(out.gutter[1].hover.props.revision, 'r2')
    assert.equal(out.gutter[1].hover.props.author, 'Bob')
    assert.equal(out.gutter[2].hover.props.revision, '本地')
  } finally {
    restore()
  }
})

test('没有光标行号时只出 gutter', async () => {
  const restore = withFetch()
  try {
    const out = await provider(ctx({ line: 0, path: 'b.txt' }))
    assert.deepEqual(out.lines, [])
    assert.equal(out.gutter.length, 3)
  } finally {
    restore()
  }
})

test('设置关掉作者或换成作者 gutter 都跟着变', async () => {
  const restore = withFetch()
  try {
    const out = await provider(
      ctx({
        path: 'c.txt',
        settings: settingsOf({ author: false, gutter: 'author' }),
      }),
    )
    assert.doesNotMatch(out.lines[0].text, /Bob/)
    assert.deepEqual(out.gutter.map((item) => item.text), ['Alice', 'Bob', '本地'])
  } finally {
    restore()
  }
})

test('非 SVN 工作区不请求', async () => {
  let asked = 0
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    asked += 1
    return { ok: true, json: async () => ({ lines: ROWS }) }
  }
  try {
    const out = await provider(
      ctx({
        path: 'd.txt',
        services: { workspace: { current: () => ({ id: 'w', vcs: 'git' }) } },
      }),
    )
    assert.equal(out, null)
    assert.equal(asked, 0)
  } finally {
    globalThis.fetch = original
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
      ctx({ path: 'e.txt', text: 'x'.repeat(2048), settings: settingsOf({ maxKB: 1 }) }),
    )
    assert.equal(out, null)
    assert.equal(asked, 0)
  } finally {
    globalThis.fetch = original
  }
})

test('同一文件在缓存期内只请求一次', async () => {
  let asked = 0
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    asked += 1
    return { ok: true, json: async () => ({ lines: ROWS }) }
  }
  try {
    await provider(ctx({ path: 'cache.txt' }))
    await provider(ctx({ path: 'cache.txt' }))
    assert.equal(asked, 1)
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
  assert.match(styles[0], /svn-blame-ext-label.*float: right/)
  assert.match(styles[0], /svn-blame-ext-label.*position: sticky/)
  result()
  assert.deepEqual(seen, ['file.saved', 'off', 'removeStyle'])
})

test('光标行标签带 svn-blame-ext-label 类', async () => {
  const restore = withFetch()
  try {
    const out = await provider(ctx({ path: 'f.txt' }))
    assert.equal(out.lines[0].class, 'svn-blame-ext-label')
  } finally {
    restore()
  }
})
