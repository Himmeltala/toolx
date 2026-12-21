/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 19:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:52:33
 * @FilePath: \idex\web\src\features\extensions\lib\validate.js
 * @Description: 插件声明的校验：贡献点内容与设置项的坏条目在登记前就剔掉。
 */
import { validSettingRow } from './extensionSettings.js'

function validMenu(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.label === 'string' && !!item.label
    && typeof item.run === 'function'
}

function validFormatter(item) {
  if (!item || typeof item.format !== 'function') return false
  return typeof item.test === 'function'
    || (Array.isArray(item.extensions) && item.extensions.length > 0)
}

function validDockView(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.title === 'string' && !!item.title
    && typeof item.load === 'function'
}

function validStatusItem(item) {
  const shown = (value) => typeof value === 'string' || typeof value === 'function'
  const component = item && item.component && typeof item.component.load === 'function'
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.run === 'function'
    && (shown(item.text) || shown(item.title) || component)
}

function validCommand(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.label === 'string' && !!item.label
    && typeof item.run === 'function'
}

function validKeybinding(item) {
  return !!item && typeof item.command === 'string' && !!item.command
    && typeof item.key === 'string' && !!item.key.trim()
}

function validHeaderItem(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.load === 'function'
    && (item.order === undefined || Number.isFinite(Number(item.order)))
}

function validProvider(item) {
  return typeof item === 'function'
    || (!!item && typeof item.provide === 'function')
}

function validSaveHook(item) {
  return !!item && typeof item === 'object'
    && (typeof item.beforeSave === 'function' || typeof item.afterSave === 'function')
}

function validExplorerMenu(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.label === 'string' && !!item.label
    && typeof item.run === 'function'
}

function validLanguage(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && Array.isArray(item.extensions) && item.extensions.length > 0
}

function validStringMap(value, allowNumber = false) {
  if (value === undefined) return true
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(([key, item]) => (
    !!key && (typeof item === 'string' || (allowNumber && typeof item === 'number'))
  ))
}

function validThemeEditor(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (typeof value.build !== 'function') return false
  if (value.highlight !== undefined && (!value.highlight || typeof value.highlight !== 'object')) {
    return false
  }
  return true
}

function validThemeVariant(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (!validStringMap(value.colors)) return false
  if (!validStringMap(value.variables, true)) return false
  if (!validStringMap(value.vars)) return false
  if (value.css !== undefined && typeof value.css !== 'string') return false
  if (value.editor !== undefined && !validThemeEditor(value.editor)) return false
  return true
}

function validAppTheme(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.title === 'string' && !!item.title
    && validThemeVariant(item.light) && validThemeVariant(item.dark)
}

function validLayout(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.title === 'string' && !!item.title
    && typeof item.load === 'function'
}

function validWorkspaceTab(item) {
  return !!item && typeof item.id === 'string' && !!item.id
    && typeof item.title === 'string' && !!item.title
    && typeof item.load === 'function'
    && (item.order === undefined || Number.isFinite(Number(item.order)))
    && (item.available === undefined || typeof item.available === 'function')
}

function validAction(action) {
  return !!action
    && typeof action.id === 'string' && !!action.id
    && typeof action.title === 'string' && !!action.title
    && typeof action.run === 'function'
}

function validViewer(item) {
  if (!item || typeof item.id !== 'string' || !item.id) return false
  if (typeof item.load !== 'function') return false
  if (!Array.isArray(item.extensions) && typeof item.test !== 'function') return false
  if (item.actions === undefined) return true
  return Array.isArray(item.actions) && item.actions.every(validAction)
}

function validFileHandler(item) {
  if (!item || typeof item.id !== 'string' || !item.id) return false
  if (typeof item.test !== 'function'
    && !(Array.isArray(item.extensions) && item.extensions.length > 0)) return false
  if (!Array.isArray(item.modes) || !item.modes.length) return false
  const ids = item.modes.map((mode) => (mode && typeof mode.id === 'string' ? mode.id : ''))
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) return false
  if (!ids.includes('source')) return false
  if (item.defaultMode !== undefined && !ids.includes(item.defaultMode)) return false
  if (!item.modes.every((mode) => typeof mode.load === 'function')) return false
  if (item.actions === undefined) return true
  return Array.isArray(item.actions) && item.actions.every(validAction)
}

function validIconSet(item) {
  return !!item && typeof item === 'object'
    && (typeof item.resolve === 'function'
      || typeof item.names === 'object'
      || typeof item.extensions === 'object'
      || typeof item.folders === 'object')
}

// 认识的贡献点按形状校验，新增的点先原样放行。
const CHECKS = {
  'editor.menus': validMenu,
  'editor.formatters': validFormatter,
  'editor.completions': validProvider,
  'editor.hovers': validProvider,
  'editor.diagnostics': validProvider,
  'editor.decorations': validProvider,
  'editor.saveHooks': validSaveHook,
  'explorer.menus': validExplorerMenu,
  'workspace.symbols': validProvider,
  'editor.languages': validLanguage,
  'workspace.tabs': validWorkspaceTab,
  'ui.themes': validAppTheme,
  'ui.layouts': validLayout,
  'editor.viewers': validViewer,
  'editor.fileHandlers': validFileHandler,
  'ui.fileIcons': validIconSet,
  'dock.views': validDockView,
  'statusbar.items': validStatusItem,
  'header.items': validHeaderItem,
  commands: validCommand,
  keybindings: validKeybinding,
}

function filterPoint(point, value, warnings) {
  // 不认识的贡献点原样保留。
  const check = CHECKS[point]
  if (!check) return value
  const values = Array.isArray(value) ? value : [value]
  const kept = values.filter((item, index) => {
    if (check(item)) return true
    warnings.push(`贡献点 ${point} 的第 ${index + 1} 项不合法，已忽略`)
    return false
  })
  // 一个主题插件只贡献一套界面主题，一个布局插件只贡献一套布局，多出的条目丢掉。
  if ((point === 'ui.themes' || point === 'ui.layouts') && kept.length > 1) {
    const label = point === 'ui.themes' ? '一个主题' : '一套布局'
    warnings.push(`贡献点 ${point} 每个插件只能提供${label}，已忽略多余项`)
    return kept.slice(0, 1)
  }
  return kept
}

// 返回清理过的插件与告警，不改原对象。
export function sanitizeExtension(extension) {
  const warnings = []
  const clean = { ...extension }

  if (extension.contributes && typeof extension.contributes === 'object') {
    const contributes = {}
    for (const [point, value] of Object.entries(extension.contributes)) {
      const kept = filterPoint(point, value, warnings)
      const present = Array.isArray(kept) ? kept.length > 0 : kept !== undefined && kept !== null
      if (present) contributes[point] = kept
    }
    clean.contributes = contributes
  }

  if (extension.permissions !== undefined) {
    if (!Array.isArray(extension.permissions)) {
      warnings.push('permissions 必须是数组，已忽略')
      clean.permissions = []
    } else {
      clean.permissions = extension.permissions.filter((perm) => typeof perm === 'string' && perm)
    }
  }

  if (extension.settings && Array.isArray(extension.settings.schema)) {
    const rows = extension.settings.schema.filter((row) => {
      if (validSettingRow(row)) return true
      warnings.push(`设置项 ${row && row.key} 不合法，已忽略`)
      return false
    })
    clean.settings = { ...extension.settings, schema: rows }
  }

  return { extension: clean, warnings }
}
