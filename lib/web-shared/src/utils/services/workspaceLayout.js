/*
 * @Author: Himmeltala
 * @Date: 2026-11-16 13:32:21
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 01:40:00
 * @FilePath: \lib\web-shared\src\utils\services\workspaceLayout.js
 * @Description: 
 */

// 左侧分组结构的纯逻辑：平铺成行、列出可选分组、判断层级关系。
// 节点表是一张平铺的数组；同一父级下默认分组在前、名称首字排序，节点带 order 时按 order 排。

const ROOT = ''
const COLLATOR = new Intl.Collator('zh-CN', { numeric: true })

// 同一级里分组排在前面，工作副本排在后面；首字按数字、英语、汉字、其它的顺序。
function nameClass(text) {
  const ch = String(text || '').trim().charAt(0)
  if (/[0-9]/.test(ch)) return 0
  if (/[A-Za-z]/.test(ch)) return 1
  if (/\p{Script=Han}/u.test(ch)) return 2
  return 3
}

function compareName(left, right) {
  return nameClass(left) - nameClass(right) || COLLATOR.compare(left, right)
}

function baseName(full) {
  const parts = String(full || '').split('/').filter(Boolean)
  return parts.length ? parts[parts.length - 1] : String(full || '')
}

function wsName(ws) {
  return ws && (ws.alias || baseName(ws.root)) || ''
}

function orderValue(node) {
  if (node.order == null || node.order === '') return null
  const value = Number(node.order)
  return Number.isFinite(value) ? value : null
}

function compareDefault(left, right, byId) {
  const kindDiff = (left.kind === 'group' ? 0 : 1) - (right.kind === 'group' ? 0 : 1)
  if (kindDiff) return kindDiff
  const leftName = left.kind === 'group' ? left.name : wsName(byId.get(left.id))
  const rightName = right.kind === 'group' ? right.name : wsName(byId.get(right.id))
  return compareName(leftName, rightName)
}

// 同级排序：带 order 的按 order 升序排在前面，缺省的按默认规则排在其后。
export function sortSiblings(nodes, byId = new Map()) {
  return [...nodes].sort((left, right) => {
    const leftOrder = orderValue(left)
    const rightOrder = orderValue(right)
    if (leftOrder !== null && rightOrder !== null && leftOrder !== rightOrder) {
      return leftOrder - rightOrder
    }
    if (leftOrder !== null && rightOrder === null) return -1
    if (leftOrder === null && rightOrder !== null) return 1
    return compareDefault(left, right, byId)
  })
}

export function hasCustomOrder(nodes) {
  return nodes.some((node) => orderValue(node) !== null)
}

// 父级指向不存在或指向自己的，一律挂回最外层。
function parentOf(node, groupIds) {
  const parent = String(node.parent || '').trim()
  return parent && groupIds.has(parent) ? parent : ROOT
}

// 平铺成一行一条，缩进按层级算；折叠的分组不带出子节点。
export function flattenRows(groups, workspaces, collapsed) {
  const byId = new Map(workspaces.map((ws) => [ws.id, ws]))
  const groupIds = new Set()
  for (const node of groups) {
    if (node && node.kind === 'group' && node.id) groupIds.add(node.id)
  }

  const byParent = new Map()
  const placed = new Set()
  const seenGroups = new Set()
  const groupNodes = []
  const groupById = new Map()
  const push = (parent, node) => {
    if (!byParent.has(parent)) byParent.set(parent, [])
    byParent.get(parent).push(node)
  }
  for (const node of groups) {
    if (!node || !node.id) continue
    if (node.kind === 'ws') {
      if (!byId.has(node.id) || placed.has(node.id)) continue
      placed.add(node.id)
      push(parentOf(node, groupIds), node)
    } else if (node.kind === 'group' && node.name) {
      if (seenGroups.has(node.id)) continue
      seenGroups.add(node.id)
      groupNodes.push(node)
      groupById.set(node.id, node)
      push(parentOf(node, groupIds), node)
    }
  }

  // 顺着父级能不能走到最外层；走不到就是成环，得兜底列出来。
  const reachesRoot = (node) => {
    let cur = node
    const seen = new Set()
    while (cur) {
      if (seen.has(cur.id)) return false
      seen.add(cur.id)
      const parent = parentOf(cur, groupIds)
      if (!parent) return true
      cur = groupById.get(parent)
    }
    return true
  }

  // 没排过的工作区（刚加的那个）归到最外层，与同层节点一起排序。
  for (const ws of workspaces) {
    if (placed.has(ws.id)) continue
    placed.add(ws.id)
    push(ROOT, { kind: 'ws', id: ws.id, parent: ROOT })
  }

  // 同一父级下按 order，缺省按分组在前、名称首字排序。
  const children = (parent) => sortSiblings(byParent.get(parent) || [], byId)

  const out = []
  const walked = new Set()
  const walk = (parent, depth) => {
    for (const node of children(parent)) {
      if (node.kind === 'ws') {
        out.push({ key: `ws:${node.id}`, kind: 'ws', id: node.id, depth, parent, ws: byId.get(node.id) })
        continue
      }
      if (walked.has(node.id)) continue
      walked.add(node.id)
      out.push({ key: `group:${node.id}`, kind: 'group', id: node.id, depth, parent, name: node.name, group: node })
      if (!collapsed.has(node.id)) walk(node.id, depth + 1)
    }
  }
  walk(ROOT, 0)
  // 成环导致从最外层走不到的分组，兜底当一级分组列出来；只是被折叠盖住的不算。
  for (const node of groupNodes) {
    if (walked.has(node.id) || reachesRoot(node)) continue
    walked.add(node.id)
    out.push({
      key: `group:${node.id}`,
      kind: 'group',
      id: node.id,
      depth: 0,
      parent: ROOT,
      name: node.name,
      group: node,
    })
    if (!collapsed.has(node.id)) walk(node.id, 1)
  }
  return out
}

