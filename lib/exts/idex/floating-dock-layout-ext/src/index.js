/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\floating-dock-layout-ext\src\index.js
 * @Description: 浮窗布局插件：Dock 以圆角浮窗停在右下角。
 */

export default {
  id: 'floating-dock-layout',
  apiVersion: 3,
  name: '浮窗布局',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.layouts': [
      {
        id: 'floating-dock',
        title: '浮窗',
        load: () => import('./Layout.vue'),
      },
    ],
  },
}
