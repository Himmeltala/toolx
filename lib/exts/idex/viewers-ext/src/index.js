/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 22:45:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:14:00
 * @FilePath: \lib\exts\idex\viewers-ext\src\index.js
 * @Description: 文件预览插件：图片、Office/PDF 预览与页签导出动作。
 */

import { exportCsv } from './exportCsv.js'
import { exportMarkdown } from './exportMarkdown.js'

const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'avif']
// 旧版 xls 仍走 PDF 预览；只有 xlsx/xlsm 能导出 CSV。
const DOCS = ['doc', 'xls', 'ppt', 'pptx', 'pdf']
const SHEETS = ['xlsx', 'xlsm']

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
        extensions: DOCS,
        load: () => import('./PdfPreview.vue'),
      },
      {
        id: 'docx',
        label: '查看预览',
        source: 'preview',
        extensions: ['docx'],
        load: () => import('./PdfPreview.vue'),
        actions: [
          {
            id: 'markdown',
            title: '导出为 Markdown',
            icon: 'mdi-language-markdown',
            // docx 是二进制，动作按路径走后端 pandoc 转换。
            needsText: false,
            run: exportMarkdown,
          },
        ],
      },
      {
        id: 'sheet',
        label: '查看预览',
        source: 'preview',
        extensions: SHEETS,
        load: () => import('./PdfPreview.vue'),
        actions: [
          {
            id: 'csv',
            title: '导出为 CSV',
            icon: 'mdi-file-delimited-outline',
            // 表格是二进制，动作自己按路径走后端转换，不让宿主先读成文本。
            needsText: false,
            run: exportCsv,
          },
        ],
      },
    ],
  },
}
