/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 01:50:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseEditors.js
 * @Description: 浏览页的页签、编辑器实例、未保存草稿与视图位置，按工作区恢复。
 */
import { computed, nextTick, ref } from 'vue'
import { emitEvent } from '../../extensions/lib/events.js'
import {
  closeTab as closeTabIn,
  moveTab as moveTabIn,
  openTab as openTabIn,
  tabOf,
  updateTab,
} from '../lib/browseTabs.js'

export function useBrowseEditors({ kept, refreshDiagnostics, onLoaded, onNavigate, position }) {
  // 打开过的文件各占一个页签，每个页签一个编辑器实例：草稿、视图与滚动都留在各自那份里。
  const tabs = ref(kept ? kept.tabs : [])
  const activePath = ref(kept ? kept.active : '')
  const drafts = new Map(kept && kept.drafts ? kept.drafts : [])
  // 按文件路径记编辑器视图位置；跨工作区切换时随工作区 session 保存，恢复时按同一路径取回。
  const views = new Map(Object.entries(kept?.views || {}))
  const editors = new Map()
  // 编辑器实例是普通 Map，挂上或摘下来时靠这个序号让依赖它的计算属性重算。
  const editorVersion = ref(0)
  const activeTab = computed(() => tabOf(tabs.value, activePath.value))

  // 页签与编辑器实例对起来：挂载时登记，卸载时按挂载时那个路径注销。
  // 模板 ref 每次渲染都会调用；实例没变时不动序号，免得触发下一轮渲染。
  function setEditor(path, el) {
    const before = editors.get(path) || null
    if (el) editors.set(path, el)
    else editors.delete(path)
    if (before !== (el || null)) editorVersion.value += 1
  }

  function editorOf(path) {
    return editors.get(path) || null
  }

  // 换走时把还活着的编辑器里的草稿取出来；还没读过内容的页签不动，草稿本来就还在。
  function takeDrafts() {
    for (const tab of tabs.value) {
      const editor = editorOf(tab.path)
      if (!editor || !editor.path) continue
      if (editor.dirty) drafts.set(tab.path, editor.text)
      else drafts.delete(tab.path)
    }
  }

  // 回到旧页签：文件读进来之后把草稿放回去，未保存标记跟着回来。
  // 磁盘上已经是这份草稿时不用放，标记也要落回干净，别留着一个假的未保存。
  function restoreDraft(path, editor) {
    const text = drafts.get(path)
    if (text !== undefined && editor.text !== text) editor.restore(text)
    setDirty(path, editor.dirty)
  }

  // 取走所有已加载编辑器的视图位置；关掉的页签不再保留，避免旧路径越积越多。
  function takeViews() {
    const live = new Set(tabs.value.map((tab) => tab.path))
    for (const path of [...views.keys()]) {
      if (!live.has(path)) views.delete(path)
    }
    for (const tab of tabs.value) {
      const editor = editorOf(tab.path)
      if (!editor || !editor.path || typeof editor.getViewState !== 'function') continue
      const state = editor.getViewState()
      if (state) views.set(tab.path, state)
      else views.delete(tab.path)
    }
    return Object.fromEntries(views)
  }

  // 读一个新挂上来的编辑器：带上草稿与该文件上次的视图位置。
  async function loadEditor(path, editor, line = 0, column = 0) {
    if (!(await editor.open(path, line, column, line ? null : views.get(path) || null))) return false
    restoreDraft(path, editor)
    if (onLoaded) onLoaded(path)
    return true
  }

  function setDirty(path, on) {
    const tab = tabOf(tabs.value, path)
    if (!tab || tab.dirty === on) return
    tabs.value = updateTab(tabs.value, path, { dirty: on })
  }

  // 跳走之前把现在的位置交出去，调用方拿去记前进后退历史。
  function markNavigation() {
    if (!onNavigate || !position) return
    onNavigate(position())
  }

  // 打开文件：已经开着就切过去，草稿、视图与滚动都还留在那个实例里；没开过就新加一个页签。
  async function show(node, line = 0, { record = true, column = 0 } = {}) {
    if (record) markNavigation()
    const found = tabOf(tabs.value, node.path)
    if (!found) {
      tabs.value = openTabIn(tabs.value, node)
      emitEvent('file.opened', { path: node.path, size: node.size })
    }
    else if (node.size !== undefined && node.size !== found.size) {
      tabs.value = updateTab(tabs.value, node.path, { size: node.size })
    }
    activePath.value = node.path
    await nextTick()
    const editor = editorOf(node.path)
    // 过大文件只有下载占位，没有编辑器可开。
    if (!editor) return
    refreshDiagnostics(node.path)
    // 实例还没读过内容（新页签、回到旧页签，或刚从过大文件的占位换回编辑器），读一遍。
    if (!editor.path) {
      await loadEditor(node.path, editor, line, column)
      return
    }
    if (!line) return
    // 文件已经在看：直接定位。重读会把编辑器换成加载态再挂回来，看起来闪一下。
    editor.locate(line, column)
  }

  // 点开另一个页签：回到旧工作区时只读过停着的那一个，其余的等点到再读。
  async function activate(tab, { record = true } = {}) {
    if (record) markNavigation()
    activePath.value = tab.path
    await nextTick()
    const editor = editorOf(tab.path)
    if (!editor || editor.path) return
    await loadEditor(tab.path, editor)
    refreshDiagnostics(tab.path)
  }

  // 关页签：没保存的问一句再关，关的是当前就停到旁边那个。
  async function closeTab(tab) {
    const editor = editorOf(tab.path)
    if (editor && editor.dirty && !(await editor.confirmLeave())) return
    const before = activePath.value
    const result = closeTabIn(tabs.value, tab.path, before)
    tabs.value = result.tabs
    drafts.delete(tab.path)
    views.delete(tab.path)
    if (result.active !== before) activePath.value = result.active
    emitEvent('file.closed', { path: tab.path })
  }

  // 长按页签拖动后换位置，活动页签与编辑器实例都按路径跟，不受影响。
  function moveTab(from, to) {
    tabs.value = moveTabIn(tabs.value, from, to)
  }

  return {
    tabs,
    activePath,
    activeTab,
    drafts,
    editorOf,
    editorVersion,
    setEditor,
    takeDrafts,
    takeViews,
    restoreDraft,
    setDirty,
    show,
    activate,
    closeTab,
    moveTab,
  }
}
