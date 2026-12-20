/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \lib\exts\idex\workspace-watch-ext\src\cron.js
 * @Description: 5 段 Cron 表达式的解析与下一次执行时间计算。
 */

const FIELDS = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12 },
  { min: 0, max: 7 },
]

function integerOf(text) {
  const raw = String(text ?? '')
  if (!/^\d+$/.test(raw)) return null
  return Number(raw)
}

function parseField(raw, min, max, normalize) {
  const values = new Set()
  const tokens = String(raw).split(',')
  for (const token of tokens) {
    if (!token) return null
    let base = token
    let step = 1
    let hasStep = false
    if (token.includes('/')) {
      const parts = token.split('/')
      if (parts.length !== 2) return null
      base = parts[0]
      const parsedStep = integerOf(parts[1])
      if (parsedStep === null || parsedStep <= 0) return null
      step = parsedStep
      hasStep = true
    }
    let start = 0
    let end = 0
    if (base === '*' || base === '?') {
      start = min
      end = max
    } else if (base.includes('-')) {
      const parts = base.split('-')
      if (parts.length !== 2) return null
      start = integerOf(parts[0])
      end = integerOf(parts[1])
      if (start === null || end === null) return null
      if (start < min || end > max || start > end) return null
    } else {
      const value = integerOf(base)
      if (value === null || value < min || value > max) return null
      start = value
      end = hasStep ? max : value
    }
    for (let value = start; value <= end; value += step) {
      values.add(normalize ? normalize(value) : value)
    }
  }
  return values
}

export function parseCron(expression) {
  const parts = String(expression ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length !== 5) return null
  const sets = []
  for (let index = 0; index < 5; index += 1) {
    const field = FIELDS[index]
    const normalize = index === 4 ? (value) => (value === 7 ? 0 : value) : null
    const parsed = parseField(parts[index], field.min, field.max, normalize)
    if (!parsed) return null
    sets.push(parsed)
  }
  return {
    minutes: sets[0],
    hours: sets[1],
    doms: sets[2],
    months: sets[3],
    dows: sets[4],
    domStar: parts[2] === '*',
    dowStar: parts[4] === '*',
  }
}

export function isValidCron(expression) {
  return !!parseCron(expression)
}

export function nextRun(expression, from = Date.now()) {
  const spec = parseCron(expression)
  if (!spec) return null
  const start = new Date(from)
  if (Number.isNaN(start.getTime())) return null
  start.setSeconds(0, 0)
  start.setMinutes(start.getMinutes() + 1)

  const minutes = [...spec.minutes].sort((a, b) => a - b)
  const hours = [...spec.hours].sort((a, b) => a - b)
  if (!minutes.length || !hours.length) return null

  const firstDay = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const maxDays = 366 * 8
  for (let offset = 0; offset < maxDays; offset += 1) {
    const day = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + offset)
    if (!spec.months.has(day.getMonth() + 1)) continue
    const domMatch = spec.doms.has(day.getDate())
    const dowMatch = spec.dows.has(day.getDay())
    const dayMatch = spec.domStar && spec.dowStar
      ? true
      : spec.domStar
        ? dowMatch
        : spec.dowStar
          ? domMatch
          : domMatch || dowMatch
    if (!dayMatch) continue
    for (const hour of hours) {
      if (offset === 0 && hour < start.getHours()) continue
      for (const minute of minutes) {
        if (offset === 0 && hour === start.getHours() && minute < start.getMinutes()) continue
        const candidate = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          hour,
          minute,
          0,
          0,
        )
        if (candidate.getTime() >= start.getTime()) return candidate.getTime()
      }
    }
  }
  return null
}
