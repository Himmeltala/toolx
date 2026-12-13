/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 02:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\extensions\lib\backendEvents.js
 * @Description: 后端插件事件的 SSE 通道：回调键用「插件 id:事件名」，没人订阅就断开。
 */

const listeners = new Map()
let source = null

function dispatch(key, payload) {
  const list = listeners.get(key)
  if (!list) return
  for (const callback of [...list]) {
    try {
      callback(payload)
    } catch (err) {
      console.warn(`[idex] 后端事件 ${key} 的回调出错`, err)
    }
  }
}

function ensureSource() {
  if (source || typeof EventSource === 'undefined') return
  source = new EventSource('/__idex/api/extensions/events')
  source.addEventListener('extension', (event) => {
    try {
      const message = JSON.parse(event.data)
      dispatch(`${message.extension}:${message.event}`, message.data)
    } catch (err) {
      console.warn('[idex] 后端事件格式不对', err)
    }
  })
}

function closeIfIdle() {
  if (listeners.size || !source) return
  source.close()
  source = null
}

// key 是「<插件 id>:<事件名>」；返回退订函数，最后一个订阅退掉就断开 SSE。
export function onBackendEvent(key, callback) {
  if (typeof key !== 'string' || !key || typeof callback !== 'function') return () => {}
  const list = listeners.get(key) || listeners.set(key, new Set()).get(key)
  list.add(callback)
  ensureSource()
  let off = false
  return () => {
    if (off) return
    off = true
    list.delete(callback)
    if (!list.size) listeners.delete(key)
    closeIfIdle()
  }
}
