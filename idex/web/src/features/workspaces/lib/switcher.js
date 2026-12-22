/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 20:56:49
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 20:56:49
 * @FilePath: \idex\web\src\features\workspaces\lib\switcher.js
 * @Description: 工作副本快速切换的纯数据规则：最近项映射、初始选中与循环移动。
 */

import { baseName } from '../../../utils/format.js'
import { capabilitiesOf } from '../../../utils/vcs.js'

export function recentItems(workspaces, ids) {
  const byId = new Map((workspaces || []).map((ws) => [ws.id, ws]))
  const out = []
  for (const id of Array.isArray(ids) ? ids : []) {
    const ws = byId.get(id)
    if (!ws) continue
    const caps = capabilitiesOf(ws.vcs)
    out.push({
      id,
      name: ws.alias || baseName(ws.root),
      root: ws.root || ws.url || '',
      icon: caps.icon,
      vcsLabel: caps.workspaceLabel,
    })
  }
  return out
}

export function initialActive(items, currentId) {
  const count = Array.isArray(items) ? items.length : 0
  if (!count) return 0
  const currentIndex = items.findIndex((item) => item.id === currentId)
  if (currentIndex < 0) return 0
  return count > 1 ? (currentIndex + 1) % count : 0
}

export function stepActive(index, count, step = 1) {
  const total = Number(count) || 0
  if (!total) return 0
  return (((Number(index) || 0) + step) % total + total) % total
}
