/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:34:00
 * @FilePath: \lib\exts\idex\csv-ext\src\index.js
 * @Description: CSV/TSV 预览：交给 CsvPreview 渲染成表格，页签右键可导出 Excel。
 */

import { exportXlsx } from './exportFile.js'

export default {
  id: 'csv',
  apiVersion: 3,
  name: 'CSV 表格',
  defaultEnabled: true,
  permissions: ['files'],
  settings: {
    category: 'CSV 表格',
    icon: 'mdi-table',
    schema: [
      {
        key: 'header',
        label: '首行作表头',
        description: '关掉后所有行都按数据行显示。',
        type: 'bool',
        default: true,
      },
      {
        key: 'maxRows',
        label: '最多行数',
        description: '超过的行不渲染，表格上方标明截断。',
        type: 'int',
        default: 1000,
        minimum: 100,
        maximum: 20000,
      },
      {
        key: 'maxCols',
        label: '最多列数',
        description: '超过的列不渲染。',
        type: 'int',
        default: 60,
        minimum: 5,
        maximum: 200,
      },
    ],
  },
  contributes: {
    'editor.viewers': [
      {
        id: 'csv-table',
        label: '查看表格',
        source: 'raw',
        extensions: ['csv', 'tsv'],
        load: () => import('./CsvPreview.vue'),
        actions: [
          {
            id: 'xlsx',
            title: '导出 Excel',
            icon: 'mdi-file-excel-outline',
            run: exportXlsx,
          },
        ],
      },
    ],
  },
}
