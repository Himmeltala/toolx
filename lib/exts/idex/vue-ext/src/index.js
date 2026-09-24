/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 02:00:00
 * @FilePath: \lib\exts\idex\vue-ext\src\index.js
 * @Description: Vue 语言支持扩展。
 */
import handler from './vue.js'

export default {
  id: 'vue',
  apiVersion: 3,
  name: '语言：Vue',
  defaultEnabled: true,
  permissions: [],
  settings: {
    category: ['语言', 'Vue'],
    icon: 'mdi-vuejs',
    server: 'vue',
    schema: [
      {
        key: 'enabled',
        label: '启用语言服务器',
        description: '关掉后切到这类文件不会启动服务器。需要安装：npm i -g @vue/language-server typescript-language-server',
        type: 'bool',
        default: true,
      },
    ],
  },
  contributes: { 'editor.languages': [handler] },
}
