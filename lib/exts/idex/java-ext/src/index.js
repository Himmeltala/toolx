/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 02:00:00
 * @FilePath: \lib\exts\idex\java-ext\src\index.js
 * @Description: Java 语言支持扩展。
 */
import handler from './java.js'

export default {
  id: 'java',
  apiVersion: 3,
  name: '语言：Java',
  defaultEnabled: true,
  permissions: [],
  settings: {
    category: ['语言', 'Java'],
    icon: 'mdi-language-java',
    server: 'java',
    schema: [
      {
        key: 'enabled',
        label: '启用语言服务器',
        description: '关掉后切到这类文件不会启动服务器。需要安装：装 Eclipse JDT LS，把 jdtls 放进 PATH',
        type: 'bool',
        default: true,
      },
    ],
  },
  contributes: { 'editor.languages': [handler] },
}
