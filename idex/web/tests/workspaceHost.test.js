/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 12:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 12:30:00
 * @FilePath: \idex\web\tests\workspaceHost.test.js
 * @Description: 工作区符号查询的回归：扩展提供者、语言服务器结果合并与去重。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EXTENSION_API, createExtensionHost } from '../src/features/extensions/lib/host.js'
import { createWorkspaceApi } from '../src/features/extensions/lib/workspace.js'

function hostOf(extensions) {
  return createExtensionHost(extensions, {
    settingsFor: (extension) => ({ get: (key) => `${extension.id}:${key}` }),
  })
}

function extensionWithSymbols(provider) {
  return {
    id: 'demo',
    apiVersion: EXTENSION_API,
    contributes: { 'workspace.symbols': [provider] },
  }
}

test('扩展提供的符号先出，语言服务器结果补在后面', async () => {
  const host = hostOf([
    extensionWithSymbols(() => [
      { name: 'alpha', path: 'src/a.js', line: 2, kind: 'function' },
      { name: 'bad' },
    ]),
  ])
  const workspace = createWorkspaceApi(host, async () => ({
    servers: ['typescript'],
    symbols: [
      { name: 'alpha', path: 'src/a.js', line: 2, character: 0, kind: 'function' },
      { name: 'beta', path: 'src/b.js', line: 0, character: 4, kind: 'class' },
    ],
  }))
  const items = await workspace.symbols({ wsId: 'w', query: 'a' }, ['demo'])
  assert.deepEqual(items.map((item) => item.name), ['alpha', 'beta'])
  assert.equal(items[0].source, 'demo')
  assert.equal(items[1].source, 'lsp:typescript')
})

test('语言服务器失败直接上抛，不拿扩展结果顶替', async () => {
  const host = hostOf([
    extensionWithSymbols(async () => [{ name: 'alpha', path: 'a.js' }]),
  ])
  const workspace = createWorkspaceApi(host, async () => {
    throw new Error('没装语言服务器')
  })
  await assert.rejects(
    () => workspace.symbols({ wsId: 'w', query: 'a' }, ['demo']),
    /没装语言服务器/,
  )
})

test('没有工作区或查询为空时不去问宿主', async () => {
  const host = hostOf([extensionWithSymbols(() => [{ name: 'a', path: 'a.js' }])])
  let asked = 0
  const workspace = createWorkspaceApi(host, async () => {
    asked += 1
    return { symbols: [] }
  })
  assert.deepEqual(await workspace.symbols({ wsId: '', query: 'a' }, ['demo']), [])
  assert.equal(asked, 0)
})

test('提供者出错不影响语言服务器结果', async () => {
  const host = hostOf([
    extensionWithSymbols(() => {
      throw new Error('boom')
    }),
  ])
  const workspace = createWorkspaceApi(host, async () => ({
    servers: ['typescript'],
    symbols: [{ name: 'beta', path: 'src/b.js', line: 0, kind: 'class' }],
  }))
  const items = await workspace.symbols({ wsId: 'w', query: 'b' }, ['demo'])
  assert.deepEqual(items.map((item) => item.name), ['beta'])
})
