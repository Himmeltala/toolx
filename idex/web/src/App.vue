<!--
 * @Author: Himmeltala
 * @Date: 2026-11-24 00:56:55
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\App.vue
 * @Description: idex 网页入口：初始化应用级设置、事件与插件宿主，布局交给 AppShell。
-->
<template>
  <v-app>
    <AppShell />
  </v-app>
</template>

<script setup>
import { onBeforeUnmount, onMounted, watch } from 'vue'
import AppShell from './features/shell/components/AppShell.vue'
import { applyAnimation } from '@toolx/web-shared'
import { api } from './utils/api'
import { useSettingsStore } from './stores/settings'
import { useExtensionsStore } from './stores/extensions'
import { useWorkspacesStore } from './stores/workspaces'
import { useAppTheme } from './features/theme/composables/useAppTheme'
import {
  useAnimationSettings,
  useEditorSettings,
  useShortcutBindings,
} from './features/settings/composables/useSettings'
import { applyEditorFont } from './features/editor/core/fonts'
import { extensionHost } from './features/extensions/index.js'
import { setExtensionWorkspace } from './features/extensions/lib/scope.js'
import { emitEvent } from './features/extensions/lib/events.js'
import { useGlobalKeys } from './composables/useGlobalKeys'
import { useExtensionHost } from './composables/useExtensionHost'

const settings = useSettingsStore()
const extensions = useExtensionsStore()
const workspaces = useWorkspacesStore()

extensionHost.setSettingsProvider((extension) => settings.settingsFor(extension.id))
useAppTheme()
useExtensionHost()

const shortcuts = useShortcutBindings()
const editorSettings = useEditorSettings()
const animationSettings = useAnimationSettings()
useGlobalKeys({ shortcuts, extensions })

// 插件启用即启动，卸载即清理。
watch(
  () => extensions.installed,
  (ids) => {
    extensionHost.setEnabled(ids)
    // 后端同一套插件也跟着装/卸；没开放写权限时忽略同步失败。
    api.setExtensionsEnabled(ids).catch(() => {})
  },
  { deep: true, immediate: true },
)

// 插件设置整份同步给后端：普通插件拿到自己的配置，语言服务器认约定键。
function syncExtensionSettings() {
  api.setExtensionSettings(settings.backendSettings).catch(() => {})
}
watch(() => JSON.stringify(settings.backendSettings), syncExtensionSettings, { immediate: true })

// 工作区作用域的插件设置跟随当前工作区；切换时广播给插件。
watch(
  () => workspaces.current,
  (ws) => {
    const id = workspaces.currentId || ''
    setExtensionWorkspace(id)
    emitEvent('workspace.changed', ws ? { id: ws.id, root: ws.root, vcs: ws.vcs } : { id })
  },
  { immediate: true },
)

// 登记表或分组变化时广播快照，替换侧栏的插件据此重画列表。
watch(
  [() => workspaces.workspaces, () => workspaces.groups],
  ([list, groups]) => {
    emitEvent('workspace.list', {
      workspaces: list.map(({ id, root, alias, vcs }) => ({ id, root, alias: alias || '', vcs })),
      groups,
    })
  },
  { immediate: true },
)

// 服务端设置的副作用只在这里落一次：动画变量与编辑器字体写根节点。
watch(animationSettings, (value) => applyAnimation(value), { deep: true, immediate: true })
watch(() => editorSettings.value.font, (font) => applyEditorFont(font), { deep: true, immediate: true })
// 代码地图底色透明度：0–100 的百分比换成 CSS alpha，主题切换时底色跟着 surface 走。
watch(
  () => editorSettings.value.minimapOpacity,
  (percent) => {
    const alpha = Math.max(0, Math.min(100, Number(percent) || 0)) / 100
    document.documentElement.style.setProperty('--idex-minimap-alpha', String(alpha))
  },
  { immediate: true },
)

onMounted(async () => {
  workspaces.connect(syncExtensionSettings)
  try {
    await settings.load()
  } catch (err) {
    // 读不到设置就按登记表默认值跑，不影响页面打开。
  }
  await workspaces.refresh()
})

onBeforeUnmount(() => {
  workspaces.disconnect()
})
</script>
