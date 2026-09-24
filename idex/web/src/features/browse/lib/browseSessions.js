/*
 * @Author: Himmeltala
 * @Date: 2026-11-18 22:59:31
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 01:10:00
 * @FilePath: \idex\web\src\features\browse\lib\browseSessions.js
 * @Description: 按工作区记住浏览页的页签、停的位置与没保存的草稿，刷新页面也接着用。
 */

// 换工作区或切到别的页签时面板整个重挂，这里把上次的样子留在内存里，回来接着用；
// 再往本机存储里写一份，刷新页面后重新打开工作区能接上同一份页签与草稿。
const sessions = new Map()
const STORAGE_KEY = 'idex.browse.sessions'
let loaded = false

function store() {
  try {
    return globalThis.localStorage || null
  } catch (err) {
    // 隐私模式或禁用存储时按没有处理，内存里的那份照常能用。
    return null
  }
}

function load() {
  if (loaded) return
  loaded = true
  const target = store()
  if (!target) return
  try {
    const data = JSON.parse(target.getItem(STORAGE_KEY) || '{}')
    for (const [id, item] of Object.entries(data || {})) {
      if (!item || typeof item !== 'object') continue
      sessions.set(id, { ...item, drafts: new Map(item.drafts || []) })
    }
  } catch (err) {
    // 存的内容坏了就当没存过，下一次保存会覆盖掉。
  }
}

function write() {
  const target = store()
  if (!target) return
  const data = {}
  for (const [id, item] of sessions) {
    data[id] = { ...item, drafts: [...(item.drafts || [])] }
  }
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch (err) {
    // 超出配额时去掉草稿再试一次；页签与展开层次优先保住。
    try {
      for (const item of Object.values(data)) item.drafts = []
      target.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch (ignored) {
      // 还是存不下就只留内存。
    }
  }
}

export function sessionOf(id) {
  load()
  return (id && sessions.get(id)) || null
}

export function saveSession(id, data) {
  if (!id) return
  load()
  sessions.set(id, data)
  write()
}
