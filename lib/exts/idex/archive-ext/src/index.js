/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 23:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 23:30:00
 * @FilePath: \lib\exts\idex\archive-ext\src\index.js
 * @Description: 归档预览：zip、jar 与 tar 系列交给 ArchivePreview 列目录与看条目。
 */

// .tar.gz 是两段后缀，用 test 而不是扩展名表认领。
const ARCHIVE = /\.(zip|jar|tar|tgz|tar\.gz)$/i

export default {
  id: 'archive',
  apiVersion: 3,
  name: '归档预览',
  defaultEnabled: true,
  permissions: ['files'],
  settings: {
    category: '归档预览',
    icon: 'mdi-archive-outline',
    schema: [
      {
        key: 'maxEntries',
        label: '最多条目',
        description: '超过的条目不列出，列表上方标明截断。',
        type: 'int',
        default: 5000,
        minimum: 100,
        maximum: 20000,
      },
      {
        key: 'maxTextKB',
        label: '文本预览上限',
        description: '单个条目的文本按 KB 截断，超过只提示大小。',
        type: 'int',
        default: 512,
        minimum: 16,
        maximum: 4096,
      },
    ],
  },
  contributes: {
    'editor.viewers': [
      {
        id: 'archive-preview',
        label: '查看归档',
        source: 'raw',
        test: (path) => ARCHIVE.test(String(path || '')),
        load: () => import('./ArchivePreview.vue'),
      },
    ],
  },
}
