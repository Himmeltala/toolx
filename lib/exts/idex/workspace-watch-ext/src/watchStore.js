/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \lib\exts\idex\workspace-watch-ext\src\watchStore.js
 * @Description: 插件共享状态：顶栏组件与定时检查共用同一份结果。
 */

import { reactive } from 'vue'

export function createWatchState() {
  return reactive({
    items: [],
    errors: [],
    checkedAt: 0,
    nextAt: 0,
    checking: false,
    loaded: false,
    lastError: '',
  })
}

export const watchState = createWatchState()

export function resetWatchState(state) {
  state.items = []
  state.errors = []
  state.checkedAt = 0
  state.nextAt = 0
  state.checking = false
  state.loaded = false
  state.lastError = ''
}
