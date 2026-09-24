/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 22:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 22:30:00
 * @FilePath: \lib\exts\idex\typescript-ext\src\extension.js
 * @Description: 取小写扩展名，语言包内部共用。
 */

export function extensionOf(path) {
  const name = String(path || '').split('/').pop() || ''
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}
