/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 21:25:36
 * @FilePath: \idex\web\src\features\browse\lib\browseOps.js
 * @Description: 浏览页新建与改名的名字校验、过大文件判定和路径小工具。
 */
// 浏览页新建、改名的名字校验，过大文件不预览的判定，以及几个通用的路径小工具；纯函数，接口那边同样有这道校验。

// 默认预览上限，实际值来自设置 explorer.view.preview_max_kb；服务端同样按设置校验。
export const DEFAULT_PREVIEW_MAX = 512 * 1024

// 名字只认单个文件名或目录名；空、. 与 .. 之外都不能带路径分隔符。
export function entryNameProblem(name) {
  if (!name) return '名字不能为空'
  if (name === '.' || name === '..' || /[/\\]/.test(name)) return '名字里不能带路径分隔符'
  return ''
}

export function isHeldNode(node, max = DEFAULT_PREVIEW_MAX) {
  return !!node && node.type === 'file' && Number(node.size) > max
}

export function extensionOf(path) {
  const name = String(path || '')
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}
