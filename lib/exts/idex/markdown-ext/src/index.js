/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:11:00
 * @FilePath: \lib\exts\idex\markdown-ext\src\index.js
 * @Description: Markdown 编辑器插件：源码、视图、双栏与 Mermaid 预览由这里贡献。
 */
import { exportDocx, exportPdf } from './exportFile.js'

export default {
  id: 'markdown',
  apiVersion: 3,
  name: 'Markdown 编辑器',
  defaultEnabled: true,
  // 导出要起 pandoc / LibreOffice。
  permissions: ['clipboard', 'shell'],
  contributes: {
    'editor.fileHandlers': [
      {
        id: 'markdown',
        title: 'Markdown',
        extensions: ['md', 'markdown', 'mdown', 'mkd'],
        defaultMode: 'split',
        actions: [
          {
            id: 'docx',
            title: '导出 Word',
            icon: 'mdi-file-word-outline',
            run: exportDocx,
          },
          {
            id: 'pdf',
            title: '导出 PDF',
            icon: 'mdi-file-pdf-box',
            run: exportPdf,
          },
        ],
        modes: [
          {
            id: 'source',
            title: '源码',
            icon: 'mdi-code-tags',
            load: () => import('./MarkdownEditor.vue'),
          },
          {
            id: 'render',
            title: '视图',
            icon: 'mdi-eye-outline',
            load: () => import('./MarkdownView.vue'),
          },
          {
            id: 'split',
            title: '双栏',
            icon: 'mdi-view-column-outline',
            load: () => import('./MarkdownSplit.vue'),
          },
        ],
      },
    ],
  },
}
