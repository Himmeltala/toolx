/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 02:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\extensions\lib\events.js
 * @Description: 插件事件总线：宿主事件与插件命名空间事件共用一份订阅表。
 */

const listeners = new Map()

export function onEvent(name, callback) {
  if (typeof name !== 'string' || !name || typeof callback !== 'function') return () => {}
  const list = listeners.get(name) || listeners.set(name, new Set()).get(name)
  list.add(callback)
  let off = false
  return () => {
    if (off) return
    off = true
    list.delete(callback)
    if (!list.size) listeners.delete(name)
  }
}

export function onceEvent(name, callback) {
  const off = onEvent(name, (payload) => {
    off()
    callback(payload)
  })
  return off
}

// 宿主自己发事件走这里；插件只能发 ext.<id>.*，由 services 包装拦一道。
export function emitEvent(name, payload) {
  if (typeof name !== 'string' || !name) return 0
  const list = listeners.get(name)
  if (!list) return 0
  let sent = 0
  for (const callback of [...list]) {
    try {
      callback(payload)
      sent += 1
    } catch (err) {
      console.warn(`[idex] 扩展事件 ${name} 的回调出错`, err)
    }
  }
  return sent
}
