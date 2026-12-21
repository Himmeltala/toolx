/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\dock\composables\useDockViews.js
 * @Description: Dock 视图清单与插件视图解析：浮动 Dock 与内嵌 Dock 共用一份。
 */
import { computed, defineAsyncComponent, provide } from 'vue'
import {
  EXTENSION_SERVICES_KEY,
  extensionServices,
  extensionServicesFor,
} from '../../extensions/lib/services.js'
import { extensionHost } from '../../extensions/index.js'
import { focusDetachedTerminal } from '../../terminal/composables/useDetachedTerminal'
import { useDockStore } from '../../../stores/dock'
import { useExtensionsStore } from '../../../stores/extensions'
import { useSettingsStore } from '../../../stores/settings'
import { DOCK_VIEWS } from '../lib/views'

export function useDockViews(wsRef, viewIdsRef = null) {
  const dock = useDockStore()
  const extensions = useExtensionsStore()
  const settings = useSettingsStore()
  // 插件也能往 Dock 放视图，形状同 DOCK_VIEWS；条目上带着所属插件，视图要用它读设置。
  const contributedEntries = computed(() =>
    extensionHost
      .contributions('dock.views', extensions.installed)
      // 再挡一次坏条目。
      .filter(({ value }) => value && value.id && value.title && typeof value.load === 'function'),
  )
  const contributed = computed(() => contributedEntries.value.map(({ value }) => value))
  const activeEntry = computed(() =>
    contributedEntries.value.find(({ value }) => value.id === dock.view),
  )
  // 插件视图用 inject(EXTENSION_SERVICES_KEY) 拿 idex 能力；新写的视图也可以直接用 services prop。
  // 每个插件拿自己那份：事件有命名空间，宿主能力是同一组。
  const activeServices = computed(() =>
    activeEntry.value ? extensionServicesFor(activeEntry.value.extension.id) : extensionServices(),
  )
  // services 只给插件视图；内置视图没有这个 prop，别落成多余的 DOM 属性。
  const activeContributed = computed(() =>
    contributed.value.some((item) => item.id === dock.view),
  )
  provide(EXTENSION_SERVICES_KEY, () => activeServices.value)
  const allViews = computed(() => [...DOCK_VIEWS, ...contributed.value])
  const views = computed(() => {
    const available = allViews.value.filter((item) =>
      typeof item.available === 'function' ? item.available(wsRef.value) : true,
    )
    const ids = viewIdsRef ? viewIdsRef.value : null
    if (!Array.isArray(ids)) return available
    const byId = new Map(available.map((item) => [item.id, item]))
    return ids.map((id) => byId.get(id)).filter(Boolean)
  })
  const asyncViews = new Map()
  const asyncEntries = new Map()
  function asyncOf(cache, id, load) {
    if (!cache.has(id)) cache.set(id, defineAsyncComponent(load))
    return cache.get(id)
  }
  function entryOf(item) {
    if (!item.entry) return null
    return asyncOf(asyncEntries, item.id, item.entry)
  }
  const activeView = computed(() => views.value.find((item) => item.id === dock.view) || null)
  const currentView = computed(() =>
    activeView.value && activeView.value.load
      ? asyncOf(asyncViews, activeView.value.id, activeView.value.load)
      : null,
  )
  const activeSettings = computed(() =>
    activeEntry.value ? settings.settingsFor(activeEntry.value.extension.id) : undefined,
  )

  function openView(id) {
    // 终端在独立窗口时，点入口只把那个窗口叫到前面，不在主窗口再开一份。
    if (id === 'terminal' && focusDetachedTerminal()) return
    dock.show(id)
  }

  return {
    dock,
    views,
    activeView,
    currentView,
    activeContributed,
    activeServices,
    activeSettings,
    entryOf,
    openView,
  }
}
