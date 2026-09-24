/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 18:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 18:00:00
 * @FilePath: \idex\web\src\features\extensions\lib\extensionSettings.js
 * @Description: 扩展设置的校验、展平与取值。
 */

export const SETTING_TYPES = ['bool', 'int', 'float', 'string', 'enum', 'dir_list']

// 绑定语言服务器的分类自动带这组标准设置项；插件声明同键只改文案，类型与默认值固定。
export const SERVER_SETTING_ROWS = [
  {
    key: 'enabled',
    label: '启用语言服务器',
    description: '关掉后这类文件不会启动服务器。',
    type: 'bool',
    default: true,
  },
  {
    key: 'command',
    label: '可执行文件',
    description: '留空用默认命令，或填绝对路径。',
    type: 'string',
    default: '',
  },
  {
    key: 'args',
    label: '额外启动参数',
    description: '空格分隔，追加在默认参数后。',
    type: 'string',
    default: '',
  },
  {
    key: 'options',
    label: '初始化选项',
    description: 'JSON 对象，合并进 initializationOptions。',
    type: 'string',
    default: '',
    renderer: 'textarea',
  },
  {
    key: 'env',
    label: '环境变量',
    description: '一行一个 KEY=VALUE，加进服务器进程环境。',
    type: 'string',
    default: '',
    renderer: 'textarea',
  },
]

const SERVER_SETTING_TYPES = Object.fromEntries(
  SERVER_SETTING_ROWS.map((row) => [row.key, row.type]),
)

// 设置键：extension.<扩展 id>.<扩展自己的键>。
export function extensionSettingKey(pluginId, key) {
  return `extension.${pluginId}.${key}`
}

// 工作区作用域另起一份，后缀是工作区 id。
export function extensionSettingStorageKey(pluginId, row, workspaceId = '') {
  const base = extensionSettingKey(pluginId, row.key)
  return row && row.scope === 'workspace' ? `${base}@${workspaceId || ''}` : base
}

// 有存储值就按行声明校验，没有就用默认值。
export function extensionSettingValue(values, pluginId, row, workspaceId = '') {
  const store = values || {}
  const full = extensionSettingStorageKey(pluginId, row, workspaceId)
  return normalizeSettingValue(row, full in store ? store[full] : undefined)
}

// 形状不对的行直接丢掉，别让设置弹窗崩掉。
export function validSettingRow(row) {
  if (!row || typeof row !== 'object') return false
  if (typeof row.key !== 'string' || !row.key.trim()) return false
  if (!SETTING_TYPES.includes(row.type)) return false
  if (row.type === 'enum' && !(Array.isArray(row.choices) && row.choices.length)) return false
  if ((row.type === 'int' || row.type === 'float') && !Number.isFinite(Number(row.default))) {
    return false
  }
  if (row.scope !== undefined && row.scope !== 'workspace') return false
  return true
}

// 类型、范围、枚举对不上就回默认。
export function normalizeSettingValue(row, value) {
  if (!row) return value
  if (value === undefined || value === null) return row.default
  if (row.type === 'bool') return typeof value === 'boolean' ? value : row.default
  if (row.type === 'int' || row.type === 'float') {
    const number = Number(value)
    if (!Number.isFinite(number)) return row.default
    const rounded = row.type === 'int' ? Math.trunc(number) : number
    if (Number.isFinite(row.minimum) && rounded < row.minimum) return row.minimum
    if (Number.isFinite(row.maximum) && rounded > row.maximum) return row.maximum
    return rounded
  }
  if (row.type === 'enum') {
    const hit = (row.choices || []).some((choice) => choice && choice.value === value)
    return hit ? value : row.default
  }
  return typeof value === 'string' ? value : row.default
}

// 设置行摊平成按扩展 id 收拢的值表，供后端同步。
export function extensionSettingValues(rows, read) {
  const out = {}
  for (const row of rows || []) {
    const values = out[row.extensionId] || (out[row.extensionId] = {})
    values[row.extensionKey] = read(row.key)
  }
  return out
}

// 标准项按固定顺序在前，插件自己的项排在后面；同键只取插件给的文案。
function serverSettingRows(schema) {
  const declared = new Map(schema.map((row) => [row.key, row]))
  const rows = []
  for (const base of SERVER_SETTING_ROWS) {
    const override = declared.get(base.key)
    declared.delete(base.key)
    rows.push({
      ...base,
      label: (override && override.label) || base.label,
      description: (override && override.description) || base.description,
    })
  }
  return rows.concat([...declared.values()])
}

// 分类路径：去空白、丢掉非字符串与空段；一层都没有就用扩展名。
function settingCategory(value, fallback) {
  const parts = Array.isArray(value) ? value : [value]
  const path = []
  for (const part of parts) {
    if (typeof part !== 'string') continue
    const text = part.trim()
    if (text) path.push(text)
  }
  return path.length ? path : [fallback]
}

// 已安装扩展的设置项摊平成登记表。
export function extensionSettingRows(catalog, installed, warn = null) {
  const set = new Set(installed || [])
  const rows = []
  for (const item of catalog || []) {
    if (!set.has(item.id)) continue
    const settings = item.extension && item.extension.settings
    if (!settings || !Array.isArray(settings.schema)) continue
    const server = typeof settings.server === 'string' ? settings.server.trim() : ''
    // 分类路径由插件声明：字符串一层，数组可嵌套任意层；缺省或写坏就用扩展名。
    const category = settingCategory(settings.category, item.name)
    const declared = []
    for (const row of settings.schema) {
      if (!validSettingRow(row)) {
        if (warn) warn(`[idex] 扩展 ${item.id} 的设置项 ${row && row.key} 不合法，已忽略`)
        continue
      }
      const agreed = server && SERVER_SETTING_TYPES[row.key]
      if (agreed && row.type !== agreed) {
        if (warn) warn(`[idex] 扩展 ${item.id} 的设置项 ${row.key} 必须是 ${agreed}，已忽略`)
        continue
      }
      declared.push(row)
    }
    for (const row of server ? serverSettingRows(declared) : declared) {
      rows.push({
        ...row,
        key: extensionSettingKey(item.id, row.key),
        extensionKey: row.key,
        label: row.label || row.key,
        group: category[category.length - 1],
        groupPath: ['扩展', ...category],
        icon: settings.icon || 'mdi-puzzle-outline',
        extensionId: item.id,
        server,
      })
    }
  }
  return rows
}
