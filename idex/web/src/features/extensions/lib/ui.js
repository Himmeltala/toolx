/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 01:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 01:30:00
 * @FilePath: \idex\web\src\features\extensions\lib\ui.js
 * @Description: 插件界面桥接：主题快照与变更事件、弹层层级、全局样式注入。
 */

import { watch } from 'vue'

// 弹层层级：Dock 面板、右键菜单、浮层对话框依次压住。
export const UI_Z_INDEX = { dock: 3090, menu: 3200, dialog: 3300 }

export function createUiBridge(theme, { setTheme = null } = {}) {
  const listeners = new Set()

  const current = () => ({
    dark: !!theme.current.value.dark,
    name: theme.global.name.value,
    colors: { ...theme.current.value.colors },
  })

  // 换主题名或深浅色都算变更，插件拿到完整快照自己决定怎么跟。
  watch(
    () => [theme.global.name.value, theme.current.value.dark],
    () => {
      const state = current()
      for (const listener of [...listeners]) {
        try {
          listener(state)
        } catch (err) {
          console.warn('[idex] 插件主题回调出错', err)
        }
      }
    },
    { flush: 'sync' },
  )

  function setThemeMode(name) {
    if (name !== 'light' && name !== 'dark') return
    if (typeof setTheme === 'function') setTheme(name)
    else theme.global.name.value = name
  }

  return {
    zIndex: { ...UI_Z_INDEX },
    theme: {
      current,
      onChange(callback) {
        if (typeof callback !== 'function') return () => {}
        listeners.add(callback)
        return () => listeners.delete(callback)
      },
      toggle() {
        setThemeMode(theme.current.value.dark ? 'light' : 'dark')
      },
      set: setThemeMode,
    },
    // 第三方组件库的皮肤覆盖走这里；插件卸载前调用返回的函数摘掉。
    injectStyle(css) {
      if (typeof css !== 'string' || !css.trim() || typeof document === 'undefined') {
        return () => {}
      }
      const style = document.createElement('style')
      style.dataset.idexExtensionStyle = ''
      style.textContent = css
      document.head.appendChild(style)
      let removed = false
      return () => {
        if (removed) return
        removed = true
        style.remove()
      }
    },
  }
}
