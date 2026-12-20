/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \idex\web\src\features\settings\lib\cronBuilder.js
 * @Description: 设置弹窗 Cron 控件的纯逻辑：友好周期选项与 5 段 Cron 表达式互转及校验。
 */

export const CRON_MODES = [
  { value: 'minutes', title: '每隔几分钟' },
  { value: 'hourly', title: '每小时' },
  { value: 'daily', title: '每天' },
  { value: 'weekly', title: '每周' },
  { value: 'monthly', title: '每月' },
  { value: 'custom', title: '自定义 Cron' },
]

const FIELDS = [
  { label: '分钟', min: 0, max: 59 },
  { label: '小时', min: 0, max: 23 },
  { label: '日', min: 1, max: 31 },
  { label: '月', min: 1, max: 12 },
  { label: '星期', min: 0, max: 7 },
]

function integerOf(text) {
  const raw = String(text ?? '')
  if (!/^\d+$/.test(raw)) return null
  return Number(raw)
}

function validTerm(term, min, max) {
  if (!term) return false
  let base = term
  if (term.includes('/')) {
    const parts = term.split('/')
    if (parts.length !== 2) return false
    base = parts[0]
    const step = integerOf(parts[1])
    if (step === null || step <= 0) return false
  }
  if (base === '*' || base === '?') return true
  if (base.includes('-')) {
    const parts = base.split('-')
    if (parts.length !== 2) return false
    const start = integerOf(parts[0])
    const end = integerOf(parts[1])
    if (start === null || end === null) return false
    return start >= min && end <= max && start <= end
  }
  const value = integerOf(base)
  return value !== null && value >= min && value <= max
}

export function validateCron(raw) {
  const text = String(raw ?? '').trim()
  const parts = text ? text.split(/\s+/) : []
  if (parts.length !== 5) return { valid: false, error: '需要 5 段：分 时 日 月 周' }
  for (let index = 0; index < 5; index += 1) {
    const field = FIELDS[index]
    const terms = parts[index].split(',')
    if (!terms.every((term) => validTerm(term, field.min, field.max))) {
      return { valid: false, error: `${field.label}字段不合法` }
    }
  }
  return { valid: true, error: '' }
}

function defaultState() {
  return {
    mode: 'custom',
    interval: 30,
    minute: 0,
    hour: 9,
    days: [1],
    dayOfMonth: 1,
    custom: '',
  }
}

export function parseCronValue(raw) {
  const text = String(raw ?? '').trim()
  const state = { ...defaultState(), custom: text }
  const check = validateCron(text)
  if (!check.valid) return { ...state, mode: 'custom', error: check.error }

  const [minuteField, hourField, dayField, monthField, weekField] = text.split(/\s+/)
  const minute = integerOf(minuteField)
  const hour = integerOf(hourField)
  const common = monthField === '*'

  if (common && hourField === '*' && dayField === '*' && weekField === '*') {
    if (minuteField === '*' || /^\*\/\d+$/.test(minuteField)) {
      const interval = minuteField === '*' ? 1 : Number(minuteField.slice(2))
      return { ...state, mode: 'minutes', interval, error: '' }
    }
    if (minute !== null) return { ...state, mode: 'hourly', minute, error: '' }
  }
  if (common && minute !== null && hour !== null && dayField === '*' && weekField === '*') {
    return { ...state, mode: 'daily', minute, hour, error: '' }
  }
  if (common && minute !== null && hour !== null && dayField === '*' && weekField !== '*') {
    const pieces = weekField.split(',')
    if (pieces.every((piece) => /^\d+$/.test(piece))) {
      const days = [...new Set(pieces.map((piece) => Number(piece) % 7))].sort((a, b) => a - b)
      if (days.length && days.every((day) => day >= 0 && day <= 6)) {
        return { ...state, mode: 'weekly', minute, hour, days, error: '' }
      }
    }
  }
  if (common && minute !== null && hour !== null && weekField === '*') {
    const dayOfMonth = integerOf(dayField)
    if (dayOfMonth !== null && dayOfMonth >= 1 && dayOfMonth <= 31) {
      return { ...state, mode: 'monthly', minute, hour, dayOfMonth, error: '' }
    }
  }
  return { ...state, mode: 'custom', error: '' }
}

function integerOr(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.trunc(number) : fallback
}

export function buildCron(state) {
  const mode = state && state.mode
  const minute = integerOr(state && state.minute, 0)
  const hour = integerOr(state && state.hour, 0)
  const timeValid = minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23
  let value = ''
  let error = ''

  if (mode === 'minutes') {
    const interval = integerOr(state.interval, 0)
    if (interval < 1 || interval > 59) error = '分钟间隔要在 1 到 59 之间'
    else value = interval === 1 ? '* * * * *' : `*/${interval} * * * *`
  } else if (mode === 'hourly') {
    if (minute < 0 || minute > 59) error = '分钟要在 0 到 59 之间'
    else value = `${minute} * * * *`
  } else if (mode === 'daily') {
    if (!timeValid) error = '时间不合法'
    else value = `${minute} ${hour} * * *`
  } else if (mode === 'weekly') {
    const days = [...new Set((state.days || []).map((day) => Number(day)))]
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
      .sort((a, b) => a - b)
    if (!days.length) error = '至少选择一天'
    else if (!timeValid) error = '时间不合法'
    else value = `${minute} ${hour} * * ${days.join(',')}`
  } else if (mode === 'monthly') {
    const dayOfMonth = integerOr(state.dayOfMonth, 0)
    if (dayOfMonth < 1 || dayOfMonth > 31) error = '日期要在 1 到 31 之间'
    else if (!timeValid) error = '时间不合法'
    else value = `${minute} ${hour} ${dayOfMonth} * *`
  } else {
    value = String(state.custom ?? '').trim()
    const check = validateCron(value)
    if (!check.valid) error = check.error
  }
  return { value, valid: !error, error }
}
