/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseViewers.js
 * @Description: 文件预览：按插件贡献选预览器，给出预览地址、插件设置与三种内容形态。
 */

import { defineAsyncComponent } from 'vue'
import { api } from '../../../utils/api'
import { DEFAULT_PREVIEW_MAX, extensionOf, isHeldNode } from '../lib/browseOps'
import { extensionHost } from '../../extensions/index.js'
import { extensionServices, extensionServicesFor } from '../../extensions/lib/services.js'

export function useBrowseViewers({ wsId, extensions, settings, sourceView, previewMax }) {
  // 预览器来自插件；同一插件的同一个组件只创建一次。
  const viewerCache = new Map()
  // 多个插件抢同一个后缀时只提示一次，别每次打开文件都刷一条。
  const warnedConflicts = new Set()

  function matchesViewer(value, path) {
    if (!value || typeof value.load !== 'function') return false
    return typeof value.test === 'function'
      ? !!value.test(path)
      : (value.extensions || []).includes(extensionOf(path))
  }

  function viewerEntryOf(path) {
    if (!path) return null
    const hits = extensionHost
      .contributions('editor.viewers', extensions.installed)
      .filter(({ value }) => matchesViewer(value, path))
    if (hits.length > 1) {
      const key = hits.map((item) => `${item.extension.id}:${item.value.id}`).sort().join('|')
      if (!warnedConflicts.has(key)) {
        warnedConflicts.add(key)
        console.warn(
          `[idex] 预览器冲突：${hits.map((item) => `${item.extension.id}/${item.value.id}`).join('、')} 都匹配 ${path}，按插件加载顺序取第一个`,
        )
      }
    }
    return hits[0] || null
  }

  function viewerOf(path) {
    const entry = viewerEntryOf(path)
    return entry ? entry.value : null
  }

  // 预览器组件也能读自己插件的设置：按插件 id 给一份只读入口。
  function viewerSettings(path) {
    const entry = viewerEntryOf(path)
    return entry ? settings.settingsFor(entry.extension.id) : undefined
  }

  function viewerServices(path) {
    const entry = viewerEntryOf(path)
    return entry ? extensionServicesFor(entry.extension.id) : extensionServices()
  }

  function viewerComponent(entry) {
    if (!entry) return null
    const key = `${entry.extension.id}:${entry.value.id}`
    if (!viewerCache.has(key)) viewerCache.set(key, defineAsyncComponent(entry.value.load))
    return viewerCache.get(key)
  }

  function viewerFor(tab) {
    return tab ? viewerComponent(viewerEntryOf(tab.path)) : null
  }

  function viewerLabel(tab) {
    const viewer = tab ? viewerOf(tab.path) : null
    return (viewer && viewer.label) || '查看预览'
  }

  // 预览器自己的文档级动作，页签右键菜单和文件处理器动作并排显示。
  function viewerActionsOf(path) {
    const viewer = path ? viewerOf(path) : null
    return viewer && Array.isArray(viewer.actions) ? viewer.actions : []
  }

  // 预览器拿到的是原始字节，走下载接口；文件换了大小就换地址，免得拿旧的那份。
  // 图片直接取原文件；Office 走后端转换后的 PDF。
  function viewerUrl(tab) {
    const viewer = viewerOf(tab.path)
    if (viewer && viewer.source === 'preview') return api.previewUrl(wsId(), tab.path)
    return rawUrl(tab)
  }

  function rawUrl(tab) {
    const base = api.downloadUrl(wsId(), tab.path)
    return tab.size ? `${base}&v=${tab.size}` : base
  }

  function previewLimit() {
    return previewMax ? previewMax() : DEFAULT_PREVIEW_MAX
  }

  // 内容区分三种形态：插件预览、过大文件占位、编辑器。各自要的数据在这里打包。
  function paneMode(tab) {
    if (viewerFor(tab) && !sourceView.has(tab.path)) return 'viewer'
    if (isHeldNode(tab, previewLimit())) return 'held'
    return 'editor'
  }

  function viewerPane(tab) {
    const component = viewerFor(tab)
    if (!component) return null
    return {
      component,
      url: viewerUrl(tab),
      settings: viewerSettings(tab.path),
      services: viewerServices(tab.path),
    }
  }

  function heldPane(tab) {
    const max = previewLimit()
    return isHeldNode(tab, max) ? { size: tab.size, max } : null
  }

  return { viewerFor, viewerLabel, viewerActionsOf, paneMode, viewerPane, heldPane }
}
