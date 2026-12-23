/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 03:25:00
 * @FilePath: \idex\web\src\stores\shell.js
 * @Description: 界面外壳的展开与浮层状态：布局积木与全局快捷键共用一份。
 */
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'

export const useShellStore = defineStore('shell', () => {
  const sideOpen = useLocalStorage('idex.side-open', true)
  const settingsOpen = ref(false)
  const commandOpen = ref(false)
  const quickOpen = ref(false)
  const workspaceSwitcher = ref(false)
  const workspaceSwitchSeq = ref(0)

  function closeOtherPanels(current) {
    if (current !== 'command') commandOpen.value = false
    if (current !== 'quick') quickOpen.value = false
    if (current !== 'switcher') workspaceSwitcher.value = false
  }

  watch(commandOpen, (on) => {
    if (on) closeOtherPanels('command')
  }, { flush: 'sync' })
  watch(quickOpen, (on) => {
    if (on) closeOtherPanels('quick')
  }, { flush: 'sync' })
  watch(workspaceSwitcher, (on) => {
    if (on) closeOtherPanels('switcher')
  }, { flush: 'sync' })
  // 布局插件可以不放侧栏；顶栏按已挂载的侧栏数量决定是否给开关。
  const sidebarCount = ref(0)
  const hasSidebar = computed(() => sidebarCount.value > 0)

  function triggerWorkspaceSwitcher() {
    if (!workspaceSwitcher.value) workspaceSwitcher.value = true
    else workspaceSwitchSeq.value += 1
  }

  function mountSidebar() {
    sidebarCount.value += 1
    let released = false
    return () => {
      if (released) return
      released = true
      sidebarCount.value = Math.max(0, sidebarCount.value - 1)
    }
  }

  return {
    sideOpen,
    settingsOpen,
    commandOpen,
    quickOpen,
    workspaceSwitcher,
    workspaceSwitchSeq,
    triggerWorkspaceSwitcher,
    hasSidebar,
    mountSidebar,
  }
})