// 右键菜单里的分组清单：按层级列出来，环与孤儿同样兜底。
export function listGroups(groups) {
  const byParent = new Map()
  const seen = new Set()
  const out = []
  for (const node of groups) {
    if (!node || node.kind !== 'group' || !node.id || !node.name || seen.has(node.id)) continue
    seen.add(node.id)
    const parent = String(node.parent || '').trim()
    if (!byParent.has(parent)) byParent.set(parent, [])
    byParent.get(parent).push(node)
  }
  const placed = new Set()
  const walk = (parent, depth) => {
    for (const node of sortSiblings(byParent.get(parent) || [])) {
      if (placed.has(node.id)) continue
      placed.add(node.id)
      out.push({ id: node.id, name: node.name, depth })
      walk(node.id, depth + 1)
    }
  }
  walk(ROOT, 0)
  for (const list of byParent.values()) {
    for (const node of list) {
      if (placed.has(node.id)) continue
      placed.add(node.id)
      out.push({ id: node.id, name: node.name, depth: 0 })
    }
  }
  return out
}

// groupId 在不在 rootId 的子树里（含自身）；用来拦住把分组拖进自己的子孙。
export function inSubtree(groups, rootId, groupId) {
  let cur = String(groupId || '')
  const seen = new Set()
  while (cur && !seen.has(cur)) {
    if (cur === rootId) return true
    seen.add(cur)
    const node = groups.find((n) => n && n.kind === 'group' && n.id === cur)
    cur = node ? String(node.parent || '') : ''
  }
  return false
}

// 右键分组新加的工作区挂到那一级下；没点名的节点原样带回。
export function adoptIntoGroup(nodes, ids, parent) {
  const fresh = new Set(ids)
  if (!fresh.size) return nodes
  return nodes.map((node) => (
    node.kind === 'ws' && fresh.has(node.id) ? { ...node, parent } : node
  ))
}

// 改结构之前先补成一张完整的表：没登记的工作区补到最外层，已经移出的丢掉。
export function fullNodes(groups, workspaces) {
  const live = new Set(workspaces.map((ws) => ws.id))
  const seen = new Set()
  const nodes = []
  for (const node of groups) {
    if (!node || (node.kind !== 'group' && node.kind !== 'ws')) continue
    if (!node.id || (node.kind === 'ws' && !live.has(node.id))) continue
    const key = `${node.kind}:${node.id}`
    if (seen.has(key)) continue
    seen.add(key)
    nodes.push({ ...node, parent: node.parent || '' })
  }
  for (const ws of workspaces) {
    if (!seen.has(`ws:${ws.id}`)) nodes.push({ kind: 'ws', id: ws.id, parent: '' })
  }
  return nodes
}

// 模糊匹配按子序列命中，连续与词首命中加分；不命中返回 -1。
export function fuzzyScore(query, text) {
  const needle = String(query || '').trim().toLowerCase()
  const hay = String(text || '').toLowerCase()
  if (!needle) return 0
  if (hay.includes(needle)) return 100 + needle.length * 2 - Math.min(20, hay.indexOf(needle))
  let index = 0
  let score = 0
  let streak = 0
  let prev = -2
  for (let at = 0; at < hay.length && index < needle.length; at += 1) {
    if (hay[at] !== needle[index]) {
      streak = 0
      continue
    }
    score += 1
    if (at === 0 || /[\s/_.-]/.test(hay[at - 1])) score += 4
    if (at === prev + 1) {
      streak += 1
      score += Math.min(streak, 4)
    } else {
      streak = 0
    }
    prev = at
    index += 1
  }
  return index === needle.length ? score : -1
}

// 搜索工作副本：命中的工作副本连同它到最外层的分组一起留下。
export function searchRows(rows, query, textOf) {
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return rows
  const groupById = new Map()
  for (const row of rows) {
    if (row && row.kind === 'group') groupById.set(row.id, row)
  }
  const keep = new Set()
  for (const row of rows) {
    if (!row || row.kind !== 'ws') continue
    const text = String(textOf ? textOf(row.ws, row) : '').toLowerCase()
    if (!tokens.every((token) => fuzzyScore(token, text) >= 0)) continue
    keep.add(row.key)
    let parent = String(row.parent || '')
    const seen = new Set()
    while (parent && !seen.has(parent)) {
      seen.add(parent)
      keep.add(`group:${parent}`)
      const group = groupById.get(parent)
      parent = group ? String(group.parent || '') : ''
    }
  }
  return rows.filter((row) => keep.has(row.key))
}
