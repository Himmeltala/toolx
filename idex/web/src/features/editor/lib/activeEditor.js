/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 17:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 17:10:00
 * @FilePath: \idex\web\src\features\editor\lib\activeEditor.js
 * @Description: 当前编辑器的全局入口：浏览页挂载时登记，插件经 services.editor 读写选区。
 */

let api = null

// 浏览页挂载时登记；换走或卸载时传 null 摘掉。
export function setActiveEditorApi(next) {
  api = next && typeof next === 'object' ? next : null
}

export function activeEditorSelection() {
  return api ? api.selection() : null
}

export function applyActiveEditorEdit(range, text) {
  if (!api) throw new Error('当前没有打开的编辑器')
  return api.applyEdit(range, text)
}
