/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 22:06:36
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 01:15:00
 * @FilePath: \idex\web\src\stores\notifications.js
 * @Description: 全局通知与进度任务的唯一状态：消息自动消失、进度更新、取消信号与订阅。
 */

import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  applyProgressPatch,
  clampPercent,
  defaultTimeout,
  isTerminalState,
  messageKey,
  normalizeActions,
  normalizeLevel,
  normalizeTimeout,
} from '../features/notifications/lib/model.js'

const MAX_ITEMS = 24

export const useNotificationsStore = defineStore('notifications', () => {
  const items = ref([])
  const timers = new Map()
  const handles = new Map()
  let seq = 0

  function nextId(prefix) {
    seq += 1
    return `${prefix}-${seq}`
  }

  function find(id) {
    return items.value.find((item) => item.id === id) || null
  }

  function clearTimer(id) {
    if (!timers.has(id)) return
    clearTimeout(timers.get(id))
    timers.delete(id)
  }

  function schedule(id, timeout) {
    clearTimer(id)
    if (!(timeout > 0)) return
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id)
        close(id)
      }, timeout),
    )
  }

  function removeItem(id) {
    clearTimer(id)
    handles.delete(id)
    const index = items.value.findIndex((item) => item.id === id)
    if (index >= 0) items.value.splice(index, 1)
  }

  function close(id) {
    removeItem(id)
  }

  function clear() {
    for (const id of [...timers.keys()]) clearTimeout(timers.get(id))
    timers.clear()
    handles.clear()
    items.value = []
  }

  function trim() {
    while (items.value.length > MAX_ITEMS) {
      const index = items.value.findIndex(
        (item) => item.kind === 'message' || isTerminalState(item.state),
      )
      if (index < 0) break
      removeItem(items.value[index].id)
    }
  }

  function pushMessage(input = {}) {
    const level = normalizeLevel(input.level)
    const timeout = normalizeTimeout(input.timeout, defaultTimeout(level))
    const next = {
      level,
      title: String(input.title || ''),
      message: String(input.message || ''),
      detail: String(input.detail || ''),
      actions: normalizeActions(input.actions),
    }
    const key = messageKey(next)
    const existing = items.value.find((item) => item.kind === 'message' && messageKey(item) === key)
    if (existing) {
      existing.count = (existing.count || 1) + 1
      existing.timeout = timeout
      existing.createdAt = Date.now()
      schedule(existing.id, timeout)
      return existing.id
    }
    const id = input.id && !find(String(input.id)) ? String(input.id) : nextId('notice')
    const item = {
      id,
      kind: 'message',
      ...next,
      source: input.source || null,
      count: 1,
      timeout,
      createdAt: Date.now(),
    }
    items.value.push(item)
    if (timeout > 0) schedule(id, timeout)
    trim()
    return id
  }

  function startProgress(options = {}) {
    const id = options.id && !find(String(options.id)) ? String(options.id) : nextId('progress')
    const item = {
      id,
      kind: 'progress',
      state: 'running',
      level: 'info',
      title: String(options.title || ''),
      message: String(options.message || ''),
      detail: String(options.detail || ''),
      percent: clampPercent(options.percent ?? 0),
      indeterminate: !!options.indeterminate,
      loaded: Number.isFinite(Number(options.loaded)) ? Number(options.loaded) : null,
      total: Number.isFinite(Number(options.total)) ? Number(options.total) : null,
      cancellable: !!options.cancellable,
      source: options.source || null,
      actions: [],
      timeout: 0,
      createdAt: Date.now(),
    }
    items.value.push(item)
    trim()

    const controller = new AbortController()
    const cancelHandlers = new Set()
    const changeHandlers = new Set()

    function snapshot() {
      const current = find(id)
      if (!current) return null
      return { ...current, actions: [...(current.actions || [])] }
    }

    function emitChange() {
      const snap = snapshot()
      for (const listener of [...changeHandlers]) {
        try {
          listener(snap)
        } catch (err) {
          console.warn('[idex] 进度通知回调出错', err)
        }
      }
    }

    function report(patch) {
      const current = find(id)
      if (!current || isTerminalState(current.state)) return handle
      Object.assign(current, applyProgressPatch(current, patch))
      emitChange()
      return handle
    }

    function finish(state, input = {}) {
      const current = find(id)
      if (!current || isTerminalState(current.state)) return
      const patch = typeof input === 'string' ? { message: input } : input || {}
      const level =
        state === 'failed'
          ? 'error'
          : state === 'cancelled'
            ? normalizeLevel(patch.level, 'info')
            : normalizeLevel(patch.level, 'success')
      const timeout = normalizeTimeout(patch.timeout, defaultTimeout(level))
      const next = {
        state,
        level,
        title: patch.title !== undefined ? String(patch.title) : current.title,
        message: patch.message !== undefined ? String(patch.message) : current.message,
        detail: patch.detail !== undefined ? String(patch.detail) : current.detail,
        actions: patch.actions !== undefined ? normalizeActions(patch.actions) : current.actions,
        timeout,
        indeterminate: false,
      }
      if (state === 'done') {
        next.percent = patch.percent !== undefined ? clampPercent(patch.percent) : 100
        if (!next.message) next.message = '已完成'
      } else if (state === 'failed') {
        if (!next.message) next.message = '操作失败'
      } else if (state === 'cancelled') {
        if (!next.message) next.message = '已取消'
      }
      Object.assign(current, next)
      if (timeout > 0) schedule(id, timeout)
      trim()
      emitChange()
    }

    function fail(error, options = {}) {
      const current = find(id)
      if (!current || isTerminalState(current.state)) return
      let message = options.message
      if (message === undefined) {
        if (error instanceof Error) message = error.message
        else if (typeof error === 'string') message = error
        else if (error && typeof error === 'object' && error.message) message = String(error.message)
        else message = '操作失败'
      }
      finish('failed', { ...options, message })
    }

    function cancel(reason = '用户取消') {
      const current = find(id)
      if (!current || current.state !== 'running' || !current.cancellable) return false
      current.state = 'cancelling'
      emitChange()
      controller.abort(new Error(reason))
      for (const listener of [...cancelHandlers]) {
        try {
          listener(reason)
        } catch (err) {
          console.warn('[idex] 进度取消回调出错', err)
        }
      }
      return true
    }

    function onCancel(listener) {
      if (typeof listener !== 'function') return () => {}
      if (controller.signal.aborted) {
        try {
          listener()
        } catch (err) {
          console.warn('[idex] 进度取消回调出错', err)
        }
        return () => {}
      }
      cancelHandlers.add(listener)
      return () => cancelHandlers.delete(listener)
    }

    function onChange(listener) {
      if (typeof listener !== 'function') return () => {}
      changeHandlers.add(listener)
      return () => changeHandlers.delete(listener)
    }

    const handle = {
      id,
      get signal() {
        return controller.signal
      },
      get state() {
        const current = find(id)
        return current ? current.state : 'closed'
      },
      get snapshot() {
        return snapshot()
      },
      update: report,
      report,
      cancel,
      onCancel,
      onChange,
      done(input) {
        finish('done', input)
      },
      fail,
      cancelled(input) {
        finish('cancelled', input)
      },
      close() {
        removeItem(id)
      },
    }
    handles.set(id, handle)
    return handle
  }

  function cancelProgress(id, reason) {
    return handles.get(id)?.cancel(reason) || false
  }

  return {
    items,
    pushMessage,
    startProgress,
    cancelProgress,
    close,
    clear,
  }
})
