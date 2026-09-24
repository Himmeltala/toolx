/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseSymbolMenu.js
 * @Description: 编辑区右键菜单：符号动作、编辑命令、格式化与扩展贡献项合成一张表并分派。
 */

import { reactive } from 'vue'
import { copyText } from '@toolx/web-shared'
import { SYMBOL_MENU } from '../lib/browseMenus'
import { editorHost } from '../../extensions/index.js'
import { runEditorCommand } from '../../editor/core/commandBridge.js'

// 编辑区固定动作，命令经编辑器命令通道执行。
const EDIT_MENU = [
  { action: 'undo', label: '撤销', icon: 'mdi-undo' },
  { action: 'redo', label: '重做', icon: 'mdi-redo' },
  { sep: true },
  { action: 'cut', label: '剪切', icon: 'mdi-content-cut' },
  { action: 'copy', label: '复制', icon: 'mdi-content-copy' },
  { action: 'paste', label: '粘贴', icon: 'mdi-content-paste' },
  { action: 'selectAll', label: '全选', icon: 'mdi-select-all' },
  { sep: true },
]
const EDIT_ACTIONS = new Set(EDIT_MENU.filter((item) => item.action).map((item) => item.action))

export function useBrowseSymbolMenu({ wsId, editorOf, capabilitiesOf, extensions, flash, openRename, openHover, askLocations }) {
  // 右键菜单的位置、词与来源文件行列。
  const symMenu = reactive({ on: false, x: 0, y: 0, path: '', line: 0, character: 0, word: '', items: [] })
  // 扩展贡献的菜单动作：点中时按 action 找回扩展给的执行函数。
  const menuRuns = new Map()

  // 符号动作、编辑动作、格式化与扩展项合成一张菜单。
  function openSymbolMenu(payload) {
    const ctx = {
      wsId: wsId(),
      path: payload.path,
      word: payload.word,
      line: payload.line + 1,
      column: payload.character + 1,
      text: editorOf(payload.path)?.text || '',
    }
    Object.assign(symMenu, {
      x: Math.max(0, Math.min(payload.x, window.innerWidth - 208)),
      y: Math.max(0, Math.min(payload.y, window.innerHeight - 220)),
      path: payload.path,
      line: payload.line,
      character: payload.character,
      word: payload.word,
    })
    const items = []
    if (payload.word) items.push(...SYMBOL_MENU, { sep: true })
    const canFormat =
      !!capabilitiesOf(payload.path).formatting ||
      editorHost.formattersFor(payload.path, extensions.installed).length > 0
    items.push(...EDIT_MENU, {
      action: 'format',
      label: '格式化文档',
      icon: 'mdi-format-align-left',
      disabled: !canFormat,
    })
    menuRuns.clear()
    const contributed = editorHost.menuItems(ctx, extensions.installed)
    if (contributed.length) {
      items.push({ sep: true })
      // 不同扩展的菜单项之间空一行；子菜单的动作也登记进来。
      let lastGroup = ''
      for (const item of contributed) {
        if (lastGroup && item.group !== lastGroup) items.push({ sep: true })
        lastGroup = item.group
        registerMenuRuns(item)
        items.push({
          action: item.action,
          label: item.label,
          icon: item.icon,
          hint: item.hint,
          disabled: item.disabled,
          children: (item.children || []).map((child) => ({
            action: child.action,
            label: child.label,
            icon: child.icon,
            hint: child.hint,
            disabled: child.disabled,
          })),
        })
      }
    }
    symMenu.items = items
    symMenu.on = true
  }

  // 扩展菜单项与子菜单项的执行函数登记到同一张表。
  function registerMenuRuns(item) {
    if (item.run) menuRuns.set(item.action, item.run)
    for (const child of item.children || []) registerMenuRuns(child)
  }

  // 菜单动作分派：扩展项走扩展给的函数，编辑命令走编辑器命令通道，其余是符号动作。
  function runEditorMenu(action) {
    closeSymbolMenu()
    const extRun = menuRuns.get(action)
    if (extRun) {
      extRun()
      return
    }
    if (EDIT_ACTIONS.has(action) || action === 'format') {
      runEditorCommand(symMenu.path, action)
      return
    }
    runSymbol(action)
  }

  function closeSymbolMenu() {
    symMenu.on = false
  }

  // 菜单里的动作：复制本地做，其余交给服务端问语言服务器。
  async function runSymbol(action) {
    const item = {
      path: symMenu.path,
      line: symMenu.line,
      character: symMenu.character,
      word: symMenu.word,
    }
    closeSymbolMenu()
    if (action === 'copyWord') {
      try {
        await copyText(item.word)
        flash(`已复制「${item.word}」`)
      } catch (err) {
        flash(err.message || '复制失败')
      }
      return
    }
    if (action === 'rename') {
      openRename(item)
      return
    }
    if (action === 'hover') {
      await openHover(item.path, item.line, item.character, item.word)
      return
    }
    await askLocations(action, item)
  }

  return { symMenu, openSymbolMenu, runEditorMenu, closeSymbolMenu }
}
