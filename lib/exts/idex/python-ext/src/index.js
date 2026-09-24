/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 02:00:00
 * @FilePath: \lib\exts\idex\python-ext\src\index.js
 * @Description: Python 语言支持扩展。
 */
import handler from './python.js'

export default {
  id: 'python',
  apiVersion: 3,
  name: '语言：Python',
  defaultEnabled: true,
  permissions: [],
  settings: {
    category: ['语言', 'Python'],
    icon: 'mdi-language-python',
    server: 'python',
    schema: [
      {
        key: 'enabled',
        label: '启用语言服务器',
        description: '关掉后切到这类文件不会启动服务器。需要安装：npm i -g pyright',
        type: 'bool',
        default: true,
      },
    ],
  },
  contributes: { 'editor.languages': [handler] },
}
