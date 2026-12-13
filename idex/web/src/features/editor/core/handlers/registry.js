/*
 * @Author: Himmeltala
 * @Date: 2026-11-24 16:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 22:30:00
 * @FilePath: \idex\web\src\features\editor\core\handlers\registry.js
 * @Description: 语言处理器注册表：后缀分派、服务器查询与兜底。
 */
import generic from './generic.js'
import { extensionOf } from './extension.js'

// 语言处理器由插件贡献，启动后注册进来。
let LIST = []
let BY_EXT = new Map()

export function buildIndex(list) {
  const index = new Map()
  for (const handler of list) {
    for (const ext of handler.extensions) {
      if (index.has(ext)) {
        throw new Error(`后缀 ${ext} 重复注册`)
      }
      index.set(ext, handler)
    }
  }
  return index
}

// 后注册的处理器与已有后缀冲突时只跳过它，别影响其他语言。
export function registerHandlers(list) {
  const index = new Map()
  const accepted = []
  for (const handler of list || []) {
    if (!handler || typeof handler.id !== 'string' || !Array.isArray(handler.extensions)) continue
    if (handler.extensions.some((ext) => index.has(ext))) {
      console.warn(`[idex] 语言 ${handler.id} 的后缀与已注册语言重复，已跳过`)
      continue
    }
    for (const ext of handler.extensions) index.set(ext, handler)
    accepted.push(handler)
  }
  LIST = accepted
  BY_EXT = index
}

export function handlers() {
  return [...LIST, generic]
}

export function handlerOf(path) {
  return BY_EXT.get(extensionOf(path)) || generic
}
