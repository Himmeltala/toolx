/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \lib\exts\idex\workspace-watch-ext\src\scheduler.js
 * @Description: 定时检查调度：按 Cron 计算下一次检查，请求后端并更新共享状态。
 */

import { watch } from 'vue'
import { isValidCron, nextRun } from './cron.js'
import { resetWatchState } from './watchStore.js'

export const DEFAULT_CRON = '*/30 * * * *'
export const CHECK_URL = '/__idex/api/workspace-watch/check'
const MAX_TIMER = 10 * 60 * 1000

export function checkUrl(ignore) {
  return `${CHECK_URL}?ignore=${encodeURIComponent(String(ignore ?? ''))}`
}

export function createScheduler({
  settings,
  services,
  state,
  log = null,
  fetchImpl = fetch,
  now = () => Date.now(),
}) {
  let disposed = false
  let timer = 0
  let dueAt = 0
  let running = false
  let queued = false
  let controller = null
  let stopSettings = null
  let stopWorkspace = null

  function config() {
    const raw = String(settings.get('schedule') ?? '').trim()
    const cron = isValidCron(raw) ? raw : DEFAULT_CRON
    const ignore = String(settings.get('ignore') ?? '')
    return { cron, ignore }
  }

  function schedule() {
    if (timer) {
      clearTimeout(timer)
      timer = 0
    }
    if (disposed) return
    const { cron } = config()
    dueAt = nextRun(cron, now()) || 0
    state.nextAt = dueAt
    if (dueAt) arm()
  }

  function arm() {
    if (disposed) return
    const wait = Math.min(Math.max(dueAt - now(), 0), MAX_TIMER)
    timer = setTimeout(onTimer, wait)
  }

  function onTimer() {
    timer = 0
    if (disposed) return
    if (now() + 500 < dueAt) {
      arm()
      return
    }
    refresh()
  }

  function apply(data) {
    const items = Array.isArray(data && data.items)
      ? data.items.filter((item) => item && typeof item.id === 'string')
      : []
    state.items = items
    state.errors = Array.isArray(data && data.errors) ? data.errors : []
    state.checkedAt = Number(data && data.checkedAt) || now()
    state.loaded = true
  }

  async function perform() {
    const { ignore } = config()
    try {
      const response = await fetchImpl(checkUrl(ignore), {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      })
      let data = null
      try {
        data = await response.json()
      } catch (err) {
        data = null
      }
      if (!response.ok) {
        throw new Error((data && data.error) || `检查失败（HTTP ${response.status}）`)
      }
      if (disposed) return
      apply(data || {})
      state.lastError = ''
    } catch (err) {
      if (err && err.name === 'AbortError') return
      state.lastError = err && err.message ? err.message : '检查失败'
      if (typeof log === 'function') log('检查工作副本失败', state.lastError)
    }
  }

  async function refresh() {
    if (disposed) return
    if (running) {
      queued = true
      return
    }
    running = true
    state.checking = true
    if (timer) {
      clearTimeout(timer)
      timer = 0
    }
    controller = typeof AbortController === 'function' ? new AbortController() : null
    try {
      await perform()
    } finally {
      running = false
      state.checking = false
      controller = null
      if (disposed) return
      if (queued) {
        queued = false
        refresh()
      } else {
        schedule()
      }
    }
  }

  function start() {
    disposed = false
    stopSettings = watch(
      () => [String(settings.get('schedule') ?? ''), String(settings.get('ignore') ?? '')],
      () => {
        refresh()
      },
    )
    if (services.workspace && typeof services.workspace.list === 'function') {
      stopWorkspace = watch(
        () =>
          (services.workspace.list() || [])
            .map((item) => `${item.id}|${item.root}|${item.vcs}`)
            .join('\n'),
        () => {
          refresh()
        },
      )
    }
    refresh()
  }

  function dispose() {
    disposed = true
    if (timer) {
      clearTimeout(timer)
      timer = 0
    }
    if (controller) controller.abort()
    if (typeof stopSettings === 'function') stopSettings()
    if (typeof stopWorkspace === 'function') stopWorkspace()
    stopSettings = null
    stopWorkspace = null
    resetWatchState(state)
  }

  return { start, refresh, dispose }
}
