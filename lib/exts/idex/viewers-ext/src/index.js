/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 22:45:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 22:45:00
 * @FilePath: \lib\exts\idex\viewers-ext\src\index.js
 * @Description: 文件预览扩展：图片与 Office/PDF 两类查看器。
 */

const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'avif']
const OFFICE = ['doc', 'docx', 'xls', 'xlsx', 'xlsm', 'ppt', 'pptx', 'pdf']

export default {
  id: 'viewers',
  apiVersion: 3,
  name: '文件预览',
  defaultEnabled: true,
  permissions: ['files'],
  contributes: {
    'editor.viewers': [
      {
        id: 'image',
        label: '查看图片',
        source: 'raw',
        extensions: IMAGE,
        load: () => import('./ImagePreview.vue'),
      },
      {
        id: 'office',
        label: '查看预览',
        // Office/PDF 走后端转换后的预览地址。
        source: 'preview',
        extensions: OFFICE,
        load: () => import('./PdfPreview.vue'),
      },
    ],
  },
}
