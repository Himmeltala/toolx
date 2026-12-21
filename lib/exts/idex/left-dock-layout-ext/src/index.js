/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\left-dock-layout-ext\src\index.js
 * @Description: 左侧面板布局插件：Dock 视图收在左侧活动栏，按需展开。
 */

export default {
  id: 'left-dock-layout',
  apiVersion: 3,
  name: '左侧面板布局',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.layouts': [
      {
        id: 'left-dock',
        title: '左侧面板',
        load: () => import('./Layout.vue'),
      },
    ],
  },
}
