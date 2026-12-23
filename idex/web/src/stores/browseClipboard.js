/*
 * @Author: Himmeltala
 * @Date: 2026-12-24 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 04:50:00
 * @FilePath: \idex\web\src\stores\browseClipboard.js
 * @Description: 资源管理器的内部文件剪贴板：记住源工作副本与路径，可跨工作副本粘贴。
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export const useBrowseClipboardStore = defineStore('browseClipboard', () => {
  const source = ref(null)
  const has = computed(() => !!(source.value && source.value.paths.length))

  function copy(wsId, paths) {
    const list = (Array.isArray(paths) ? paths : []).map((path) => String(path || '')).filter(Boolean)
    if (!list.length) return
    source.value = { wsId: String(wsId || ''), paths: list }
  }

  function clear() {
    source.value = null
  }

  return { source, has, copy, clear }
})
