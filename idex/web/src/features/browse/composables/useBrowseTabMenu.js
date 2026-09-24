/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseTabMenu.js
 * @Description: 页签右键菜单：关闭、关闭其他、关闭全部，以及复制相对与绝对路径。
 */

import { reactive } from 'vue'
import { copyText } from '@toolx/web-shared'
import { tabOf } from '../lib/browseTabs'

export function useBrowseTabMenu({ wsRoot, tabs, closeTab, flash, symMenu }) {
  // 标签页右键菜单。
  const tabMenu = reactive({ on: false, x: 0, y: 0, path: '' })

  // 标签页右键：关闭、关闭其他、关闭全部、复制相对路径与绝对路径。
  function openTabMenu(tab, event) {
    if (symMenu) symMenu.on = false
    tabMenu.x = Math.max(0, Math.min(event.clientX, window.innerWidth - 208))
    tabMenu.y = Math.max(0, Math.min(event.clientY, window.innerHeight - 200))
    tabMenu.path = tab.path
    tabMenu.on = true
  }

  // 工作区登记的是绝对目录，拼上相对路径就是文件在磁盘上的位置。
  function absolutePath(path) {
    const root = String(wsRoot() || '').replace(/\/+$/, '')
    return root ? `${root}/${path}` : path
  }

  async function tabAction(action) {
    const path = tabMenu.path
    tabMenu.on = false
    if (action === 'copy') {
      await copyText(path)
      flash(`已复制 ${path}`)
      return
    }
    if (action === 'copy-abs') {
      const abs = absolutePath(path)
      await copyText(abs)
      flash(`已复制 ${abs}`)
      return
    }
    if (action === 'close') {
      const tab = tabOf(tabs.value, path)
      if (tab) await closeTab(tab)
      return
    }
    const keep = action === 'others' ? path : ''
    for (const tab of [...tabs.value]) {
      if (tab.path === keep) continue
      await closeTab(tab)
      // 有未保存草稿时用户可能取消，剩下就停手。
      if (tabOf(tabs.value, tab.path)) return
    }
  }

  return { tabMenu, openTabMenu, tabAction }
}
