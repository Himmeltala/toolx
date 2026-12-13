/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 13:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:50:00
 * @FilePath: \lib\exts\idex\explorer-actions-ext\src\index.js
 * @Description: 资源管理器动作插件：在此打开终端。
 */

function dirOf(path) {
  const value = String(path || '')
  const index = value.lastIndexOf('/')
  return index < 0 ? '' : value.slice(0, index)
}

function terminalAt(ctx, dir) {
  try {
    ctx.services.terminal.open({ wsId: ctx.wsId, dir })
  } catch (err) {
    ctx.services.notify(err && err.message ? err.message : '打不开终端', 'error')
  }
}

export default {
  id: 'explorer-actions',
  // 面向 idex 插件接口第 3 版。
  apiVersion: 3,
  name: '资源管理器动作',
  defaultEnabled: true,
  // 会在工作目录里新开终端。
  permissions: ['shell'],
  contributes: {
    'explorer.menus': [
      {
        id: 'terminal-dir',
        label: '在此打开终端',
        icon: 'mdi-console',
        when: (ctx) => ctx.isDir,
        run: (ctx) => terminalAt(ctx, ctx.path),
      },
      {
        id: 'terminal-file',
        label: '在所在目录打开终端',
        icon: 'mdi-console',
        when: (ctx) => !ctx.isDir,
        run: (ctx) => terminalAt(ctx, dirOf(ctx.path)),
      },
    ],
  },
}
