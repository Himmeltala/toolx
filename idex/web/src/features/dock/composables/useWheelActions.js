/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 23:02:56
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:14:17
 * @FilePath: \idex\web\src\features\dock\composables\useWheelActions.js
 * @Description: 功能圆盘的可用项：Dock 视图（含插件视图）与宿主功能，按设置顺序解析。
 */

import { computed } from 'vue'
import { extensionHost } from '../../extensions/index.js'
import { DOCK_VIEWS } from '../lib/views.js'
import { WHEEL_HOST_ACTIONS, normalizeWheelSlots, resolveWheelItems } from '../lib/wheel.js'
import { useDockStore } from '../../../stores/dock.js'
import { useExtensionsStore } from '../../../stores/extensions.js'
import { useSettingsStore } from '../../../stores/settings.js'
import { useShellStore } from '../../../stores/shell.js'
import { useWorkspacesStore } from '../../../stores/workspaces.js'
import { focusDetachedTerminal } from '../../terminal/composables/useDetachedTerminal.js'

export function useWheelActions() {
  const dock = useDockStore()
  const extensions = useExtensionsStore()
  const settings = useSettingsStore()
  const shell = useShellStore()
  const workspaces = useWorkspacesStore()

  const dockViews = computed(() => {
    const builtin = DOCK_VIEWS.map((value) => ({ value }))
    const contributed = extensionHost
      .contributions('dock.views', extensions.installed)
      .filter(({ value }) => value && value.id && value.title && typeof value.load === 'function')
    const seen = new Set()
    const out = []
    for (const { value } of [...builtin, ...contributed]) {
      if (seen.has(value.id)) continue
      let available = true
      if (typeof value.available === 'function') {
        try {
          available = !!value.available(workspaces.current)
        } catch (err) {
          available = false
        }
      }
      if (!available) continue
      seen.add(value.id)
      out.push({
        id: `view:${value.id}`,
        key: value.id,
        kind: 'dock',
        title: value.title,
        icon: value.icon || 'mdi-puzzle-outline',
      })
    }
    return out
  })

  const runners = {
    quickOpen: () => {
      shell.quickOpen = true
    },
    commandPalette: () => {
      shell.commandOpen = true
    },
    workspaceSwitcher: () => shell.triggerWorkspaceSwitcher(),
    toggleSidebar: () => {
      shell.sideOpen = !shell.sideOpen
    },
    settings: () => {
      shell.settingsOpen = true
    },
  }

  const actions = computed(() => [
    ...dockViews.value.map((item) => ({
      ...item,
      run: () => openDockView(item.key),
    })),
    ...WHEEL_HOST_ACTIONS.map((item) => ({
      id: `action:${item.id}`,
      key: item.id,
      kind: 'action',
      title: item.title,
      icon: item.icon,
      run: runners[item.id] || (() => {}),
    })),
  ])

  const defaults = computed(() => [...dockViews.value.map((item) => item.id), 'action:settings'])
  const slots = computed(() => normalizeWheelSlots(settings.get('wheel.slots')))
  const configured = computed(() => {
    const value = settings.get('wheel.items')
    return Array.isArray(value) ? value : []
  })
  const items = computed(() => {
    const picked = resolveWheelItems(actions.value, configured.value, defaults.value)
    const list = picked.length
      ? picked
      : actions.value.filter((item) => defaults.value.includes(item.id))
    return list.slice(0, slots.value)
  })

  function openDockView(id) {
    if (id === 'terminal' && focusDetachedTerminal()) return
    dock.show(id)
  }

  return { actions, defaults, configured, slots, items, openDockView }
}
