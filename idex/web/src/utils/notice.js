/*
 * @Author: Himmeltala
 * @Date: 2026-11-24 22:28:38
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \idex\web\src\utils\notice.js
 * @Description: 全局通知与进度的公开入口：消息自动写日志，进度任务统一管理取消与收尾。
 */
import { useNotificationsStore } from '../stores/notifications.js'
import { normalizeLevel } from '../features/notifications/lib/model.js'
import { logToServer } from './logs.js'

function sourceLabel(source) {
  if (!source) return 'frontend'
  if (typeof source === 'string') return source
  const kind = source.kind ? String(source.kind) : ''
  const id = source.id ? String(source.id) : ''
  if (kind && id) return `${kind}:${id}`
  return id || kind || 'frontend'
}

function errorMessage(error, options = {}) {
  if (options.message !== undefined) return String(options.message)
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (error && typeof error === 'object' && error.message) return String(error.message)
  return '操作失败'
}

export function notify(input, options = {}) {
  const store = useNotificationsStore()
  const payload =
    typeof input === 'string'
      ? { message: input, ...(typeof options === 'string' ? { level: options } : options || {}) }
      : { ...(input || {}), ...(typeof options === 'object' && options ? options : {}) }
  const id = store.pushMessage(payload)
  const level = normalizeLevel(payload.level)
  const logLevel = level === 'error' ? 'error' : level === 'warning' ? 'warning' : 'info'
  const title = String(payload.title || '').trim()
  const message = String(payload.message || '').trim()
  const text = title && message ? `${title}：${message}` : title || message
  logToServer(logLevel, text, payload.detail || '', sourceLabel(payload.source))
  return id
}

export function toast(text, color = 'primary', detail = '') {
  return notify({ message: text, level: color, detail })
}

export function close(id) {
  useNotificationsStore().close(id)
}

export const progress = {
  start(options = {}) {
    const store = useNotificationsStore()
    const input = typeof options === 'string' ? { title: options } : { ...(options || {}) }
    const handle = store.startProgress(input)
    const fail = handle.fail
    handle.fail = (error, detail = {}) => {
      const text = errorMessage(error, detail)
      logToServer('error', text, detail.detail || '', sourceLabel(input.source))
      return fail(error, detail)
    }
    return handle
  },
}
