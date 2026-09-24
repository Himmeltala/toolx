/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 01:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \idex\web\src\features\changes\lib\changesView.js
 * @Description: 变更页的分组、差异口径与行内动作，纯函数。
 */

export const GROUP_DEFS = [
  { key: 'staged', title: '已暂存', action: '全部取消', icon: 'mdi-minus-circle-outline' },
  { key: 'unstaged', title: '更改', action: '全部暂存', icon: 'mdi-plus-circle-outline' },
  { key: 'conflicts', title: '冲突', action: '' },
]

// 没有暂存区时只有一份“更改”。
export function groupsFor(caps) {
  return caps.stagingArea ? GROUP_DEFS : [{ key: 'unstaged', title: '更改', action: '' }]
}

// 差异口径：已暂存取索引对 HEAD，冲突取对 HEAD，其余取工作区对索引。
export function scopeOf(group) {
  if (group === 'staged') return 'staged'
  if (group === 'conflicts') return 'head'
  return 'worktree'
}

export function keyOf(group, path) {
  return `${scopeOf(group)}:${path}`
}

export function rowActionOf(key, file, caps) {
  if (!caps.stagingArea) {
    if (file.item === 'unversioned') {
      return {
        action: 'add',
        icon: 'mdi-plus-circle-outline',
        title: '纳入版本控制',
        label: '纳入版本控制',
      }
    }
    if (file.item === 'added') {
      return {
        action: 'unadd',
        icon: 'mdi-minus-circle-outline',
        title: '取消纳入版本控制，文件留在工作副本里',
        label: '取消纳入版本控制',
      }
    }
    return null
  }
  if (key === 'staged') {
    return { action: 'unstage', icon: 'mdi-minus-circle-outline', title: '取消暂存', label: '取消暂存' }
  }
  if (key === 'conflicts') {
    return { action: 'stage', icon: 'mdi-check-circle-outline', title: '标记已解决', label: '标记已解决' }
  }
  return { action: 'stage', icon: 'mdi-plus-circle-outline', title: '暂存', label: '暂存' }
}

// 文件行右键菜单：打开、看差异、暂存一类的单文件动作，外加放弃改动与复制路径。
export function menuOf(key, file, caps) {
  const row = rowActionOf(key, file, caps)
  const items = [
    { action: 'open', label: '打开文件', icon: 'mdi-file-document-outline' },
    { action: 'diff', label: '查看更改', icon: 'mdi-file-compare' },
    { sep: true },
  ]
  if (row) items.push({ action: row.action, label: row.label, icon: row.icon })
  items.push({
    action: 'discard',
    label: '放弃更改',
    icon: 'mdi-undo-variant',
    danger: true,
    disabled: file.item === 'conflicted',
  })
  items.push(
    { sep: true },
    { action: 'copy-path', label: '复制相对路径', icon: 'mdi-content-copy' },
    { action: 'copy-abs', label: '复制绝对路径', icon: 'mdi-link-variant' },
  )
  return items
}
