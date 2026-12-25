/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 02:35:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\useCommitLog.test.js
 * @Description: 提交日志的首屏、选中、差异与加载更多。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { useCommitLog } from '../src/features/log/composables/useCommitLog.js'
import { capabilitiesOf } from '../src/utils/vcs.js'

const GIT = capabilitiesOf('git')

function entry(revision, paths = []) {
  return { revision, paths, message: `${revision} 说明`, date: '', local: true, pushed: true }
}

function setup(client, caps = GIT) {
  return useCommitLog({
    wsId: () => 'w',
    refresh: () => 0,
    allBranches: ref(true),
    diffScope: ref('file'),
    caps: () => caps,
    autoStart: false,
    client,
  })
}

test('首屏加载后选中第一条，取说明与差异', async () => {
  const calls = { log: 0, commit: 0, revision: 0 }
  const client = {
    log: async (ws, page, skip, sync, all) => {
      calls.log += 1
      return { entries: [entry('r1', [{ path: 'a.js', name: 'a.js', action: 'M' }]), entry('r2')], remote: { branch: 'main' } }
    },
    commit: async () => {
      calls.commit += 1
      return { paths: [{ path: 'a.js', name: 'a.js' }], message: '完整说明' }
    },
    revision: async () => {
      calls.revision += 1
      return { text: 'diff 内容', truncated: false }
    },
  }
  const view = setup(client)
  await view.load()
  assert.equal(calls.log >= 1, true)
  assert.equal(view.entries.value.length, 2)
  assert.equal(view.current.value.revision, 'r1')
  assert.equal(view.activePath.value, 'a.js')
  assert.equal(view.content.value.text, 'diff 内容')
  assert.equal(calls.revision, 1)
})

test('锁文件的差异默认不请求，点了加载才取', async () => {
  let revisions = 0
  const client = {
    log: async () => ({
      entries: [entry('r1', [{ path: 'package-lock.json', name: 'package-lock.json', action: 'M' }])],
      remote: null,
    }),
    commit: async () => ({ paths: [], message: '' }),
    revision: async (...args) => {
      revisions += 1
      return { text: 'diff', truncated: false }
    },
  }
  const view = setup(client)
  await view.load()
  assert.equal(view.activePath.value, 'package-lock.json')
  assert.equal(revisions, 0)
  assert.equal(view.awaitingLoad.value, true)

  view.showDeferred()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(revisions, 1)
})

test('加载更多去重，翻完一页就标记到底', async () => {
  const client = {
    log: async (ws, page, skip) => ({
      entries: skip ? [entry('r1'), entry('r3')] : [entry('r1')],
      remote: null,
    }),
    commit: async () => ({ paths: [], message: '' }),
    revision: async () => ({ text: '', truncated: false }),
  }
  const view = setup(client)
  await view.load()
  assert.equal(view.entries.value.length, 1)
  assert.equal(view.exhausted.value, true)

  // 首屏不足一页即到底，不再请求第二页。
  await view.more()
  assert.equal(view.entries.value.length, 1)
})

test('导出取说明按提交缓存，路径回填到列表条目', async () => {
  let commits = 0
  const client = {
    log: async () => ({
      entries: [entry('r1', [{ path: 'a.js', name: 'a.js', action: 'M' }]), entry('r2')],
      remote: null,
    }),
    commit: async (ws, rev) => {
      commits += 1
      return {
        revision: rev,
        paths: [{ path: 'b.js', name: 'b.js', action: 'A' }],
        message: `说明 ${rev}`,
      }
    },
    revision: async () => ({ text: '', truncated: false }),
  }
  const view = setup(client)
  await view.load()
  // 首屏会自动选中第一条并取一次说明。
  commits = 0
  await view.detailOf(view.current.value)
  assert.equal(commits, 0)

  const target = view.entries.value[1]
  const first = await view.detailOf(target)
  const second = await view.detailOf(target)
  assert.equal(commits, 1)
  assert.equal(first.message, '说明 r2')
  assert.equal(second, first)
  assert.deepEqual(target.paths.map((item) => item.path), ['b.js'])
})

test('重复选中同一提交复用说明缓存', async () => {
  let commits = 0
  const client = {
    log: async () => ({
      entries: [entry('r1'), entry('r2')],
      remote: null,
    }),
    commit: async (ws, rev) => {
      commits += 1
      return {
        revision: rev,
        paths: [{ path: 'a.js', name: 'a.js', action: 'M' }],
        message: `说明 ${rev}`,
      }
    },
    revision: async () => ({ text: '', truncated: false }),
  }
  const view = setup(client)
  await view.load()
  assert.equal(commits, 1)
  await view.select(view.entries.value[1])
  assert.equal(commits, 2)
  await view.select(view.entries.value[0])
  assert.equal(commits, 2)
})

test('导出多条 git 提交时合并详情请求，路径回填到列表条目', async () => {
  let commitCalls = 0
  let batchRevs = []
  const client = {
    log: async () => ({
      entries: [
        entry('r1', [{ path: 'a.js', name: 'a.js', action: 'M' }]),
        entry('r2'),
        entry('r3'),
      ],
      remote: null,
    }),
    commit: async (_ws, rev) => {
      commitCalls += 1
      return { revision: rev, paths: [], message: `单条 ${rev}` }
    },
    commits: async (_ws, revs) => {
      batchRevs = revs
      return {
        commits: Object.fromEntries(
          revs.map((rev) => [
            rev,
            {
              revision: rev,
              paths: [{ path: `${rev}.js`, name: `${rev}.js`, action: 'A' }],
              message: `批量 ${rev}`,
            },
          ]),
        ),
      }
    },
    revision: async () => ({ text: '', truncated: false }),
  }
  const view = setup(client)
  await view.load()
  commitCalls = 0
  const [first, second, third] = view.entries.value
  const details = await view.loadDetails([first, second, third])
  assert.deepEqual(batchRevs, ['r2', 'r3'])
  assert.equal(commitCalls, 0)
  assert.equal(details.get('r1').message, '单条 r1')
  assert.equal(details.get('r2').message, '批量 r2')
  assert.deepEqual(second.paths.map((item) => item.path), ['r2.js'])
  assert.deepEqual(third.paths.map((item) => item.path), ['r3.js'])
})

test('SVN 列表自带详情，选中与导出都不请求详情接口', async () => {
  let commits = 0
  const svn = capabilitiesOf('svn')
  const client = {
    log: async () => ({
      entries: [
        {
          ...entry('1', [{ path: 'a.txt', name: 'a.txt', action: 'M' }]),
          message: '完整说明',
        },
        entry('2', [{ path: 'b.txt', name: 'b.txt', action: 'A' }]),
      ],
      remote: null,
    }),
    commit: async () => {
      commits += 1
      return { paths: [], message: '' }
    },
    revision: async () => ({ text: '', truncated: false }),
  }
  const view = setup(client, svn)
  await view.load()
  assert.equal(commits, 0)
  assert.equal(view.current.value.revision, '1')
  assert.equal(view.current.value.message, '完整说明')
  await view.select(view.entries.value[1])
  assert.equal(commits, 0)
  assert.equal(await view.detailOf(view.entries.value[0]), null)
  const details = await view.loadDetails(view.entries.value)
  assert.equal(details.get('1'), null)
  assert.equal(commits, 0)
})
