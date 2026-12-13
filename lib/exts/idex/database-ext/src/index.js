/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 20:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:46:00
 * @FilePath: \lib\exts\idex\database-ext\src\index.js
 * @Description: 数据库插件：Dock 里的连接浏览视图，首版接 MySQL，适配器可继续扩。
 */

export default {
  id: 'database',
  apiVersion: 3,
  name: '数据库',
  defaultEnabled: true,
  permissions: ['network'],
  settings: {
    category: '数据库',
    icon: 'mdi-database',
    schema: [
      {
        key: 'pageSize',
        label: '默认每页行数',
        description: '连接弹窗与数据页可临时改。',
        type: 'int',
        default: 50,
        minimum: 10,
        maximum: 200,
      },
    ],
  },
  contributes: {
    'dock.views': [
      {
        id: 'database',
        title: '数据库',
        icon: 'mdi-database',
        load: () => import('./DatabaseView.vue'),
      },
    ],
  },
}
