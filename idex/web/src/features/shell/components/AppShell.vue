<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 20:56:49
 * @FilePath: \idex\web\src\features\shell\components\AppShell.vue
 * @Description: 布局宿主：把宿主积木交给当前布局插件，未选或加载失败时回落到内置布局。
-->
<template>
  <component
    :is="layoutComponent"
    :blocks="blocks"
    :services="services"
    :settings="layoutSettings"
  />
</template>

<script setup>
import { computed, defineAsyncComponent, markRaw, onErrorCaptured, ref, watch } from 'vue'
import { extensionHost } from '../../extensions/index.js'
import { extensionServicesFor } from '../../extensions/lib/services.js'
import { useExtensionsStore } from '../../../stores/extensions'
import { useSettingsStore } from '../../../stores/settings'
import { selectLayout } from '../lib/layouts.js'
import DefaultLayout from './DefaultLayout.vue'
import HeaderBlock from './HeaderBlock.vue'
import HeaderNavBlock from './HeaderNavBlock.vue'
import HeaderBrandBlock from './HeaderBrandBlock.vue'
import HeaderPluginItems from './HeaderPluginItems.vue'
import HeaderServicesBlock from './HeaderServicesBlock.vue'
import HeaderMetrics from './HeaderMetrics.vue'
import HeaderThemeBlock from './HeaderThemeBlock.vue'
import SidebarBlock from './SidebarBlock.vue'
import ContentBlock from './ContentBlock.vue'
import DockBlock from './DockBlock.vue'
import DockPanelBlock from './DockPanelBlock.vue'
import OverlaysBlock from './OverlaysBlock.vue'
import ToastBlock from './ToastBlock.vue'
import SettingsDialogBlock from './SettingsDialogBlock.vue'
import CommandPaletteBlock from './CommandPaletteBlock.vue'
import QuickOpenBlock from './QuickOpenBlock.vue'
import WorkspaceSwitcherBlock from './WorkspaceSwitcherBlock.vue'

const blocks = markRaw({
  header: HeaderBlock,
  headerNav: HeaderNavBlock,
  headerBrand: HeaderBrandBlock,
  headerPlugins: HeaderPluginItems,
  headerServices: HeaderServicesBlock,
  headerMetrics: HeaderMetrics,
  headerTheme: HeaderThemeBlock,
  sidebar: SidebarBlock,
  content: ContentBlock,
  dock: DockBlock,
  dockPanel: DockPanelBlock,
  overlays: OverlaysBlock,
  toast: ToastBlock,
  settingsDialog: SettingsDialogBlock,
  commandPalette: CommandPaletteBlock,
  quickOpen: QuickOpenBlock,
  workspaceSwitcher: WorkspaceSwitcherBlock,
})

const extensions = useExtensionsStore()
const settings = useSettingsStore()
const failedId = ref('')
const asyncLayouts = new Map()

const activeLayout = computed(() =>
  selectLayout(
    extensionHost.contributions('ui.layouts', extensions.installed),
    settings.get('ui.layout'),
  ),
)

const layoutComponent = computed(() => {
  const entry = activeLayout.value
  if (!entry || failedId.value === entry.extension.id) return DefaultLayout
  return asyncLayoutOf(entry)
})

const services = computed(() => {
  const entry = activeLayout.value
  if (!entry || failedId.value === entry.extension.id) return undefined
  return extensionServicesFor(entry.extension.id)
})

const layoutSettings = computed(() => {
  const entry = activeLayout.value
  return entry ? settings.settingsFor(entry.extension.id) : undefined
})

function asyncLayoutOf(entry) {
  const load = entry.value.load
  if (!asyncLayouts.has(load)) {
    asyncLayouts.set(
      load,
      defineAsyncComponent({
        delay: 0,
        loader: () =>
          Promise.resolve()
            .then(load)
            .then((mod) => {
              if (!mod || !mod.default) throw new Error('布局组件缺少默认导出')
              return mod
            })
            .catch((err) => {
              console.warn(`[idex] 布局插件 ${entry.extension.id} 加载失败，回落到默认布局`, err)
              return { default: DefaultLayout }
            }),
      }),
    )
  }
  return asyncLayouts.get(load)
}

watch(
  () => (activeLayout.value ? activeLayout.value.extension.id : ''),
  () => {
    failedId.value = ''
  },
)

onErrorCaptured((err) => {
  const entry = activeLayout.value
  if (!entry) return true
  console.warn(`[idex] 布局插件 ${entry.extension.id} 渲染出错，回落到默认布局`, err)
  failedId.value = entry.extension.id
  return false
})
</script>
