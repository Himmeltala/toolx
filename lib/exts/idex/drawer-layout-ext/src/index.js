/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\drawer-layout-ext\src\index.js
 * @Description: 抽屉布局插件：工作副本栏覆盖在正文上方，按需展开。
 */

export default {
  id: 'drawer-layout',
  apiVersion: 3,
  name: '抽屉布局',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.layouts': [
      {
        id: 'drawer',
        title: '抽屉',
        load: () => import('./Layout.vue'),
      },
    ],
  },
}
