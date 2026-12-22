/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 23:02:56
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:14:17
 * @FilePath: \idex\web\src\features\dock\lib\wheel.js
 * @Description: 功能圆盘的宿主动作登记表与配置顺序解析。
 */

export const WHEEL_SLOTS_MIN = 6
export const WHEEL_SLOTS_MAX = 10
export const WHEEL_SLOTS_DEFAULT = 8

export function normalizeWheelSlots(value) {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return WHEEL_SLOTS_DEFAULT
  return Math.min(WHEEL_SLOTS_MAX, Math.max(WHEEL_SLOTS_MIN, number))
}

export const WHEEL_HOST_ACTIONS = [
  { id: 'quickOpen', title: '快速打开', icon: 'mdi-file-search-outline' },
  { id: 'commandPalette', title: '命令面板', icon: 'mdi-console-line' },
  { id: 'workspaceSwitcher', title: '切换工作副本', icon: 'mdi-swap-horizontal' },
  { id: 'toggleSidebar', title: '切换侧栏', icon: 'mdi-dock-left' },
  { id: 'settings', title: '打开设置', icon: 'mdi-cog-outline' },
]

function polarPoint(center, radius, degrees) {
  const rad = ((degrees - 90) * Math.PI) / 180
  return [
    center + radius * Math.cos(rad),
    center + radius * Math.sin(rad),
  ]
}

export function wheelSectorPath(index, count, { inner = 96, outer = 196, gap = 1.6, size = 400 } = {}) {
  const total = Math.max(1, Number(count) || 1)
  const step = 360 / total
  const start = index * step - step / 2 + gap / 2
  const end = index * step + step / 2 - gap / 2
  const center = size / 2
  const [ox1, oy1] = polarPoint(center, outer, start)
  const [ox2, oy2] = polarPoint(center, outer, end)
  const [ix2, iy2] = polarPoint(center, inner, end)
  const [ix1, iy1] = polarPoint(center, inner, start)
  const large = end - start > 180 ? 1 : 0
  const fill = (value) => Number(value.toFixed(2))
  return [
    `M${fill(ox1)} ${fill(oy1)}`,
    `A${outer} ${outer} 0 ${large} 1 ${fill(ox2)} ${fill(oy2)}`,
    `L${fill(ix2)} ${fill(iy2)}`,
    `A${inner} ${inner} 0 ${large} 0 ${fill(ix1)} ${fill(iy1)}`,
    'Z',
  ].join(' ')
}

export function wheelIndexAt(dx, dy, count, deadzone = 26) {
  const total = Number(count) || 0
  if (!total || Math.hypot(dx, dy) < deadzone) return -1
  let angle = Math.atan2(dy, dx) + Math.PI / 2
  if (angle < 0) angle += Math.PI * 2
  const step = (Math.PI * 2) / total
  return Math.round(angle / step) % total
}

export function applyWheelDrop(ids, drag, targetIndex = -1, limit = Number.POSITIVE_INFINITY) {
  const list = Array.isArray(ids) ? [...ids] : []
  if (!drag || !drag.id) return list
  if (drag.kind === 'wheel') {
    const from = list.indexOf(drag.id)
    if (from < 0 || targetIndex < 0 || targetIndex >= list.length || from === targetIndex) return list
    const [moved] = list.splice(from, 1)
    list.splice(targetIndex, 0, moved)
    return list
  }
  if (drag.kind === 'tray') {
    if (list.includes(drag.id)) return list
    if (list.length >= limit) {
      if (targetIndex >= 0 && targetIndex < list.length) list[targetIndex] = drag.id
      return list
    }
    const at = targetIndex < 0 || targetIndex > list.length ? list.length : targetIndex
    list.splice(at, 0, drag.id)
    return list
  }
  return list
}

export function resolveWheelItems(actions, configured, defaults) {
  const byId = new Map((actions || []).map((item) => [item.id, item]))
  const wanted =
    Array.isArray(configured) && configured.length ? configured : Array.isArray(defaults) ? defaults : []
  const out = []
  const seen = new Set()
  for (const id of wanted) {
    if (seen.has(id)) continue
    const item = byId.get(id)
    if (!item) continue
    seen.add(id)
    out.push(item)
  }
  return out
}
