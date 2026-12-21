/*
 * @Author: Himmeltala
 * @Date: 2026-11-23 23:09:19
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:50:00
 * @FilePath: \idex\web\src\stores\preferences.js
 * @Description: 本浏览器的界面偏好：变更、差异、搜索与页签的查看方式，只存本地，不上传。
*/

import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { useStoredChoice } from '@toolx/web-shared'

// 服务端设置（字体、快捷键、顶栏……）在 stores/settings.js；这里只留浏览器查看状态。
export const usePreferencesStore = defineStore('preferences', () => {
  const changesMode = useStoredChoice('idex.changes-mode', ['tree', 'flat'], 'flat')
  const diffScope = useStoredChoice('idex.diff-scope', ['file', 'hunks'], 'hunks')
  const searchMode = useStoredChoice('idex.search-mode', ['content', 'name'], 'name')
  // 页签 id 可以由插件贡献，不在这里写死白名单；不可用的 id 由页签面板回落。
  const activeTab = useLocalStorage('idex.active-tab', 'changes', { writeDefaults: false })
  const logFilesMode = useStoredChoice('idex.log-files-mode', ['tree', 'flat'], 'flat')
  const logDiffScope = useStoredChoice('idex.log-diff-scope', ['file', 'hunks'], 'hunks')
  // 差异编辑器默认并排；两个页面各自记住自己的选择。
  const changesDiffInline = useStoredChoice('idex.changes-diff-inline', [false, true], false)
  const logDiffInline = useStoredChoice('idex.log-diff-inline', [false, true], false)
  // 文件处理器 id -> 上次选的视图；新处理器第一次打开用它自己的 defaultMode。
  const viewModes = useLocalStorage('idex.view-modes', {}, { writeDefaults: false })
  function viewModeOf(handlerId) {
    const value = viewModes.value && viewModes.value[handlerId]
    return typeof value === 'string' ? value : ''
  }
  function rememberViewMode(handlerId, mode) {
    if (!handlerId || !mode) return
    viewModes.value = { ...(viewModes.value || {}), [handlerId]: mode }
  }
  // 从其他页签跳到资源管理器某个文件：{ path, line, seq }，消费后清空。
  const pendingOpen = ref(null)
  // 全局搜索快捷键带来的请求：{ mode, seq }，资源管理器消费后清空。
  const pendingSearch = ref(null)
  return {
    changesMode,
    diffScope,
    changesDiffInline,
    searchMode,
    activeTab,
    logFilesMode,
    logDiffScope,
    logDiffInline,
    viewModeOf,
    rememberViewMode,
    pendingOpen,
    pendingSearch,
  }
})
