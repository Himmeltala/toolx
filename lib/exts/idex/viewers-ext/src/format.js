/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 23:56:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 23:56:00
 * @FilePath: \lib\exts\idex\viewers-ext\src\format.js
 * @Description: 预览插件自用的文件大小格式，不依赖宿主共享库。
 */

export function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB']
  const precision = [0, 1, 2]
  const n = Number(bytes) || 0
  let index = 0
  while (index < units.length - 1 && n >= 1024 ** (index + 1)) index += 1
  return `${(n / 1024 ** index).toFixed(precision[index])} ${units[index]}`
}
