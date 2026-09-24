/*
 * @Author: Himmeltala
 * @Date: 2026-11-28 10:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-28 10:05:00
 * @FilePath: \idex\web\src\stores\settings.js
 * @Description: 服务端设置的唯一内存模型：启动读一次，组件只读，保存只走 save()。
 */

import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import { api } from '../utils/api'
import { extensionState } from '../features/extensions/index.js'
import { emitEvent } from '../features/extensions/lib/events.js'
import {
  normalizeSettingValue,
  extensionSettingRows,
  extensionSettingStorageKey,
  extensionSettingValue,
  extensionSettingValues,
} from '../features/extensions/lib/extensionSettings.js'
import { extensionWorkspace } from '../features/extensions/lib/scope.js'
import { useExtensionsStore } from './extensions'

// 深拷贝默认值：指标表、快捷键是引用类型，别让界面改到登记表本身。
function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value))
}

export const useSettingsStore = defineStore('settings', () => {
  // 已安装扩展也贡献设置项。
  const serverSchema = ref([])
  const extensions = useExtensionsStore()

  const extensionRows = computed(() => extensionSettingRows(extensionState.catalog, extensions.installed))

  // schema 是登记表元数据，values 是服务端已生效值，draft 是未保存修改。
  const schema = computed(() => [...serverSchema.value, ...extensionRows.value])
  const values = ref({})
  const draft = reactive({})
  const loaded = ref(false)
  const saving = ref(false)

  const byKey = computed(() => new Map(schema.value.map((item) => [item.key, item])))
  const defaults = computed(() => {
    const out = {}
    for (const item of schema.value) out[item.key] = item.default
    return out
  })
  // 草稿按落盘键存：扩展项带工作区后缀，普通项就是键本身。
  function storageKeyOf(item) {
    return item.extensionId
      ? extensionSettingStorageKey(
        item.extensionId,
        { ...item, key: item.extensionKey || item.key },
        extensionWorkspace(),
      )
      : item.key
  }

  // 服务端已生效的值；扩展项没有存过就回默认值，和 get() 的兜底一致。
  function savedOf(item) {
    if (item.extensionId) {
      return extensionSettingValue(
        values.value,
        item.extensionId,
        { ...item, key: item.extensionKey || item.key },
        extensionWorkspace(),
      )
    }
    return item.key in values.value ? values.value[item.key] : item.default
  }

  // 已修改的键按登记表的键给出，界面只认这些；工作区后缀不外露。
  const dirtyKeys = computed(() =>
    schema.value.filter((item) => storageKeyOf(item) in draft).map((item) => item.key),
  )
  const dirtyCount = computed(() => dirtyKeys.value.length)

  // 所有已安装扩展的设置按扩展 id 收拢，整份同步给后端；后端按约定键处理语言服务器。
  // 只同步已保存值：弹窗里的草稿按保存按钮才生效。
  const backendSettings = computed(() =>
    extensionSettingValues(extensionRows.value, (key) => {
      const item = byKey.value.get(key)
      return item ? savedOf(item) : undefined
    }),
  )
  const disabledLanguageServers = computed(() =>
    extensionRows.value
      .filter((row) => row.server && row.extensionKey === 'enabled' && row.type === 'bool')
      .filter((row) => savedOf(row) === false)
      .map((row) => row.server),
  )

  // 读取顺序：草稿 → 服务端 → 默认值；扩展项与普通项同一套规则。
  function get(key) {
    const item = byKey.value.get(key)
    if (!item) {
      if (key in draft) return draft[key]
      return key in values.value ? values.value[key] : undefined
    }
    const storage = storageKeyOf(item)
    if (storage in draft) return draft[storage]
    return savedOf(item)
  }

  function isDirty(key) {
    const item = byKey.value.get(key)
    return item ? storageKeyOf(item) in draft : key in draft
  }

  // 扩展视图组件用：按扩展 id 读它自己那几项，值变化时跟着响应。
  // 同一个扩展复用一份入口，别让父组件每次渲染都换引用。
  const settingsAccessors = new Map()
  function settingsFor(id) {
    if (!settingsAccessors.has(id)) {
      settingsAccessors.set(id, { get: (key) => get(`extension.${id}.${key}`) })
    }
    return settingsAccessors.get(id)
  }

  // 所有设置都先记进草稿，等保存按钮统一落盘；改回已保存值就自动消掉脏标记。
  function set(key, value) {
    const item = byKey.value.get(key)
    if (!item) return
    const storage = storageKeyOf(item)
    const next = item.extensionId ? normalizeSettingValue(item, value) : value
    if (JSON.stringify(next) === JSON.stringify(savedOf(item))) {
      delete draft[storage]
      return
    }
    if (JSON.stringify(draft[storage]) === JSON.stringify(next)) return
    draft[storage] = next
  }

  // 放弃这一项的修改，回到服务端值。
  function reset(key) {
    const item = byKey.value.get(key)
    delete draft[item ? storageKeyOf(item) : key]
  }

  // 恢复这一项的默认值（先记进 draft，保存后才落盘）；已经等于默认就不用记脏。
  function resetToDefault(key) {
    const item = byKey.value.get(key)
    if (!item) return
    const storage = storageKeyOf(item)
    if (JSON.stringify(clone(item.default)) === JSON.stringify(savedOf(item))) {
      delete draft[storage]
      return
    }
    draft[storage] = clone(item.default)
  }

  function discard() {
    for (const key of Object.keys(draft)) delete draft[key]
  }

  async function load(force = false) {
    if (loaded.value && !force) return
    const data = await api.settings()
    serverSchema.value = Array.isArray(data.schema) ? data.schema : []
    values.value = data.values || {}
    loaded.value = true
  }

  // 一次提交全部脏项；先乐观应用，失败回滚并把修改放回 draft。
  async function save() {
    const patch = clone(draft)
    if (!Object.keys(patch).length) return true
    saving.value = true
    const before = { ...values.value }
    const previousDraft = patch
    Object.assign(values.value, patch)
    discard()
    try {
      const data = await api.saveSettingValues(patch)
      if (data && data.values) values.value = data.values
      for (const [key, value] of Object.entries(patch)) {
        emitEvent('settings.changed', { key, value })
      }
      return true
    } catch (err) {
      values.value = before
      Object.assign(draft, previousDraft)
      throw err
    } finally {
      saving.value = false
    }
  }

  return {
    schema,
    backendSettings,
    disabledLanguageServers,
    values,
    draft,
    loaded,
    saving,
    byKey,
    defaults,
    dirtyKeys,
    dirtyCount,
    get,
    isDirty,
    settingsFor,
    set,
    reset,
    resetToDefault,
    discard,
    load,
    save,
  }
})
