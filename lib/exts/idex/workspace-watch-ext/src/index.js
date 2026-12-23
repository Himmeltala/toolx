/*
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-23 22:45:00
 * @FilePath: \lib\exts\idex\workspace-watch-ext\src\index.js
 * @Description: 工作副本巡检插件：定时检查所有 Git 与 SVN 工作副本，在顶栏提示待提交项。
 */

import { createScheduler, DEFAULT_CRON } from './scheduler.js'
import { watchState } from './watchStore.js'

let scheduler = null

export async function refreshNow() {
  if (!scheduler) return
  await scheduler.refresh()
}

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
    commands: [
      {
        id: 'check',
        label: '立即检查工作副本',
        description: '重新检查所有 Git 与 SVN 工作副本的待提交改动',
        icon: 'mdi-source-branch-sync',
        run: async (ctx = {}) => {
          if (!scheduler) return
          const checkNow = scheduler.refresh()
          await checkNow
          const notify = ctx.services && ctx.services.notify
          if (typeof notify !== 'function') return
          if (watchState.lastError) {
            notify(`工作副本检查失败：${watchState.lastError}`, 'error')
            return
          }
          const count = watchState.items.length
          notify(count ? `工作副本检查完成，${count} 个有待提交改动` : '工作副本检查完成，未发现待提交改动')
        },
      },
    ],
  },
  activate(context) {
    const current = createScheduler({
      settings: context.settings,
      services: context.services,
      state: watchState,
      log: context.log,
    })
    scheduler = current
    current.start()
    return () => {
      current.dispose()
      if (scheduler === current) scheduler = null
    }
  },
}
