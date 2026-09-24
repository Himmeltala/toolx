/*
 * @Author: Himmeltala
 * @Date: 2026-11-11 14:43:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\plugins\vuetify.js
 * @Description: 
 */

// Vuetify 实例与主题：页面用 Vuetify 3 组件画，颜色跟浏览器深浅色走，标题栏可以手动切换。

import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import { zhHans } from 'vuetify/locale'
import { createThemedVuetify } from '@toolx/web-shared/theme'

const { vuetify, initialTheme, rememberTheme } = createThemedVuetify({
  storageKey: 'llmx-theme',
  options: { locale: { locale: 'zhHans', fallback: 'zhHans', messages: { zhHans } } },
  colors: {
    light: { 'surface-bright': '#ffffff', peak: '#f59e0b', off: '#2563eb' },
    dark: { 'surface-bright': '#262a30', peak: '#fbbf24', off: '#60a5fa' },
  },
})

export { initialTheme, rememberTheme }
export default vuetify
