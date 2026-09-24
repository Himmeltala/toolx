/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 01:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\browseRecent.test.js
 * @Description: 快速打开的最近文件清单，按工作区去重与排序。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { recentPaths, rememberPath } from '../src/features/browse/lib/browseRecent.js'

function stubStorage() {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  }
}

test('最近打开的放最前，重复的只留一条', () => {
  stubStorage()
  try {
    rememberPath('ws', 'a.md')
    rememberPath('ws', 'b.md')
    rememberPath('ws', 'a.md')
    assert.deepEqual(recentPaths('ws'), ['a.md', 'b.md'])
    assert.deepEqual(recentPaths('other'), [])
  } finally {
    delete globalThis.localStorage
  }
})

test('没有存储时读回空，不抛错', () => {
  assert.deepEqual(recentPaths('ws'), [])
  rememberPath('ws', 'a.md')
})
