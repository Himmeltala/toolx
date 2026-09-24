/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 23:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 23:30:00
 * @FilePath: \lib\exts\idex\archive-ext\src\archiveTree.js
 * @Description: 归档条目的目录树：补出隐式目录，目录在前按名排序，按折叠集合摊平。
 */

// 条目名去开头的 ./ 与末尾斜杠，空段丢掉。
export function cleanEntry(name) {
  return String(name || '')
    .replace(/^\.?\//, '')
    .replace(/\/+$/, '')
    .split('/')
    .filter((part) => part && part !== '.')
    .join('/')
}

// 后端给的是扁平条目表；这里按路径补出中间目录，同名条目只留第一条。
export function buildTree(entries) {
  const roots = []
  const nodes = new Map()

  function childrenOf(segments) {
    let list = roots
    let prefix = ''
    for (const name of segments) {
      prefix = prefix ? `${prefix}/${name}` : name
      let node = nodes.get(prefix)
      if (!node) {
        node = { name, path: prefix, dir: true, size: 0, mtime: 0, children: [] }
        nodes.set(prefix, node)
        list.push(node)
      }
      list = node.children
    }
    return list
  }

  for (const entry of entries || []) {
    const cleaned = cleanEntry(entry && entry.name)
    if (!cleaned) continue
    const parts = cleaned.split('/')
    const dir = !!(entry && entry.dir)
    const list = childrenOf(parts.slice(0, -1))
    const path = parts.join('/')
    const size = Number(entry.size) || 0
    const mtime = Number(entry.mtime) || 0
    let node = nodes.get(path)
    if (!node) {
      node = { name: parts[parts.length - 1], path, dir, size: dir ? 0 : size, mtime, children: [] }
      nodes.set(path, node)
      list.push(node)
    } else if (dir) {
      // 隐式目录后面真遇到目录条目，留个时间即可；同名文件条目只留第一条。
      node.dir = true
      if (!node.mtime) node.mtime = mtime
    }
  }

  sortNodes(roots)
  return roots
}

// 目录在前，同类按名称自然排序。
function sortNodes(nodes) {
  nodes.sort((left, right) => {
    if (left.dir !== right.dir) return left.dir ? -1 : 1
    return left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' })
  })
  for (const node of nodes) sortNodes(node.children)
}

// 按折叠集合摊平成带层级的行，收起目录的子树不出现。
export function flattenTree(nodes, collapsed = new Set()) {
  const rows = []
  const walk = (list, depth) => {
    for (const node of list) {
      rows.push({ node, depth })
      if (node.dir && !collapsed.has(node.path)) walk(node.children, depth + 1)
    }
  }
  walk(nodes, 0)
  return rows
}
