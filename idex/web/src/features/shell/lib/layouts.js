/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\lib\layouts.js
 * @Description: 布局插件的选择规则：选中项缺失或不可用时由宿主回落到默认布局。
 */

export const DEFAULT_LAYOUT_ID = 'default'

export function selectLayout(contributions, selectedId) {
  if (typeof selectedId !== 'string' || !selectedId || selectedId === DEFAULT_LAYOUT_ID) return null
  const list = Array.isArray(contributions) ? contributions : []
  return (
    list.find(
      ({ value }) => value && value.id === selectedId && typeof value.load === 'function',
    ) || null
  )
}
