/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:17:44
 * @FilePath: \idex\web\src\composables\useExtensionHost.js
 * @Description: 插件宿主接线：界面桥接、工作区与编辑器入口、内置命令与命令互调。
 */

import { watch } from 'vue'
import { useThemeToggle } from '@toolx/web-shared/theme'
import { rememberTheme } from '../plugins/vuetify'
import { extensionCommands, extensionHost } from '../features/extensions/index.js'
import { setExtensionServices } from '../features/extensions/lib/services.js'
import { createUiBridge } from '../features/extensions/lib/ui.js'
import { activeFile } from '../features/browse/lib/activeFile.js'
import { activeEditorSelection, applyActiveEditorEdit } from '../features/editor/lib/activeEditor.js'
import { useCommandsStore } from '../stores/commands'
import { usePreferencesStore } from '../stores/preferences'
import { useSettingsStore } from '../stores/settings'
import { useShellStore } from '../stores/shell'
import { useWorkspacesStore } from '../stores/workspaces'
import { useTerminalsStore } from '../stores/terminals'
import { useDockStore } from '../stores/dock'
import { useExtensionsStore } from '../stores/extensions'
import { notify, progress } from '../utils/notice'

export function useExtensionHost() {
  const { theme, toggle: toggleTheme, setTheme } = useThemeToggle({ rememberTheme })
  // 插件界面桥接：主题快照与切换、弹层层级与样式注入，随应用一起常驻。
  const ui = createUiBridge(theme, { setTheme })
  const commands = useCommandsStore()
  const preferences = usePreferencesStore()
  const settings = useSettingsStore()
  const shell = useShellStore()
  const workspaces = useWorkspacesStore()
  const terminals = useTerminalsStore()
  const dock = useDockStore()
  const extensions = useExtensionsStore()
  const sidebarListeners = new Set()
  const dockListeners = new Set()

  function openFile(path, line = 0) {
    const target = String(path || '')
    if (!target) return
    preferences.activeTab = 'browse'
    preferences.pendingOpen = { path: target, line: Number(line) || 0, seq: Date.now() }
  }

  function commandList() {
    return [...commands.items, ...extensionCommands.list(extensions.installed)]
  }

  setExtensionServices({
    notify: (input, color = 'info') => {
      if (typeof input === 'string') {
        return notify({ message: input, level: color, source: { kind: 'host', id: 'idex' } })
      }
      return notify({ ...(input || {}), source: (input && input.source) || { kind: 'host', id: 'idex' } })
    },
    progress: {
      start: (options = {}) => {
        const input = typeof options === 'string' ? { title: options } : { ...(options || {}) }
        return progress.start({ ...input, source: input.source || { kind: 'host', id: 'idex' } })
      },
    },
    openFile,
    // 工作区快照：插件不用自己拼路径，按 id 或当前项取。
    workspace: {
      current: () => workspaces.current,
      list: () =>
        workspaces.workspaces.map(({ id, root, alias, vcs }) => ({
          id,
          root,
          alias: alias || '',
          vcs,
        })),
      select: (id) => {
        const target = String(id || '')
        if (!target || !workspaces.workspaces.some((item) => item.id === target)) return false
        preferences.activeTab = 'changes'
        workspaces.select(target)
        return true
      },
      refresh: () => workspaces.refresh(),
      add: (root) => workspaces.addWorkspace(root),
      scan: (root) => workspaces.scanWorkspaces(root),
      remove: (id) => workspaces.removeWorkspace(id),
      removeMany: (ids) => workspaces.removeWorkspaces(ids),
      groups: () => workspaces.groups,
      setGroups: (nodes) => workspaces.setGroups(nodes),
    },
    editor: {
      active: () => activeFile.value,
      open: (path, line = 0) => openFile(path, line),
      // 当前选区与替换：浏览页挂载时登记，没开编辑器时选择为空、改写抛错。
      selection: () => activeEditorSelection(),
      applyEdit: (range, text) => applyActiveEditorEdit(range, text),
    },
    // 按工作区与目录新开终端：目录是工作副本相对路径，空串就用根。
    terminal: {
      open: ({ wsId, dir = '' } = {}) => {
        const target = wsId || workspaces.currentId
        if (!target) throw new Error('先选一个工作区')
        terminals.openTerminal(target, dir)
        dock.show('terminal')
      },
    },
    // 命令互相调用走这一份；id 与命令面板里看到的一致。
    commands: {
      list: commandList,
      execute: async (id, args = {}) => {
        const hit = commandList().find((item) => item.id === id)
        if (!hit) throw new Error(`没有这个命令：${id}`)
        return hit.run(args)
      },
    },
    // 宿主设置只读入口：插件自己的设置在 ctx.settings 里。
    settings: { host: { get: (key) => settings.get(key) } },
    // 布局插件替换积木时用它控制宿主外壳与浮层状态。
    layout: {
      sidebar: {
        isOpen: () => !!shell.sideOpen,
        open: () => {
          shell.sideOpen = true
        },
        close: () => {
          shell.sideOpen = false
        },
        toggle: () => {
          shell.sideOpen = !shell.sideOpen
        },
        onChange: (callback) => {
          if (typeof callback !== 'function') return () => {}
          sidebarListeners.add(callback)
          return () => sidebarListeners.delete(callback)
        },
      },
      settings: {
        open: () => {
          shell.settingsOpen = true
        },
        close: () => {
          shell.settingsOpen = false
        },
      },
      commandPalette: {
        open: () => {
          shell.commandOpen = true
        },
        close: () => {
          shell.commandOpen = false
        },
      },
      quickOpen: {
        open: () => {
          shell.quickOpen = true
        },
        close: () => {
          shell.quickOpen = false
        },
      },
      workspaceSwitcher: {
        open: () => {
          shell.workspaceSwitcher = true
        },
        close: () => {
          shell.workspaceSwitcher = false
        },
      },
      dock: {
        isOpen: () => !!dock.open,
        current: () => dock.view || '',
        show: (id = 'terminal') => dock.show(id),
        toggle: (id = 'terminal') => dock.toggle(id),
        close: () => {
          dock.open = false
        },
        onChange: (callback) => {
          if (typeof callback !== 'function') return () => {}
          dockListeners.add(callback)
          return () => dockListeners.delete(callback)
        },
      },
    },
    ui,
  })
  watch(
    () => !!shell.sideOpen,
    (open) => {
      for (const callback of [...sidebarListeners]) {
        try {
          callback(open)
        } catch (err) {
          console.warn('[idex] 侧栏状态回调出错', err)
        }
      }
    },
  )

  watch(
    () => [!!dock.open, dock.view || ''],
    ([open, view]) => {
      for (const callback of [...dockListeners]) {
        try {
          callback(open, view)
        } catch (err) {
          console.warn('[idex] Dock 状态回调出错', err)
        }
      }
    },
  )

  // 插件加载得比界面早，这里补一次完整上下文。
  extensionHost.reactivate()

  // 内置命令：快速打开的 > 模式先列这一批，再接插件提供的命令。
  commands.register([
    {
      id: 'idex.quickOpen.open',
      label: '快速打开',
      description: '按文件名、符号或命令快速查找',
      icon: 'mdi-file-search-outline',
      run: () => {
        shell.quickOpen = true
      },
    },
    {
      id: 'idex.workspace.switch',
      label: '切换工作副本',
      description: '打开最近工作副本切换面板',
      icon: 'mdi-swap-horizontal',
      run: () => shell.triggerWorkspaceSwitcher(),
    },
    {
      id: 'idex.theme.toggle',
      label: '切换深浅色',
      description: '在浅色与深色之间切换',
      icon: 'mdi-theme-light-dark',
      run: () => toggleTheme(),
    },
    {
      id: 'idex.sidebar.toggle',
      label: '切换侧栏',
      description: '显示或收起左侧工作副本栏',
      icon: 'mdi-dock-left',
      run: () => {
        shell.sideOpen = !shell.sideOpen
      },
    },
    {
      id: 'idex.settings.open',
      label: '打开设置',
      description: '编辑器、终端、快捷键与圆盘设置',
      icon: 'mdi-cog-outline',
      run: () => {
        shell.settingsOpen = true
      },
    },
    {
      id: 'idex.palette.open',
      label: '打开命令面板',
      description: '列出内置命令与插件命令',
      icon: 'mdi-console-line',
      run: () => {
        shell.commandOpen = true
      },
    },
    {
      id: 'idex.terminal.toggle',
      label: '显示/收起终端',
      description: '打开或收起 Dock 里的终端面板',
      icon: 'mdi-console',
      run: () => {
        if (workspaces.currentId) dock.toggle('terminal')
      },
    },
  ])
}
