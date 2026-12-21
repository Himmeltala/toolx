/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\bottom-dock-layout-ext\src\index.js
 * @Description: 底部面板布局插件：Dock 内嵌在正文下方。
 */

export default {
  id: 'bottom-dock-layout',
  apiVersion: 3,
  name: '底部面板布局',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.layouts': [
      {
        id: 'bottom-dock',
        title: '底部面板',
        load: () => import('./Layout.vue'),
      },
    ],
  },
}
