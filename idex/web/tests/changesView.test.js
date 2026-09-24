/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 01:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\changesView.test.js
 * @Description: 变更页的分组、差异口径与行内动作。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groupsFor,
  keyOf,
  menuOf,
  rowActionOf,
  scopeOf,
} from '../src/features/changes/lib/changesView.js'
import { capabilitiesOf } from '../src/utils/vcs.js'

const GIT = capabilitiesOf('git')
const SVN = capabilitiesOf('svn')

test('Git 三组，SVN 只有更改一组', () => {
  assert.deepEqual(
    groupsFor(GIT).map((group) => group.key),
    ['staged', 'unstaged', 'conflicts']
  )
  assert.deepEqual(
    groupsFor(SVN).map((group) => group.key),
    ['unstaged']
  )
})

test('差异口径按组定，键带上口径', () => {
  assert.equal(scopeOf('staged'), 'staged')
  assert.equal(scopeOf('conflicts'), 'head')
  assert.equal(scopeOf('unstaged'), 'worktree')
  assert.equal(keyOf('staged', 'a.txt'), 'staged:a.txt')
  assert.equal(keyOf('conflicts', 'a.txt'), 'head:a.txt')
})

test('Git 的行内动作按组给，冲突给标记已解决', () => {
  assert.equal(rowActionOf('staged', { item: 'modified' }, GIT).title, '取消暂存')
  assert.equal(rowActionOf('unstaged', { item: 'modified' }, GIT).title, '暂存')
  assert.equal(rowActionOf('conflicts', { item: 'conflict' }, GIT).title, '标记已解决')
})

test('SVN 按文件状态给纳入与撤回纳入', () => {
  assert.equal(rowActionOf('unstaged', { item: 'unversioned' }, SVN).title, '纳入版本控制')
  assert.equal(
    rowActionOf('unstaged', { item: 'added' }, SVN).title,
    '取消纳入版本控制，文件留在工作副本里'
  )
  assert.equal(rowActionOf('unstaged', { item: 'modified' }, SVN), null)
})

test('右键菜单带上打开、暂存、放弃与复制，冲突不给放弃', () => {
  const actions = (items) => items.filter((item) => !item.sep).map((item) => item.action)
  assert.deepEqual(actions(menuOf('unstaged', { item: 'modified' }, GIT)), [
    'open',
    'diff',
    'stage',
    'discard',
    'copy-path',
    'copy-abs',
  ])
  assert.deepEqual(actions(menuOf('staged', { item: 'modified' }, GIT)), [
    'open',
    'diff',
    'unstage',
    'discard',
    'copy-path',
    'copy-abs',
  ])
  const conflict = menuOf('conflicts', { item: 'conflicted' }, GIT)
  assert.equal(conflict.find((item) => item.action === 'discard').disabled, true)
  assert.deepEqual(actions(menuOf('unstaged', { item: 'modified' }, SVN)), [
    'open',
    'diff',
    'discard',
    'copy-path',
    'copy-abs',
  ])
})
