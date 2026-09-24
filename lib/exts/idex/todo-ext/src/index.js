/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 02:20:00
 * @FilePath: \lib\exts\idex\todo-ext\src\index.js
 * @Description: 待办扩展：Dock 里的待办视图，扫描 TODO 一类注释。
 */

export default {
  id: 'todo',
  apiVersion: 3,
  name: '待办',
  defaultEnabled: true,
  permissions: ['files'],
  settings: {
    category: '待办',
    icon: 'mdi-checkbox-marked-outline',
    schema: [
      {
        key: 'markers',
        label: '标记词',
        description: '逗号分隔，例如 TODO,FIXME。',
        type: 'string',
        default: 'TODO,FIXME,HACK,XXX',
      },
      {
        key: 'skipDirs',
        label: '跳过目录',
        description: '逗号分隔；依赖、构建与版本库目录默认跳过。',
        type: 'string',
        default: 'node_modules,dist,build,target,vendor',
      },
      {
        key: 'maxResults',
        label: '最多条数',
        description: '到上限后标为已截断。',
        type: 'int',
        default: 500,
        minimum: 50,
        maximum: 5000,
      },
    ],
  },
  contributes: {
    'dock.views': [
      {
        id: 'todo',
        title: '待办',
        icon: 'mdi-checkbox-marked-outline',
        placement: 'bottom',
        available: (ws) => !!(ws && ws.root),
        load: () => import('./TodoView.vue'),
      },
    ],
  },
}
