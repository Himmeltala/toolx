/*
 * @Author: Himmeltala
 * @Date: 2026-11-18 22:59:31
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\browseSessions.test.js
 * @Description: 浏览页签按工作区各留一份，验证存取。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { saveSession, sessionOf } from '../src/features/browse/lib/browseSessions.js'

test('没存过的返回空，空工作区 id 不记', () => {
  assert.equal(sessionOf(''), null)
  assert.equal(sessionOf('nope'), null)
  saveSession('', { tabs: [] })
  assert.equal(sessionOf(''), null)
})

test('按工作区各存一份，互不影响', () => {
  const one = { tabs: [{ path: 'a.md' }], active: 'a.md', drafts: new Map() }
  const two = { tabs: [], active: '', drafts: new Map([['b.js', 'draft']]) }
  saveSession('one', one)
  saveSession('two', two)
  assert.equal(sessionOf('one'), one)
  assert.equal(sessionOf('two').drafts.get('b.js'), 'draft')
})

test('会话写进本机存储，重新加载页面后读得回', async () => {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  }
  try {
    // 新模块实例模拟刷新后的页面，只从本机存储里读。
    const first = await import('../src/features/browse/lib/browseSessions.js?persist')
    first.saveSession('ws', {
      tabs: [{ path: 'a.md' }],
      active: 'a.md',
      drafts: new Map([['a.md', '没保存的字']]),
      expanded: ['src'],
    })
    const second = await import('../src/features/browse/lib/browseSessions.js?persist-reload')
    const kept = second.sessionOf('ws')
    assert.equal(kept.active, 'a.md')
    assert.deepEqual(kept.expanded, ['src'])
    assert.equal(kept.drafts.get('a.md'), '没保存的字')
  } finally {
    delete globalThis.localStorage
  }
})
