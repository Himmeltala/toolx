/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \idex\web\src\features\theme\composables\useAppTheme.js
 * @Description: 应用 ui.themes 主题贡献：同步主题色、Vuetify 变量、根节点 CSS 变量与自定义样式，按深浅色切换。
 */
import { computed, onBeforeUnmount, watch } from 'vue'
import { useTheme } from 'vuetify'
import { extensionHost } from '../../extensions/index.js'
import { useExtensionsStore } from '../../../stores/extensions'
import { useSettingsStore } from '../../../stores/settings'
import { BUILTIN_APP_THEME, useUiThemeStore } from '../../../stores/uiTheme'

const MODES = ['light', 'dark']
const CSS_VAR = /^--[A-Za-z0-9_-]+$/

function stringMap(value, allowNumber = false) {
  const out = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [key, raw] of Object.entries(value)) {
    if (!key || typeof key !== 'string') continue
    if (typeof raw === 'string') out[key] = raw
    else if (allowNumber && typeof raw === 'number' && Number.isFinite(raw)) out[key] = raw
  }
  return out
}

export function useAppTheme() {
  const theme = useTheme()
  const settings = useSettingsStore()
  const extensions = useExtensionsStore()
  const uiTheme = useUiThemeStore()
  const base = {}
  for (const mode of MODES) {
    const source = theme.themes.value[mode]
    base[mode] = {
      colors: { ...source.colors },
      variables: { ...source.variables },
    }
  }

  const contributions = computed(() =>
    extensionHost.contributions('ui.themes', extensions.installed),
  )
  const selectedId = computed(() => {
    const value = settings.get('ui.theme')
    return typeof value === 'string' && value.trim() ? value.trim() : BUILTIN_APP_THEME
  })
  const activeTheme = computed(() => {
    if (selectedId.value === BUILTIN_APP_THEME) return null
    const hit = contributions.value.find(
      (item) => item && item.value && item.value.id === selectedId.value,
    )
    return hit ? hit.value : null
  })
  const dark = computed(() => !!theme.current.value.dark)

  let styleEl = null
  let appliedVars = new Set()

  function applyVuetify(mode, variant) {
    const target = theme.themes.value[mode]
    if (!target) return
    const colors = { ...base[mode].colors }
    const extraColors = stringMap(variant && variant.colors)
    for (const [key, value] of Object.entries(extraColors)) {
      colors[key] = value
      if (!key.startsWith('on-') && !Object.prototype.hasOwnProperty.call(extraColors, `on-${key}`)) {
        delete colors[`on-${key}`]
      }
    }
    target.colors = colors
    target.variables = {
      ...base[mode].variables,
      ...stringMap(variant && variant.variables, true),
    }
  }

  function applyVars(value) {
    const next = new Set()
    if (typeof document !== 'undefined') {
      for (const [key, raw] of Object.entries(stringMap(value, true))) {
        if (!CSS_VAR.test(key)) continue
        document.documentElement.style.setProperty(key, String(raw))
        next.add(key)
      }
      for (const key of appliedVars) {
        if (!next.has(key)) document.documentElement.style.removeProperty(key)
      }
    }
    appliedVars = next
  }

  function applyCss(css) {
    if (typeof document === 'undefined') return
    const text = typeof css === 'string' ? css : ''
    if (!text.trim()) {
      if (styleEl) {
        styleEl.remove()
        styleEl = null
      }
      return
    }
    if (!styleEl) {
      styleEl = document.createElement('style')
      styleEl.dataset.idexAppTheme = ''
      document.head.appendChild(styleEl)
    }
    styleEl.textContent = text
  }

  function apply() {
    const appTheme = activeTheme.value
    const effectiveId = appTheme ? appTheme.id : BUILTIN_APP_THEME
    const mode = dark.value ? 'dark' : 'light'
    const variant = appTheme ? appTheme[mode] || null : null
    applyVuetify('light', appTheme ? appTheme.light || null : null)
    applyVuetify('dark', appTheme ? appTheme.dark || null : null)
    applyVars(variant ? variant.vars : null)
    applyCss(variant ? variant.css : '')
    uiTheme.editor = variant && variant.editor ? variant.editor : null
    if (typeof document !== 'undefined') {
      const root = document.documentElement
      root.dataset.idexTheme = effectiveId
      root.dataset.idexScheme = mode
    }
  }

  watch([activeTheme, dark], apply, { immediate: true })

  onBeforeUnmount(() => {
    applyVars(null)
    applyCss('')
    uiTheme.editor = null
    if (styleEl) styleEl.remove()
    styleEl = null
  })
}
