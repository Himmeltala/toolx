/*
 * @Author: Himmeltala
 * @Date: 2026-11-28 10:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-17 00:00:00
 * @FilePath: \idex\web\src\features\settings\lib\sections.js
 * @Description: 设置弹窗的分类图标：按登记表里的组名取，没有登记的用通用图标。
 */

const GROUP_ICONS = {
  搜索: 'mdi-magnify',
  编辑器: 'mdi-palette-outline',
  提交记录: 'mdi-graph-outline',
  终端: 'mdi-console',
  动画: 'mdi-transition',
  顶栏: 'mdi-view-compact-outline',
  资源管理器: 'mdi-folder-open-outline',
  查看限制: 'mdi-file-eye-outline',
  快捷键: 'mdi-keyboard-outline',
}

export function groupIcon(title) {
  return GROUP_ICONS[title] || 'mdi-cog-outline'
}

