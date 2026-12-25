/*
 * @Author: Himmeltala
 * @Date: 2026-12-26 01:37:42
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-26 01:37:42
 * @FilePath: \llmx\web\src\views\settings\dsh\composables\useDshProfiles.js
 * @Description: DeepSeek Harness 配置档的取数与动作。
 */

import { reactive, ref } from 'vue'
import { get, post, query } from '../../../../composables/useApi'

export function useDshProfiles() {
  const items = ref([])
  const dir = ref('')
  const targets = ref([])
  const target = ref({ name: '', path: '', exists: false })
  const writable = ref(true)
  const loaded = ref(false)
  const error = ref('')

  async function refresh(targetName = target.value.name) {
    try {
      const suffix = targetName ? `?target=${encodeURIComponent(targetName)}` : ''
      const data = await get(`/profiles/dsh${suffix}`)
      items.value = data.profiles
      dir.value = data.dir
      targets.value = data.targets
      target.value = data.target
      writable.value = data.writable
      error.value = ''
    } catch (err) {
      error.value = err.message
    } finally {
      loaded.value = true
    }
  }

  function load(name) {
    return get(`/profiles/dsh/file${query(name)}`)
  }

  function save(name, text) {
    return post('/profiles/dsh/save', { name, text })
  }

  async function create(payload) {
    const data = await post('/profiles/dsh/create', payload)
    await refresh(payload.target || target.value.name)
    return data
  }

  async function rename(from, to) {
    const data = await post('/profiles/dsh/rename', { from, to })
    await refresh()
    return data
  }

  async function remove(name) {
    const data = await post('/profiles/dsh/delete', { name })
    await refresh()
    return data
  }

  function diff(name, targetName) {
    return get(
      `/profiles/dsh/diff?name=${encodeURIComponent(name)}&target=${encodeURIComponent(targetName || '')}`
    )
  }

  function garbageList() {
    return get('/profiles/dsh/garbage')
  }

  async function restore(ids) {
    const data = await post('/profiles/dsh/restore', { ids })
    await refresh()
    return data
  }

  function purge(ids) {
    return post('/profiles/dsh/purge', { ids })
  }

  async function apply(name, targetName) {
    const data = await post('/profiles/dsh/apply', { name, target: targetName })
    await refresh(targetName)
    return data
  }

  return reactive({
    items,
    dir,
    targets,
    target,
    writable,
    loaded,
    error,
    refresh,
    load,
    save,
    create,
    rename,
    remove,
    diff,
    garbageList,
    restore,
    purge,
    apply,
  })
}
