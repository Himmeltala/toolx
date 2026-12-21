/*
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\workbench-layout-ext\src\index.js
 * @Description: 工作台布局插件：三栏式排布，右侧内嵌 Dock。
 */

export default {
  id: 'workbench-layout',
  apiVersion: 3,
  name: '工作台布局',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.layouts': [
      {
        id: 'workbench',
        title: '工作台',
        load: () => import('./Layout.vue'),
      },
    ],
  },
}
