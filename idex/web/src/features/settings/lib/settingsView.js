/*
 * @Author: Himmeltala
 * @Date: 2026-11-28 10:09:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-28 10:09:00
 * @FilePath: \idex\web\src\features\settings\lib\settingsView.js
 * @Description: 设置弹窗的纯视图逻辑：按登记表分组、搜索与「只看已修改」过滤。
 */

// 搜索词按空格拆开，每个词都要在标题、说明或键里出现；@modified 单独当过滤开关。
export function parseQuery(text) {
  const words = []
  let modified = false
  for (const part of String(text || '').trim().toLowerCase().split(/\s+/)) {
    if (!part) continue
    if (part === '@modified' || part === '@修改') modified = true
    else words.push(part)
  }
  return { words, modified }
}

export function matchesSetting(item, words) {
  if (!words.length) return true
  const haystack = [item.label, item.description, item.key, item.group, item.section]
    .join(' ')
    .toLowerCase()
  return words.every((word) => haystack.includes(word))
}

export function filterSettings(schema, text, options = {}) {
  const { words, modified } = parseQuery(text)
  const dirty = options.dirty || new Set()
  const onlyModified = options.onlyModified || modified
  return (schema || []).filter((item) => {
    if (onlyModified && !dirty.has(item.key)) return false
    return matchesSetting(item, words)
  })
}

// 一行所在的分类路径：系统登记表写成「系统 + 分类」，扩展行自带含「扩展」的完整路径。
export function groupPathOf(item) {
  if (item && Array.isArray(item.groupPath) && item.groupPath.length) return item.groupPath
  return ['系统', (item && item.group) || '其他']
}

export function groupKeyOf(path) {
  return path.join('\u0000')
}

// 按分类路径分组，组内保持登记表的顺序；分组顺序按首次出现决定。
export function groupSettings(schema) {
  const groups = []
  const index = new Map()
  for (const item of schema || []) {
    const path = groupPathOf(item)
    const key = groupKeyOf(path)
    let group = index.get(key)
    if (!group) {
      group = { key, title: path[path.length - 1], path, items: [] }
      index.set(key, group)
      groups.push(group)
    }
    group.items.push(item)
  }
  return groups
}

// 分类里是否有一项已修改，左侧导航用来点一个小圆点。
export function groupModified(group, dirty) {
  return (group.items || []).some((item) => dirty.has(item.key))
}

// 同一层里没有子分类的先排，有子分类的排后面；同类之间保持出现顺序。
function leavesFirst(nodes) {
  nodes.sort((left, right) => (left.children.length ? 1 : 0) - (right.children.length ? 1 : 0))
  for (const node of nodes) leavesFirst(node.children)
  return nodes
}

// 左侧导航树：顶层只有系统与扩展，扩展下的分类可嵌套任意层；同一段路径只建一个节点。
export function navTree(schema) {
  const roots = []
  const nodes = new Map()
  for (const group of groupSettings(schema)) {
    const path = []
    for (const title of group.path) {
      path.push(title)
      const key = groupKeyOf(path)
      let node = nodes.get(key)
      if (!node) {
        node = { key, title, path: [...path], children: [] }
        nodes.set(key, node)
        const parent = nodes.get(groupKeyOf(path.slice(0, -1)))
        if (parent) parent.children.push(node)
        else roots.push(node)
      }
    }
    nodes.get(groupKeyOf(group.path)).group = group
  }
  return leavesFirst(roots)
}
