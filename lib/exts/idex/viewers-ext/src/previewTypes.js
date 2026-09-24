/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 22:45:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 22:45:00
 * @FilePath: \lib\exts\idex\viewers-ext\src\previewTypes.js
 * @Description: 扩展名归属，预览扩展内部共用。
 */

export function extensionOf(path) {
  const name = String(path || '').split('/').pop() || ''
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}
