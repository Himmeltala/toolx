/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 22:06:36
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 01:15:00
 * @FilePath: \idex\web\src\features\notifications\lib\model.js
 * @Description: 统一通知与进度任务的纯数据规则：级别、超时、进度合并与动作校验。
 */

export const NOTIFICATION_LEVELS = ['info', 'success', 'warning', 'error']

const LEVEL_ALIASES = {
  primary: 'success',
  success: 'success',
  ready: 'success',
  warning: 'warning',
  warn: 'warning',
  error: 'error',
  failed: 'error',
  danger: 'error',
  info: 'info',
  grey: 'info',
  gray: 'info',
  default: 'info',
}

export function normalizeLevel(value, fallback = 'info') {
  const key = String(value || '').toLowerCase()
  const mapped = LEVEL_ALIASES[key]
  return mapped || (NOTIFICATION_LEVELS.includes(key) ? key : fallback)
}

export function messageKey(item = {}) {
  const actions = Array.isArray(item.actions) ? item.actions : []
  return JSON.stringify([
    normalizeLevel(item.level),
    String(item.title || ''),
    String(item.message || ''),
    String(item.detail || ''),
    actions.map((action) => [action.id || '', action.label || '', action.kind || '']),
  ])
}

export function defaultTimeout(level) {
  if (level === 'error') return 0
  if (level === 'warning') return 7000
  return 4500
}

export function normalizeTimeout(value, fallback) {
  if (value === undefined || value === null) return fallback
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return fallback
  return number
}

export function clampPercent(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.min(100, Math.max(0, number))
}

export function isTerminalState(state) {
  return state === 'done' || state === 'failed' || state === 'cancelled'
}

export function normalizeActions(actions) {
  if (!Array.isArray(actions)) return []
  return actions
    .filter((action) => action && typeof action.label === 'string' && action.label.trim() && typeof action.run === 'function')
    .map((action) => ({
      id: action.id ? String(action.id) : '',
      label: action.label.trim(),
      icon: action.icon ? String(action.icon) : '',
      kind: action.kind === 'danger' ? 'danger' : 'default',
      keepOpen: !!action.keepOpen,
      run: action.run,
    }))
}

export function applyProgressPatch(current = {}, patch = {}) {
  const next = {
    percent: clampPercent(current.percent ?? 0),
    indeterminate: !!current.indeterminate,
    message: typeof current.message === 'string' ? current.message : '',
    detail: typeof current.detail === 'string' ? current.detail : '',
    loaded: current.loaded ?? null,
    total: current.total ?? null,
  }
  if (typeof patch === 'number') {
    next.percent = clampPercent(patch)
    next.indeterminate = false
    return next
  }
  if (!patch || typeof patch !== 'object') return next
  if (typeof patch.message === 'string') next.message = patch.message
  if (typeof patch.detail === 'string') next.detail = patch.detail
  if (typeof patch.indeterminate === 'boolean') next.indeterminate = patch.indeterminate
  if (patch.loaded !== undefined) {
    const loaded = Number(patch.loaded)
    next.loaded = Number.isFinite(loaded) ? loaded : 0
  }
  if (patch.total !== undefined) {
    const total = Number(patch.total)
    next.total = Number.isFinite(total) ? total : 0
  }
  if (patch.percent !== undefined && patch.percent !== null) {
    next.percent = clampPercent(patch.percent)
    if (patch.indeterminate === undefined) next.indeterminate = false
  } else if (next.total !== null && next.total > 0 && next.loaded !== null) {
    next.percent = clampPercent((next.loaded / next.total) * 100)
  }
  return next
}
