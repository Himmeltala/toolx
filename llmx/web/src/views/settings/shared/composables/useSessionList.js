/*
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\shared\composables\useSessionList.js
 * @Description: 
 */

// 会话清单与回收站的公共读写：来源不同，只有接口前缀与额外方法不同。

import { ref } from 'vue'
import { get, post } from '../../../../composables/useApi'

export function useSessionList(base) {
  const items = ref([])
  const dir = ref('')
  const garbage = ref('')
  const writable = ref(true)
  const loaded = ref(false)
  const error = ref('')

  async function refresh() {
    try {
      const data = await get(`${base}/sessions`)
      items.value = data.sessions
      dir.value = data.dir
      garbage.value = data.garbage
      writable.value = data.writable
      error.value = ''
    } catch (err) {
      error.value = err.message
    } finally {
      loaded.value = true
    }
  }

  function garbageList() {
    return get(`${base}/sessions/garbage`)
  }

  async function restore(ids) {
    const data = await post(`${base}/sessions/restore`, { ids })
    await refresh()
    return data
  }

  function purge(ids) {
    return post(`${base}/sessions/purge`, { ids })
  }

  async function trash(ids) {
    const data = await post(`${base}/sessions/delete`, { ids })
    await refresh()
    return data
  }

  return {
    items,
    dir,
    garbage,
    writable,
    loaded,
    error,
    refresh,
    garbageList,
    restore,
    purge,
    trash,
  }
}
