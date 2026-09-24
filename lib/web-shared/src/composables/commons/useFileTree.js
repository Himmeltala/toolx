/*
 * @Author: Himmeltala
 * @Date: 2026-11-13 15:59:56
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\src\composables\commons\useFileTree.js
 * @Description: 
 */

// 把带路径的列表摆成目录树：目录在前、文件在后，各自按名字排。
// source 可以是数组、ref 或取数组的函数；decorate 给文件行补展示字段。

import { computed, reactive, unref } from 'vue'

function buildTree(items) {
  const root = { path: '', dirs: new Map(), files: [] }
  for (const item of items) {
    const parts = String(item.path || '').split('/').filter(Boolean)
    if (!parts.length) continue
    let node = root
    for (let i = 0; i < parts.length - 1; i += 1) {
      const name = parts[i]
      let child = node.dirs.get(name)
      if (!child) {
        child = { name, path: node.path ? `${node.path}/${name}` : name, dirs: new Map(), files: [] }
        node.dirs.set(name, child)
      }
      node = child
    }
    node.files.push({ ...item, name: parts[parts.length - 1] })
  }
  return root
}

// 目录行右侧显示的条目数，含子目录里的。
function countIn(node) {
  let total = node.files.length
  for (const child of node.dirs.values()) total += countIn(child)
  return total
}

// 摊平成一行一条；collapsed 里的目录只留目录行本身。导出图片这类一次性摊平直接调用。
export function treeRows(items, collapsed = {}, decorate = () => ({})) {
  function flatten(node, depth) {
    const out = []
    const dirs = [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    for (const dir of dirs) {
      out.push({ kind: 'dir', name: dir.name, path: dir.path, depth, count: countIn(dir) })
      if (!collapsed[dir.path]) out.push(...flatten(dir, depth + 1))
    }
    const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    for (const file of files) {
      out.push({ kind: 'file', name: file.name, path: file.path, depth, file, ...decorate(file) })
    }
    return out
  }
  return flatten(buildTree(Array.isArray(items) ? items : []), 0)
}

export function useFileTree(source, decorate = () => ({})) {
  // 收起过的目录记在这里，换工作副本时由调用方决定要不要清。
  const collapsed = reactive({})

  function list() {
    const items = typeof source === 'function' ? source() : unref(source)
    return Array.isArray(items) ? items : []
  }

  const rows = computed(() => treeRows(list(), collapsed, decorate))

  function toggle(path) {
    collapsed[path] = !collapsed[path]
  }

  return { rows, collapsed, toggle }
}
