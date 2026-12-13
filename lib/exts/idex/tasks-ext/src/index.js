/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 09:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:11:00
 * @FilePath: \lib\exts\idex\tasks-ext\src\index.js
 * @Description: 任务面板插件：Dock 里列 npm scripts、Maven 生命周期与 Gradle 任务，点一项起进程看输出。
 */

export default {
  id: 'tasks',
  apiVersion: 3,
  name: '任务',
  defaultEnabled: true,
  permissions: ['files', 'shell'],
  settings: {
    category: '任务',
    icon: 'mdi-play-box-multiple-outline',
    schema: [
      {
        key: 'npm',
        label: '列 npm scripts',
        description: '根目录与两层内的 package.json，按脚本名列出。',
        type: 'bool',
        default: true,
      },
      {
        key: 'maven',
        label: '列 Maven 任务',
        description: '根 pom 与 <modules> 里的模块，按常用生命周期阶段列出。',
        type: 'bool',
        default: true,
      },
      {
        key: 'gradle',
        label: '列 Gradle 任务',
        description: '先给常用任务；点刷新才跑一次 Gradle 任务发现。',
        type: 'bool',
        default: true,
      },
    ],
  },
  contributes: {
    'dock.views': [
      {
        id: 'tasks',
        title: '任务',
        icon: 'mdi-play-box-multiple-outline',
        placement: 'bottom',
        available: (ws) => !!(ws && ws.root),
        load: () => import('./TasksView.vue'),
      },
    ],
  },
}
