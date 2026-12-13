/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\composables\useGlobalKeys.js
 * @Description: 应用级快捷键：插件命令、命令面板、快速打开与终端里的新建、关闭当前。
 */

import { onBeforeUnmount, onMounted } from 'vue'
import { extensionCommands } from '../features/extensions/index.js'
import { matchesBinding } from '../features/settings/lib/shortcuts'
import { toast } from '../utils/notice'

export function useGlobalKeys({ shortcuts, extensions, commandOpen, quickOpen, currentId, dock, terminals }) {
  function onGlobalKey(event) {
    // 命令面板与插件快捷键优先于内置快捷键。
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && String(event.key).toLowerCase() === 'p') {
      event.preventDefault()
      commandOpen.value = !commandOpen.value
      return
    }
    for (const binding of extensionCommands.keybindings(extensions.installed)) {
      if (!matchesBinding(binding.key, event)) continue
      event.preventDefault()
      try {
        binding.run({ wsId: currentId.value || '' })
      } catch (err) {
        toast(err && err.message ? err.message : '插件命令出错', 'error')
      }
      return
    }
    const keys = shortcuts.value
    if (matchesBinding(keys.quickOpen, event)) {
      event.preventDefault()
      quickOpen.value = !quickOpen.value
      return
    }
    if (matchesBinding(keys.terminalToggle, event)) {
      if (!currentId.value) return
      event.preventDefault()
      dock.toggle('terminal')
      // 面板挂载时会接回服务端会话，没有才新建；这里不预先建，免得刷新后多一个空终端。
      return
    }
    if (!dock.open || dock.view !== 'terminal' || !currentId.value) return
    // 新建与关闭都作用于 Dock 当前查看的那一组，可能是别的工作区。
    const target = terminals.shown(currentId.value)
    if (!target) return
    const targetWs = terminals.wsOf(target)
    if (matchesBinding(keys.terminalNew, event)) {
      event.preventDefault()
      terminals.createSlot(target)
      return
    }
    if (matchesBinding(keys.terminalClose, event)) {
      const slot = terminals.activeSlot(target)
      if (!slot) return
      event.preventDefault()
      terminals.closeSlot(target, slot.key).then(() => {
        if (terminals.list(target).length) return
        const next = terminals.firstGroup(targetWs)
        if (next) {
          terminals.setView(next.id)
          return
        }
        terminals.setView(terminals.firstGroup(currentId.value)?.id || '')
      })
    }
  }

  onMounted(() => document.addEventListener('keydown', onGlobalKey))
  onBeforeUnmount(() => document.removeEventListener('keydown', onGlobalKey))
}
