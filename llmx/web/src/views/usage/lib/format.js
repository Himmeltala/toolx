/*
 * @Author: Himmeltala
 * @Date: 2026-11-11 14:18:02
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-14 00:00:00
 * @FilePath: \llmx\web\src\views\usage\lib\format.js
 * @Description: 
 */

// 列定义与格式化：列顺序沿用命令行的出表顺序，数字口径走共享的 /format。

import {
  formatCompact,
  formatMoney,
  formatNumber,
} from '@toolx/web-shared/format'

// 三个来源的显示名、标记与图表配色，标题栏的勾选框、表里的来源列、按来源分色的图共用。
export const SOURCE_LIST = [
  { key: 'claude', name: 'Claude Code', short: 'Claude', color: '#8b5cf6' },
  { key: 'opencode', name: 'opencode', short: 'oc', color: '#f97316' },
  { key: 'dsh', name: 'DeepSeek Harness', short: 'Harness', color: '#0ea5e9' },
]

export const fmtNum = formatNumber
export const fmtMoney = formatMoney
export const fmtTokens = formatCompact

const MONEY = { money: true }
const COUNT = { num: true }
const COMPACT = { compact: true }

export const HEAD = {
  source: { key: 'source', label: '来源' },
  date: { key: 'date', label: '日期' },
  slot: { key: 'slot', label: '小时' },
  label: { key: 'label', label: '时段' },
  session: { key: 'session', label: '会话', mono: true },
  start: { key: 'start', label: '开始' },
  model: { key: 'model', label: '模型' },
  api: { key: 'api', label: 'API 地址' },
  project: { key: 'project', label: '项目' },
  requests: { key: 'requests', label: '请求', ...COUNT },
  input: { key: 'input', label: '输入', ...COMPACT },
  cache_read: { key: 'cache_read', label: '缓存读', ...COMPACT },
  cache_hit: { key: 'cache_hit', label: '缓存命中', percent: true },
  output: { key: 'output', label: '输出', ...COMPACT },
  total_tokens: { key: 'total_tokens', label: '总 token', ...COMPACT },
  cache_saved: { key: 'cache_saved', label: '缓存节省', ...MONEY },
  cost_peak: { key: 'cost_peak', label: '高峰费用', ...MONEY },
  cost_off: { key: 'cost_off', label: '空闲费用', ...MONEY },
  cost: { key: 'cost', label: '合计', ...MONEY, strong: true },
}

const TAIL = ['requests', 'input', 'cache_read', 'cache_hit', 'output', 'total_tokens', 'cache_saved', 'cost_peak', 'cost_off', 'cost']

// 四张表的前几列统一：来源、模型、API 地址，再放这张表自己的时间或项目列，然后是数字列。
export const COLUMNS = {
  daily: ['source', 'model', 'api', 'date', ...TAIL].map((key) => HEAD[key]),
  session: ['source', 'model', 'api', 'start', 'session', 'project', ...TAIL].map((key) => HEAD[key]),
  hour: ['source', 'model', 'api', 'slot', 'label', ...TAIL].map((key) => HEAD[key]),
  project: ['project', 'source', 'model', 'api', ...TAIL].map((key) => HEAD[key]),
  api: ['api', 'source', 'model', ...TAIL].map((key) => HEAD[key]),
}

export function cellValue(column, row, blankMissing = false) {
  // 合计行里没有的格子留空，明细行里缺的格子写成 -。
  if (blankMissing && (row[column.key] === '' || row[column.key] == null)) return ''
  const value = row[column.key]
  if (column.key === 'source') {
    const found = SOURCE_LIST.find((item) => item.key === value)
    return found ? found.short : value || '-'
  }
  // 会话 id 太长，表里只留前 10 位，完整值挂在悬停提示上。
  if (column.key === 'session') return value && value.length > 12 ? `${value.slice(0, 10)}..` : value || '-'
  if (column.percent) return value == null ? '-' : `${(Number(value) * 100).toFixed(1)}%`
  if (column.compact) return value == null ? '-' : fmtTokens(value)
  if (column.money) return value == null ? fmtMoney(value) : `¥${fmtMoney(value)}`
  if (column.num) return fmtNum(value)
  if (column.key === 'label') return value === '高峰窗口' ? '高峰' : value
  return value === '' || value == null ? '-' : String(value)
}
