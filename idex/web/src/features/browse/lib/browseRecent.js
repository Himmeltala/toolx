/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 01:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 01:30:00
 * @FilePath: \idex\web\src\features\browse\lib\browseRecent.js
 * @Description: 按工作区记最近打开的文件，快速打开面板空查询时先列它们。
 */

// 只留路径，不存内容；按工作区分开，最近打开的放最前。
const STORAGE_KEY = 'idex.browse.recent'
const LIMIT = 30

function store() {
  try {
    return globalThis.localStorage || null
  } catch (err) {
    return null
  }
}

function readAll() {
  const target = store()
  if (!target) return {}
  try {
    const data = JSON.parse(target.getItem(STORAGE_KEY) || '{}')
    return data && typeof data === 'object' ? data : {}
  } catch (err) {
    return {}
  }
}

export function recentPaths(wsId) {
  if (!wsId) return []
  const list = readAll()[wsId]
  return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : []
}

export function rememberPath(wsId, path) {
  const rel = String(path || '')
  if (!wsId || !rel) return
  const all = readAll()
  const list = Array.isArray(all[wsId]) ? all[wsId] : []
  all[wsId] = [rel, ...list.filter((item) => item !== rel)].slice(0, LIMIT)
  const target = store()
  if (!target) return
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch (err) {
    // 存不下就不记，功能照常。
  }
}
