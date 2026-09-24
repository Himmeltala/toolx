/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 23:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 23:20:00
 * @FilePath: \idex\web\src\features\editor\core\themeRegistry.js
 * @Description: 扩展配色的数据表，不带 CodeMirror 依赖，入口可先注册。
 */

let themes = []

export function registerThemes(list) {
  themes = (list || []).filter(
    (item) => item && typeof item.id === 'string' && typeof item.build === 'function',
  )
}

export function registeredThemes() {
  return themes
}
