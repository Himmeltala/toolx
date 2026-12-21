/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 10:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\terminal\lib\groups.js
 * @Description: 终端分组：组名、组数量、查看组回落与持久化布局。
 */

// 工作区显示名：有别名用别名，否则用目录名。
export function displayName(ws) {
  if (!ws) return ''
  if (ws.alias) return ws.alias
  const parts = String(ws.root || '').split('/').filter(Boolean)
  return parts[parts.length - 1] || String(ws.root || '')
}

// 工作副本移出列表后的兜底组名：记下过名字就用记下的，都没有才用这句。
const GONE_LABEL = '已移出'

// 工作区显示名的缓存：移出列表的工作副本，终端组还得靠它显示组名。
// 只留组或布局里还在用的那些，顺带补上新见到的名字；返回有没有变动，没变就别写回本地。
export function rememberWsNames(prev, list, used) {
  const keep = new Set(used || [])
  for (const ws of list || []) if (ws && ws.id) keep.add(ws.id)
  const names = {}
  let changed = false
  for (const [id, name] of Object.entries(prev || {})) {
    if (!keep.has(id)) {
      changed = true
      continue
    }
    names[id] = name
  }
  for (const ws of list || []) {
    const name = displayName(ws)
    if (!ws || !ws.id || !name || names[ws.id] === name) continue
    names[ws.id] = name
    changed = true
  }
  return { names, changed }
}

// 只列有终端的组，按组表自身顺序排，支持跨工作区拖拽。
// 工作副本移出列表只是不显示，目录还在，它名下的终端组照列不误。
// 组名优先用改过的名字，没改过就用工作区名；同一工作区第二组起带序号。
export function groupRows(groups, workspaces, names, wsNames) {
  const wsById = new Map((workspaces || []).map((ws) => [ws.id, ws]))
  const own = Object.values(groups || {}).filter((found) => (found.items?.length || 0) > 0)
  // 默认组名按创建顺序编号，拖拽改变显示顺序后名字不跟着位置变；
  // 按 wsId 归堆，工作区还在不在列表里都一样编号。
  const byWs = new Map()
  for (const found of own) {
    const list = byWs.get(found.wsId) || []
    list.push(found)
    byWs.set(found.wsId, list)
  }
  const ordinals = new Map()
  for (const [wsId, list] of byWs) {
    const ordered = [...list].sort(
      (left, right) => (Number(left.created) || 0) - (Number(right.created) || 0),
    )
    ordinals.set(wsId, new Map(ordered.map((found, index) => [found.id, index])))
  }
  return own.map((found) => {
    const ws = wsById.get(found.wsId)
    const index = ordinals.get(found.wsId)?.get(found.id) || 0
    const base = displayName(ws) || wsNames?.[found.wsId] || GONE_LABEL
    const fallback = index === 0 ? base : `${base} ${index + 1}`
    return {
      groupId: found.id,
      wsId: found.wsId,
      // 工作区已经不在列表里：组名后面给个提示，说明终端为什么还留着。
      gone: !wsById.has(found.wsId),
      name: names?.[found.id] || fallback,
      count: found.items.length,
    }
  })
}

// 只有所有工作区都没终端时，打开面板才自动建一个；之后一律等用户点 +。
export function hasAnyTerminal(groups) {
  return Object.values(groups || {}).some((found) => (found?.items?.length || 0) > 0)
}

// Dock 当前该显示哪一组：查看组还有终端就用它，否则回到当前工作区的第一组。
export function resolveView(viewGroupId, currentId, groups) {
  const found = viewGroupId ? groups?.[viewGroupId] : null
  if (found?.items?.length) return viewGroupId
  const own = Object.values(groups || {}).find(
    (item) => item.wsId === currentId && (item.items?.length || 0) > 0,
  )
  return own?.id || ''
}

// 组的持久化布局：组 id、所属工作区、会话 id 与当前标签的会话 id。
// 刷新后服务端只按工作区给会话，靠这份布局把会话分回原来的组。
export function layoutOf(groups) {
  return Object.values(groups || {}).map((found) => {
    const active = (found.items || []).find((item) => item.key === found.activeKey)
    return {
      id: found.id,
      wsId: found.wsId,
      created: Number(found.created) || 0,
      ids: (found.items || []).map((item) => item.id).filter(Boolean),
      active: (active && active.id) || '',
    }
  })
}

// 布局里的组属于哪个工作区；组可能还没接回本地，先查布局。
export function layoutWsOf(layouts, groupId) {
  const hit = (layouts || []).find((entry) => entry && entry.id === groupId)
  return hit?.wsId || ''
}

// 只替换已经接回本窗口的工作区的布局，别的工作区原样保留。
// 独立窗口只接了它那一组，不合并就会把主窗口别的分组从布局里抹掉。
export function mergeLayouts(saved, snapshot, loadedWs) {
  const loaded = new Set(loadedWs || [])
  const kept = (saved || []).filter((entry) => entry && !loaded.has(entry.wsId))
  return [...kept, ...(snapshot || [])]
}
