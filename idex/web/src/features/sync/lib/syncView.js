/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 01:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 21:16:09
 * @FilePath: \idex\web\src\features\sync\lib\syncView.js
 * @Description: 同步页的提交门槛、分支下拉与确认文案，纯函数。
 */
import { statusOf } from '../../../utils/format.js'

export const BRANCH_LABEL_KEEP = 3

export function clipBranchLabel(text) {
  const value = String(text || '')
  if (value.length <= BRANCH_LABEL_KEEP) return value
  return `${value.slice(0, BRANCH_LABEL_KEEP)}…`
}

// 有暂存区时未纳管文件可以暂存后提交；没有暂存区时未纳管、缺失与冲突都不能提交。
export function blockedItemsOf(caps) {
  return caps.stagingArea ? ['conflicted'] : ['conflicted', 'unversioned', 'missing']
}

export function committableOf(files, caps) {
  const blocked = blockedItemsOf(caps)
  return (files || []).filter((item) => !blocked.includes(item.item))
}

export function missingOf(files) {
  return (files || []).filter((item) => item.item === 'missing').map((item) => item.path)
}

export function itemLabelOf(item, caps) {
  return caps.statusText[item] || statusOf(item).text
}

// 有暂存区的提交只认索引：按钮按索引与冲突判断能不能点。
export function commitDisabledOf({ caps, busy, writable, message, conflicts, staged, unstaged, picked }) {
  if (busy || writable === false || !String(message || '').trim()) return true
  if (caps.stagingArea) {
    return (conflicts || []).length > 0 || (!(staged || []).length && !(unstaged || []).length)
  }
  return !(picked || []).length
}

export function confirmTitleOf(pending, checkout, caps) {
  if (pending === 'checkout') {
    return checkout && (checkout.start_point || checkout.create) ? '新建分支并切换' : '切换分支'
  }
  return (
    {
      pull: '拉取远端提交',
      push: '推送当前分支',
      update: '更新工作副本',
      commit: `提交到 ${caps.label}`,
    }[pending] || '确认操作'
  )
}

export function confirmTextOf({
  pending,
  checkout,
  caps,
  info,
  pullLabel,
  stageAllCommit,
  staged,
  picked,
  message,
}) {
  switch (pending) {
    case 'checkout':
      if (!checkout) return ''
      if (checkout.start_point) {
        return `从 ${checkout.start_point} 新建本地分支 ${checkout.branch}，并切过去。`
      }
      if (checkout.create) {
        return `从当前提交新建分支 ${checkout.branch}，并切过去。`
      }
      return `切换到分支 ${checkout.branch}。工作区有未提交改动且会被覆盖时，Git 会拒绝并留在原分支。`
    case 'pull':
      return `从 ${info.upstream || '远端'} 拉取到 ${info.branch || '当前分支'}，方式：${pullLabel}。`
    case 'push':
      return `把 ${info.branch || '当前分支'} 推到 ${info.upstream || '远端'}。`
    case 'update':
      return '从服务器更新工作副本。'
    case 'commit':
      if (caps.stagingArea) {
        return stageAllCommit
          ? '索引里还没有内容，要把全部改动暂存后一起提交吗？'
          : `把索引里已暂存的 ${staged.length} 项提交到本地仓库，提交说明：${message.trim()}`
      }
      return `把 ${picked.length} 个路径提交到服务器，提交说明：${message.trim()}`
    default:
      return ''
  }
}
