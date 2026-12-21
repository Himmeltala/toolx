/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\focus-layout-ext\src\index.js
 * @Description: 专注布局插件：工作副本栏右置，Dock 保持浮动。
 */

export default {
  id: 'focus-layout',
  apiVersion: 3,
  name: '专注布局',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.layouts': [
      {
        id: 'focus',
        title: '专注',
        load: () => import('./Layout.vue'),
      },
    ],
  },
}
