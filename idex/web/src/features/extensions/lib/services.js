/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 19:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \idex\web\src\features\extensions\lib\services.js
 * @Description: 插件能用的 idex 能力：宿主登记的那部分加事件总线，按插件 id 包一层命名空间。
 */

import { emitEvent, onEvent, onceEvent } from './events.js'
import { onBackendEvent } from './backendEvents.js'

// Dock 视图等组件用 provide/inject 拿同一入口。
export const EXTENSION_SERVICES_KEY = Symbol('idex.extension.services')

let services = {}
const scoped = new Map()

// 各功能登记自己那几项，同名后者覆盖。
export function setExtensionServices(next) {
  if (!next || typeof next !== 'object') return
  services = { ...services, ...next }
  scoped.clear()
}

// 卸载时只摘自己登记的，不碰别人的能力。
export function clearExtensionServices(keys = null) {
  if (!keys) {
    services = {}
    scoped.clear()
    return
  }
  const next = { ...services }
  for (const key of keys) delete next[key]
  services = next
  scoped.clear()
}

function withPluginSource(base, id) {
  return (input, color) => {
    if (typeof input === 'string') {
      return base({ message: input, level: color || 'info', source: { kind: 'plugin', id } })
    }
    return base({ ...(input || {}), source: (input && input.source) || { kind: 'plugin', id } })
  }
}

function withPluginProgress(base, id) {
  if (!base || typeof base.start !== 'function') return base
  return {
    ...base,
    start(options = {}) {
      const input = typeof options === 'string' ? { title: options } : { ...(options || {}) }
      return base.start({ ...input, source: input.source || { kind: 'plugin', id } })
    },
  }
}

// 组件与 activate 拿到的公共部分：宿主能力 + 订阅接口；发事件要按插件 id 包一层。
export function extensionServices() {
  return {
    ...services,
    events: { on: onEvent, once: onceEvent },
    backend: { on: onBackendEvent },
  }
}

export function extensionServicesFor(extensionId) {
  const id = String(extensionId || '')
  if (!id) return extensionServices()
  if (scoped.has(id)) return scoped.get(id)
  const prefix = `ext.${id}.`
  const base = extensionServices()
  const api = {
    ...base,
    notify: typeof base.notify === 'function' ? withPluginSource(base.notify, id) : base.notify,
    progress: withPluginProgress(base.progress, id),
    events: {
      on: onEvent,
      once: onceEvent,
      emit(name, payload) {
        if (typeof name !== 'string' || !name.startsWith(prefix)) {
          console.warn(`[idex] 插件 ${id} 只能发 ${prefix}* 事件，已拦下：${name}`)
          return 0
        }
        return emitEvent(name, payload)
      },
    },
  }
  scoped.set(id, api)
  return api
}
