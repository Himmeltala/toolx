/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 21:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:17:44
 * @FilePath: \idex\web\src\features\extensions\lib\commands.js
 * @Description: 插件命令与快捷键：命令面板列出来执行，快捷键按声明全局匹配。
 */
import { extensionServicesFor } from './services.js'

export function createCommandApi(host) {
  function list(enabled) {
    const commands = []
    for (const { extension, value } of host.contributions('commands', enabled)) {
      if (!value) continue
      commands.push({
        id: `ext.${extension.id}.${value.id}`,
        label: value.label,
        description: value.description || '',
        icon: value.icon || '',
        extensionId: extension.id,
        extensionName: extension.name || extension.id,
        run: (ctx = {}) => value.run({
          ...ctx,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        }),
      })
    }
    return commands
  }

  // 快捷键写插件内部命令 id，这里换成带前缀的全局 id。
  function keybindings(enabled) {
    const commands = new Map(list(enabled).map((item) => [item.id, item]))
    const bindings = []
    for (const { extension, value } of host.contributions('keybindings', enabled)) {
      if (!value) continue
      const command = commands.get(`ext.${extension.id}.${value.command}`)
      if (!command) continue
      bindings.push({ key: value.key, commandId: command.id, run: command.run })
    }
    return bindings
  }

  return { list, keybindings }
}
