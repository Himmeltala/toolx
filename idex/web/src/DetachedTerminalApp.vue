<!--
 * @Author: Himmeltala
 * @Date: 2026-12-11 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\DetachedTerminalApp.vue
 * @Description: 独立终端窗口的页面：只渲染终端，关窗后终端回主窗口 Dock。
-->
<template>
  <v-app>
    <div class="detached">
      <header class="detached-bar">
        <v-icon size="16">mdi-console</v-icon>
        <span class="detached-title">终端</span>
        <TerminalGroups :workspaces="workspaces" :current="wsId" detached />
        <v-btn
          icon="mdi-dock-window"
          size="x-small"
          variant="text"
          title="合回主窗口"
          @click="closeWindow"
        />
      </header>
      <div class="detached-body">
        <TerminalPanel :ws-id="wsId" />
      </div>
    </div>
  </v-app>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { useSettingsStore } from './stores/settings'
import { useTerminalsStore } from './stores/terminals'
import { useAppTheme } from './features/theme/composables/useAppTheme'
import { api } from './utils/api'
import TerminalGroups from './features/terminal/components/TerminalGroups.vue'
import TerminalPanel from './features/terminal/components/TerminalPanel.vue'

const params = new URLSearchParams(window.location.search)
const groupId = params.get('detached-terminal') || ''
const settings = useSettingsStore()
useAppTheme()
const terminals = useTerminalsStore()
const workspaces = ref([])
// 当前工作副本跟着主窗口走；地址里的 ws 只在主窗口没选时兜底。
const fallbackWsId = params.get('ws') || terminals.wsOf(groupId)
const currentWsId = useLocalStorage('idex-ws', '', { writeDefaults: false })
const wsId = computed(() => currentWsId.value || fallbackWsId)
// 查看目标跟着独立窗口走；面板挂载时按布局接回这个组。
if (groupId) terminals.setView(groupId)

function closeWindow() {
  window.close()
}

onMounted(async () => {
  document.title = 'idex 终端'
  // 终端外观按服务端设置来；读不到就用默认值。
  settings.load().catch(() => {})
  // 组与终端和分离前保持同一份：所有工作区的会话都接回来按组渲染。
  try {
    const data = await api.state()
    workspaces.value = data.workspaces || []
    await terminals.restoreAll(workspaces.value)
  } catch (err) {
    workspaces.value = []
  }
})
</script>

<style scoped>
.detached {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: rgb(var(--v-theme-surface));
}
.detached-bar {
  flex: 0 0 34px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  user-select: none;
}
.detached-title {
  flex: 0 0 auto;
  white-space: nowrap;
  font-size: 0.78rem;
  font-weight: 600;
}
.detached-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
</style>
