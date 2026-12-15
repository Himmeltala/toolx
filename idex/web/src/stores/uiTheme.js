/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \idex\web\src\stores\uiTheme.js
 * @Description: 当前生效的界面主题与代码配色联动信息，供非组件模块读取。
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'

export const BUILTIN_APP_THEME = 'idex'

export const useUiThemeStore = defineStore('uiTheme', () => {
  const editorTheme = ref('')
  return { editorTheme }
})
