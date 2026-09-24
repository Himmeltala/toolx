/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 16:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 19:40:00
 * @FilePath: \idex\web\src\stores\extensions.js
 * @Description: 扩展的安装状态；扩展随构建打进来，安装只记在本机。
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useLocalStorage } from '@vueuse/core'
import { extensionState } from '../features/extensions/index.js'

export const useExtensionsStore = defineStore('extensions', () => {
  // 显式安装 true、卸载 false；没记过的按默认值。
  const stored = useLocalStorage('idex.extensions.installed', {})
  // 上次见到的版本，变了就提示一次已更新。
  const versions = useLocalStorage('idex.extensions.versions', {})
  const updated = ref([])
  // 扩展异步加载，清单到了自动补进列表。
  const catalog = computed(() => extensionState.catalog)

  function itemOf(id) {
    return catalog.value.find((item) => item.id === id) || null
  }

  function isInstalled(id) {
    const item = itemOf(id)
    if (!item) return false
    const value = stored.value ? stored.value[id] : undefined
    return value === undefined ? item.defaultEnabled : value === true
  }

  const installed = computed(() =>
    extensionState.catalog.filter((item) => isInstalled(item.id)).map((item) => item.id),
  )

  function install(id) {
    const item = itemOf(id)
    if (!item || isInstalled(id)) return
    stored.value = { ...(stored.value || {}), [id]: true }
    versions.value = { ...(versions.value || {}), [id]: item.version }
  }

  // 对比上次记下的版本，给已安装的变化标一次已更新；重复调用不清掉标记。
  function syncVersions() {
    const next = { ...(versions.value || {}) }
    const changed = new Set(updated.value || [])
    let dirty = false
    for (const item of extensionState.catalog) {
      if (!isInstalled(item.id) || !item.version) continue
      const known = next[item.id]
      if (known && known !== item.version) changed.add(item.id)
      if (known !== item.version) {
        next[item.id] = item.version
        dirty = true
      }
    }
    if (dirty) versions.value = next
    updated.value = [...changed]
  }

  function uninstall(id) {
    if (!isInstalled(id)) return
    stored.value = { ...(stored.value || {}), [id]: false }
  }

  return { catalog, installed, updated, isInstalled, install, uninstall, syncVersions }
})
