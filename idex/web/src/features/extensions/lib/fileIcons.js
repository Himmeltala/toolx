/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 23:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 23:50:00
 * @FilePath: \idex\web\src\features\extensions\lib\fileIcons.js
 * @Description: 文件与目录图标解析：先用扩展提供的表，没命中回落共享库。
 */
// 图标主题各管各的：只取选中扩展的那一份；选中的没启用就退回全部已启用主题。
export function themedIconSets(contributions, themeId) {
  const all = (contributions || []).filter((item) => item && item.value)
  const hit = all.find((item) => item.extension && item.extension.id === themeId)
  if (hit) return [hit.value]
  return all.map((item) => item.value)
}

export function iconResolver(contributions, fallbackIcon = null) {
  const names = {}
  const extensions = {}
  const folders = {}
  let fallback = null
  let resolver = null
  for (const item of contributions || []) {
    if (!item) continue
    if (!resolver && typeof item.resolve === 'function') resolver = item.resolve
    Object.assign(names, item.names || {})
    Object.assign(extensions, item.extensions || {})
    Object.assign(folders, item.folders || {})
    if (item.default) fallback = item.default
  }
  // 自定义解析函数自己处理目录与展开状态；返空时由调用方回落内置文件夹图标。
  if (resolver) return (name, state) => resolver(name, state)
  return (name, state = {}) => {
    const base = String(name || '').split('/').pop().toLowerCase()
    const exact = names[base]
    if (exact) return exact
    if (state.dir) {
      // 目录名特判优先：可以是固定图标，也可以分展开与收起两份。
      const named = folders.names && folders.names[base]
      if (named && named.icon) return named
      if (named) {
        const hit = named[state.open ? 'open' : 'closed']
        if (hit) return hit
      }
      return folders[state.open ? 'open' : 'closed'] || null
    }
    const dot = base.lastIndexOf('.')
    const fallbackOf = fallbackIcon ? fallbackIcon(name) : { icon: 'mdi-file-outline', color: '' }
    if (dot < 0) return fallback || fallbackOf
    return extensions[base.slice(dot + 1)] || fallback || fallbackOf
  }
}
