/*
 * @Author: Himmeltala
 * @Date: 2026-11-25 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\stores\terminals.js
 * @Description: 跨工作区的终端组与会话表；xterm、连接与 DOM 都由这里持有，切页签不销毁。
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { api } from '../utils/api'
import {
  hasAnyTerminal,
  layoutOf,
  layoutWsOf,
  mergeLayouts,
  rememberWsNames,
  resolveView,
} from '../features/terminal/lib/groups'

let slotSeq = 0
let groupSeq = 0

function emptyGroup(id, wsId, created = 0) {
  return { id, wsId, created, items: [], activeKey: '' }
}

export const useTerminalsStore = defineStore('terminals', () => {
  // groupId -> { id, wsId, items: [slot], activeKey }
  const groups = reactive({})
  // Dock 当前查看哪一组；独立窗口单独存，不能和主窗口同步查看目标。
  const detached = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).has('detached-terminal')
  const viewGroupId = useLocalStorage(detached ? 'idex.detached-view-group' : 'idex.dock-view-group', '')
  // 用户改过的终端名，按会话 id 记，刷新接回会话时还叫这个名字。
  const names = useLocalStorage('idex.terminal-names', {})
  // 给终端组起的名字，按组 id 记，不改左侧列表的工作区别名。
  const groupNames = useLocalStorage('idex.terminal-group-names', {})
  // 组的持久化布局：服务端只按工作区给会话，靠它把会话分回原来的组。
  const layouts = useLocalStorage('idex.terminal-groups', [])
  // 工作区显示名的缓存：工作副本移出列表后终端组还留着，组名不能跟着一起没。
  const wsNames = useLocalStorage('idex.terminal-ws-names', {})

  // 这个窗口已经接回/建过组的工作区；写布局时只覆盖这些工作区。
  const loadedWs = new Set()
  // 结构变化才写布局；终端输出与状态变化不在这里。
  const layoutSnapshot = computed(() => layoutOf(groups))
  watch(layoutSnapshot, (value) => {
    // 分离时主窗口会清空本地组；别把已经存下的布局也清掉，独立窗口要靠它接回。
    if (!value.length) return
    layouts.value = mergeLayouts(layouts.value, value, loadedWs)
  })

  // 记下工作区的显示名，只留还在组里或布局里的：移出列表的那些要靠它继续显示组名。
  function rememberWorkspaces(list) {
    const used = new Set()
    for (const found of Object.values(groups)) if (found.wsId) used.add(found.wsId)
    for (const entry of layouts.value || []) if (entry && entry.wsId) used.add(entry.wsId)
    const { names, changed } = rememberWsNames(wsNames.value, list, used)
    if (changed) wsNames.value = names
  }

  function nextCreated(wsId) {
    let max = 0
    for (const found of Object.values(groups)) {
      if (found.wsId === wsId) max = Math.max(max, Number(found.created) || 0)
    }
    return max + 1
  }

  function ensureGroup(id, wsId, created = 0) {
    if (!id) return null
    if (!groups[id]) groups[id] = reactive(emptyGroup(id, wsId, created || nextCreated(wsId)))
    return groups[id]
  }

  function groupsOf(wsId) {
    return Object.values(groups).filter((found) => found.wsId === wsId)
  }

  // 同一工作区下按创建顺序找第一个有终端的组。
  function firstGroup(wsId) {
    return groupsOf(wsId).find((found) => found.items.length) || null
  }

  function wsOf(groupId) {
    if (!groupId) return ''
    return groups[groupId]?.wsId || layoutWsOf(layouts.value, groupId)
  }

  // 改终端组名：只影响终端面板这一处。
  function renameGroup(groupId, text) {
    const name = String(text || '').trim().slice(0, 40)
    if (!groupId || !name) return
    groupNames.value = { ...groupNames.value, [groupId]: name }
  }

  // 改终端名：本地立即生效，有会话 id 就一并记下来。
  function renameSlot(key, text) {
    const name = String(text || '').trim().slice(0, 40)
    if (!name) return
    for (const found of Object.values(groups)) {
      const slot = found.items.find((item) => item.key === key)
      if (!slot) continue
      slot.title = name
      slot.renamed = true
      if (slot.id) names.value = { ...names.value, [slot.id]: name }
      return
    }
  }

  function setView(groupId) {
    viewGroupId.value = groupId || ''
  }

  // 拖拽调整终端组顺序；重建对象键顺序，让布局快照按新顺序落盘。
  function moveGroup(groupId, targetId, after = false) {
    if (!groupId || !targetId || groupId === targetId) return false
    const moving = groups[groupId]
    const target = groups[targetId]
    if (!moving || !target) return false
    const entries = Object.entries(groups).filter(([id]) => id !== groupId)
    const at = entries.findIndex(([id]) => id === targetId)
    if (at < 0) return false
    entries.splice(after ? at + 1 : at, 0, [groupId, moving])
    for (const key of Object.keys(groups)) delete groups[key]
    for (const [id, value] of entries) groups[id] = value
    return true
  }

  // 拖拽调整同一终端组内的终端顺序；数组顺序同时决定标签顺序与布局落盘顺序。
  function moveSlot(groupId, key, targetKey, after = false) {
    const found = groups[groupId]
    if (!found || !key || !targetKey || key === targetKey) return false
    const from = found.items.findIndex((item) => item.key === key)
    if (from < 0 || !found.items.some((item) => item.key === targetKey)) return false
    const [slot] = found.items.splice(from, 1)
    const at = found.items.findIndex((item) => item.key === targetKey)
    found.items.splice(after ? at + 1 : at, 0, slot)
    return true
  }

  // 调用方实际该显示哪组：查看组失效时回落到当前工作区的第一组。
  function shown(currentId) {
    const next = resolveView(viewGroupId.value, currentId, groups)
    if (next !== viewGroupId.value) viewGroupId.value = next
    return next
  }

  // 读的时候不建组：渲染期改响应式状态会触发多余的更新。
  function list(groupId) {
    return groups[groupId]?.items || []
  }

  function activeSlot(groupId) {
    const found = groups[groupId]
    if (!found) return null
    return found.items.find((item) => item.key === found.activeKey) || found.items[0] || null
  }

  function makeSlot(wsId, dir = '') {
    slotSeq += 1
    return reactive({
      key: `term-${slotSeq}`,
      wsId,
      // 新开时的起始目录（工作副本相对路径）；接回的旧会话不带。
      dir: String(dir || ''),
      id: '',
      title: '终端',
      // 用户改过名字之后，重连拿到的 shell 名不再覆盖它。
      renamed: false,
      status: 'connecting',
      // 服务端拒绝或连接出错时的提示，由面板用空状态显示。
      error: '',
      since: 0,
      term: null,
      fit: null,
      el: null,
      conn: null,
      search: null,
      webgl: null,
    })
  }

  function slotFromSession(wsId, item) {
    const slot = makeSlot(wsId)
    slot.id = item.id
    slot.title = names.value?.[item.id] || item.title || '终端'
    slot.renamed = !!names.value?.[item.id]
    slot.status = item.done ? 'exited' : 'running'
    return slot
  }

  function nextGroupId() {
    groupSeq += 1
    return `grp-${Date.now().toString(36)}-${groupSeq}`
  }

  function groupForWs(wsId) {
    return Object.values(groups).find((found) => found.wsId === wsId) || null
  }

  // 新建一个终端组并带一个终端；该工作区的第一组沿用工作区 id，方便接回旧布局。
  // 有空组就复用它的 id，但删除后重新插入，保证新组始终排在最后。
  function createGroup(wsId, dir = '') {
    if (!wsId) return null
    loadedWs.add(wsId)
    const own = groupsOf(wsId)
    const empty = own.find((found) => !found.items.length)
    let id
    if (empty) {
      id = empty.id
      delete groups[id]
    } else {
      id = own.length ? nextGroupId() : wsId
    }
    const found = ensureGroup(id, wsId, nextCreated(wsId))
    const slot = makeSlot(wsId, dir)
    found.items.push(slot)
    found.activeKey = slot.key
    viewGroupId.value = id
    return found
  }

  function createSlot(groupId, dir = '') {
    const found = groups[groupId]
    if (!found) return null
    loadedWs.add(found.wsId)
    const slot = makeSlot(found.wsId, dir)
    found.items.push(slot)
    found.activeKey = slot.key
    viewGroupId.value = groupId
    return slot
  }

  // 插件按工作区开终端：已有组就加一个标签，没有才建第一组。
  function openTerminal(wsId, dir = '') {
    const found = groupForWs(wsId)
    if (found) {
      createSlot(found.id, dir)
      return found.id
    }
    return createGroup(wsId, dir)?.id || ''
  }

  // 刷新页面后界面是空的，但服务端的 PTY 还活着；按本地布局把会话接回各分组。
  // 同一工作区并发接回时共用一次请求，免得把同一批会话接成两份。
  const restoring = new Map()
  function restore(wsId) {
    if (!wsId) return Promise.resolve([])
    if (restoring.has(wsId)) return restoring.get(wsId)
    const task = (async () => {
      let sessions = []
      try {
        const data = await api.terminalSessions(wsId)
        sessions = Array.isArray(data?.sessions) ? data.sessions : []
        // 请求成功才算这组工作区的会话已经接回，之后才允许覆盖它的布局。
        loadedWs.add(wsId)
      } catch (err) {
        // 取不到列表就当作没有会话，交给调用方决定要不要新建。
      }
      const known = new Set()
      for (const found of Object.values(groups)) {
        for (const slot of found.items) if (slot.id) known.add(slot.id)
      }
      const available = sessions.filter((item) => item && item.id && !known.has(item.id))
      const byId = new Map(available.map((item) => [item.id, item]))
      const used = new Set()
      const saved = layouts.value.filter((entry) => entry && entry.id && entry.wsId === wsId)
      for (const entry of saved) {
        const items = (entry.ids || []).map((id) => byId.get(id)).filter(Boolean)
        if (!items.length) continue
        const created = Number.isFinite(Number(entry.created)) && Number(entry.created) > 0
          ? Number(entry.created)
          : nextCreated(wsId)
        const found = ensureGroup(entry.id, wsId, created)
        for (const item of items) {
          if (used.has(item.id)) continue
          used.add(item.id)
          found.items.push(slotFromSession(wsId, item))
        }
        const active = found.items.find((slot) => slot.id === entry.active)
        found.activeKey = active ? active.key : found.items[0].key
      }
      // 布局里没有的会话（新开、旧版本留下的）统一放进工作区第一组。
      const extra = available.filter((item) => !used.has(item.id))
      if (extra.length) {
        const found = ensureGroup(wsId, wsId)
        for (const item of extra) found.items.push(slotFromSession(wsId, item))
        if (!found.activeKey) found.activeKey = found.items[0].key
      }
      for (const found of groupsOf(wsId)) {
        if (found.items.length && !found.items.some((slot) => slot.key === found.activeKey)) {
          found.activeKey = found.items[0].key
        }
      }
      return groupsOf(wsId)
    })()
    restoring.set(wsId, task)
    task.finally(() => restoring.delete(wsId))
    return task
  }

  // 刷新后把每个工作区的会话都接回来：Dock 的分组标签按本地组渲染，
  // 只接当前工作区的话，别的分组会整组消失。
  const restoredAll = ref(false)
  async function restoreAll(workspaces) {
    rememberWorkspaces(workspaces)
    if (restoredAll.value) return
    const listed = (workspaces || [])
      .map((item) => (typeof item === 'string' ? item : item && item.id))
      .filter(Boolean)
    // 移出列表的工作副本，它的终端组还在布局里，会话可能也还活着，一并接回来。
    const saved = (layouts.value || [])
      .map((entry) => entry && entry.wsId)
      .filter(Boolean)
    const ids = [...new Set([...listed, ...saved])]
    if (!ids.length) return
    restoredAll.value = true
    await Promise.all(ids.map((id) => restore(id)))
  }

  // 每次加载只自动补一次：头一回打开面板、且哪都没有终端时才建。
  // 之后切换工作区不再自动建，等用户点 +。
  const bootstrapped = ref(false)
  function bootstrap(wsId) {
    if (bootstrapped.value || !wsId) return null
    bootstrapped.value = true
    if (hasAnyTerminal(groups)) return null
    return createGroup(wsId)
  }

  function setActive(groupId, key) {
    const found = groups[groupId]
    if (!found || !found.items.some((item) => item.key === key)) return
    found.activeKey = key
    viewGroupId.value = groupId
  }

  async function closeSlot(groupId, key) {
    const found = groups[groupId]
    if (!found) return
    const index = found.items.findIndex((item) => item.key === key)
    if (index < 0) return
    const slot = found.items[index]
    slot.conn?.close()
    slot.term?.dispose()
    if (slot.id) {
      api.terminalClose(found.wsId, slot.id).catch(() => {})
    }
    found.items.splice(index, 1)
    if (!found.items.length) {
      found.activeKey = ''
      return
    }
    if (found.activeKey === key) {
      found.activeKey = found.items[Math.max(0, index - 1)].key
    }
  }

  // 工作区被移出：断连接、销毁终端，再把这一组从表里删掉。
  function disposeGroup(groupId) {
    const found = groups[groupId]
    if (!found) return
    for (const slot of found.items) {
      slot.conn?.close()
      slot.term?.dispose()
    }
    if (viewGroupId.value === groupId) viewGroupId.value = ''
    delete groups[groupId]
  }

  // 移除一个终端组：本地标签与服务端会话一起关掉，组名一并清掉。
  async function removeGroup(groupId) {
    const found = groups[groupId]
    if (!found) return
    const wsId = found.wsId
    const ids = found.items.map((item) => item.id).filter(Boolean)
    disposeGroup(groupId)
    if (groupNames.value[groupId]) {
      const next = { ...groupNames.value }
      delete next[groupId]
      groupNames.value = next
    }
    await Promise.all(ids.map((id) => api.terminalClose(wsId, id).catch(() => {})))
  }

  function disposeAll() {
    for (const found of Object.values(groups)) {
      for (const slot of found.items) {
        slot.conn?.close()
        slot.term?.dispose()
      }
    }
    // 整表删掉，布局快照变空后不会写回，分离窗口还能按原布局接回。
    for (const id of Object.keys(groups)) delete groups[id]
  }

  return {
    groups,
    viewGroupId,
    groupNames,
    wsNames,
    layouts,
    rememberWorkspaces,
    list,
    activeSlot,
    firstGroup,
    wsOf,
    createGroup,
    createSlot,
    openTerminal,
    bootstrap,
    restore,
    restoreAll,
    setActive,
    setView,
    moveGroup,
    moveSlot,
    renameSlot,
    renameGroup,
    shown,
    closeSlot,
    removeGroup,
    disposeGroup,
    disposeAll,
  }
})
