/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \lib\exts\idex\workspace-watch-ext\src\index.js
 * @Description: 工作副本巡检插件：定时检查所有 Git 与 SVN 工作副本，在顶栏提示待提交项。
 */

import { createScheduler, DEFAULT_CRON } from './scheduler.js'
import { watchState } from './watchStore.js'

export default {
  id: 'workspace-watch',
  apiVersion: 3,
  name: '工作副本巡检',
  defaultEnabled: true,
  permissions: ['files', 'shell'],
  settings: {
    category: '工作副本巡检',
    icon: 'mdi-source-branch-sync',
    schema: [
      {
        key: 'schedule',
        label: '检查周期',
        description: '按 Cron 规则定时检查所有 Git 与 SVN 工作副本。',
        type: 'string',
        default: DEFAULT_CRON,
        renderer: 'cron',
      },
      {
        key: 'ignore',
        label: '忽略文件',
        description: '一行一条，支持注释、取反、目录与通配符。',
        type: 'string',
        default: '',
        renderer: 'textarea',
      },
    ],
  },
  contributes: {
    'header.items': [
      {
        id: 'pending',
        order: 0,
        load: () => import('./HeaderStatus.vue'),
      },
    ],
  },
  activate(context) {
    const scheduler = createScheduler({
      settings: context.settings,
      services: context.services,
      state: watchState,
      log: context.log,
    })
    scheduler.start()
    return () => scheduler.dispose()
  },
}
