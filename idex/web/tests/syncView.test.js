/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 01:25:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 21:16:09
 * @FilePath: \idex\web\tests\syncView.test.js
 * @Description: 同步页的提交门槛、分支下拉与确认文案。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clipBranchLabel,
  commitDisabledOf,
  committableOf,
  confirmTextOf,
  confirmTitleOf,
  itemLabelOf,
  missingOf,
} from '../src/features/sync/lib/syncView.js'
import { findGitBranchOf, gitBranchItemsOf, gitCheckoutBodyOf } from '../src/features/sync/lib/gitSync.js'
import { capabilitiesOf } from '../src/utils/vcs.js'

const GIT = capabilitiesOf('git')
const SVN = capabilitiesOf('svn')

test('Git 只挡冲突，SVN 还挡未纳管与缺失', () => {
  const files = [
    { path: 'a', item: 'modified' },
    { path: 'b', item: 'conflicted' },
    { path: 'c', item: 'unversioned' },
    { path: 'd', item: 'missing' },
  ]
  assert.deepEqual(
    committableOf(files, GIT).map((item) => item.path),
    ['a', 'c', 'd']
  )
  assert.deepEqual(
    committableOf(files, SVN).map((item) => item.path),
    ['a']
  )
  assert.deepEqual(missingOf(files), ['d'])
})

test('未跟踪的写法只在 Git 下换', () => {
  assert.equal(itemLabelOf('unversioned', GIT), '未跟踪')
  assert.notEqual(itemLabelOf('unversioned', SVN), '未跟踪')
})

test('提交按钮的门槛按 Git 与 SVN 各算各的', () => {
  const base = { busy: false, writable: true, message: '说明' }
  assert.equal(commitDisabledOf({ ...base, caps: GIT, conflicts: [], staged: [1], unstaged: [], picked: [] }), false)
  assert.equal(commitDisabledOf({ ...base, caps: GIT, conflicts: [1], staged: [1], unstaged: [], picked: [] }), true)
  assert.equal(commitDisabledOf({ ...base, caps: GIT, conflicts: [], staged: [], unstaged: [], picked: [] }), true)
  assert.equal(commitDisabledOf({ ...base, caps: SVN, conflicts: [], staged: [], unstaged: [], picked: ['a'] }), false)
  assert.equal(commitDisabledOf({ ...base, caps: SVN, conflicts: [], picked: [] }), true)
  assert.equal(commitDisabledOf({ ...base, message: ' ', caps: SVN, picked: ['a'] }), true)
  assert.equal(commitDisabledOf({ ...base, writable: false, caps: SVN, picked: ['a'] }), true)
})

test('分支下拉区分本地、远端与当前分支', () => {
  const branches = [
    { name: 'main', current: true },
    { name: 'dev', current: false },
    { name: 'feat', remote: true, start_point: 'origin/feat' },
  ]
  assert.deepEqual(
    gitBranchItemsOf(branches).map((item) => [item.value, item.title]),
    [
      ['local:main', 'main（当前）'],
      ['local:dev', 'dev'],
      ['remote:origin/feat', 'origin/feat（远端，新建跟踪分支）'],
    ]
  )
  assert.equal(findGitBranchOf(branches, 'local:dev').name, 'dev')
  assert.equal(findGitBranchOf(branches, 'remote:origin/feat').remote, true)
  assert.equal(findGitBranchOf(branches, 'local:none'), undefined)
})

test('切换分支的参数用本地分支名，远端全名只当起点', () => {
  const branches = [
    { name: 'main', current: true },
    { name: 'feature/V1.1.0-aqsj', remote: true, start_point: 'origin/feature/V1.1.0-aqsj' },
  ]
  // 选远端分支：本地分支名不能带 origin/ 前缀，否则会建成 refs/heads/origin/...。
  assert.deepEqual(gitCheckoutBodyOf(branches, 'remote:origin/feature/V1.1.0-aqsj', ''), {
    branch: 'feature/V1.1.0-aqsj',
    start_point: 'origin/feature/V1.1.0-aqsj',
  })
  assert.deepEqual(gitCheckoutBodyOf(branches, 'local:main', '  '), { branch: 'main' })
  // 填了名字就新建，前后空格去掉。
  assert.deepEqual(gitCheckoutBodyOf(branches, '', ' topic '), { branch: 'topic', create: true })
  // 什么都没选就别发请求。
  assert.equal(gitCheckoutBodyOf(branches, '', ''), null)
  assert.equal(gitCheckoutBodyOf(branches, 'local:none', ''), null)
})

test('分支与版本号过长时只留前三个字符加省略号', () => {
  assert.equal(clipBranchLabel('feature/V1.1.0-aqsj'), 'fea…')
  assert.equal(clipBranchLabel('r123456'), 'r12…')
  assert.equal(clipBranchLabel('dev'), 'dev')
  assert.equal(clipBranchLabel(''), '')
})

test('标题与确认文案按动作给', () => {
  assert.equal(confirmTitleOf('commit', null, GIT), '提交到 Git')
  assert.equal(confirmTitleOf('checkout', { branch: 'dev' }, GIT), '切换分支')
  assert.equal(confirmTitleOf('checkout', { branch: 'dev', create: true }, GIT), '新建分支并切换')

  const text = confirmTextOf({
    pending: 'commit',
    caps: GIT,
    info: {},
    pullLabel: '只快进',
    stageAllCommit: false,
    staged: [1, 2],
    picked: [],
    message: '说明',
  })
  assert.equal(text.includes('2 项'), true)
  const svn = confirmTextOf({
    pending: 'commit',
    caps: SVN,
    info: {},
    pullLabel: '只快进',
    stageAllCommit: false,
    staged: [],
    picked: ['a', 'b'],
    message: '说明',
  })
  assert.equal(svn.includes('2 个路径'), true)
})
