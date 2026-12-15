/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \idex\web\src\stores\uiTheme.js
 * @Description: 当前界面主题变体提供的编辑器外观，供编辑器组件读取。
 */
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'

export const BUILTIN_APP_THEME = 'idex'

export const useUiThemeStore = defineStore('uiTheme', () => {
  // 当前界面主题变体提供的编辑器外观 `{ build, highlight? }`；不改造成响应式代理。
  const editor = shallowRef(null)
  return { editor }
})
