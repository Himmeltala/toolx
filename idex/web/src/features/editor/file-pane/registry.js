/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \idex\web\src\features\editor\file-pane\registry.js
 * @Description: idex 文件视图分派：插件处理器优先，其余文本走内置源码视图。
 */
import { languageOf } from '@toolx/web-shared/highlight'

// 插件没有接管时，代码与纯文本都由 idex 的代码编辑器插槽显示源码。
const CODE = { id: 'code', builtin: true, modes: [{ id: 'source', title: '源码' }] }
const PLAIN = { id: 'plain', builtin: true, modes: [{ id: 'source', title: '源码' }] }

function extensionOf(path) {
  const name = String(path || '').split('/').pop() || ''
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

function validHandler(handler) {
  return !!handler && typeof handler.id === 'string' && !!handler.id
    && Array.isArray(handler.modes) && handler.modes.length > 0
}

function matches(handler, path) {
  if (!validHandler(handler)) return false
  if (typeof handler.test === 'function') return !!handler.test(path)
  return Array.isArray(handler.extensions) && handler.extensions.includes(extensionOf(path))
}

// 插件贡献的处理器优先；没有插件接管时，Markdown 也只按源码打开。
export function handlerOf(path, handlers = null) {
  if (Array.isArray(handlers)) {
    const custom = handlers.find((handler) => matches(handler, path))
    if (custom) return custom
  }
  return languageOf(path) ? CODE : PLAIN
}

export function modesOf(path, handlers = null) {
  return handlerOf(path, handlers).modes
}

export function defaultModeOf(path, handlers = null) {
  return handlerOf(path, handlers).defaultMode || ''
}

// 内置的代码/纯文本视图由调用方的编辑器插槽接管。
export function usesEditorSlot(path, hasSlot, handlers = null) {
  return Boolean(hasSlot) && handlerOf(path, handlers).builtin === true
}

export function resolveMode(mode, modes) {
  if (modes.some((item) => item.id === mode)) return mode
  return modes[0] ? modes[0].id : 'source'
}

// 带行号打开（内容搜索命中）要落到那一行：纯渲染视图定位不了，回源码；没有源码视图就留在当前。
export function viewForOpen(mode, line, modes = null) {
  if (line <= 0 || mode !== 'render') return mode
  if (Array.isArray(modes) && !modes.some((item) => item.id === 'source')) return mode
  return 'source'
}

// 视图组件加载失败：退回源码，并把原因带出去。
export function viewLoadFailure(err) {
  const detail = err && err.message ? `：${err.message}` : ''
  return { mode: 'source', message: `视图加载失败${detail}` }
}
