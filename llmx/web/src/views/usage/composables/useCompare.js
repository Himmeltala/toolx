/*
 * @Author: Himmeltala
 * @Date: 2026-11-21 17:30:21
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\usage\composables\useCompare.js
 * @Description: 
 */

// 上一段等长范围的数据：当前范围一换就重取，只用来算对比，不参与 SSE 推送。

import { ref, watch } from 'vue'
import { formatTime } from '@toolx/web-shared/format'
import { get } from '../../../composables/useApi'
import { data, dataQuery } from './useUsage'
import { query } from './useView'

export const previous = ref(null)
// 这份对比数据属于哪组筛选条件；与当前数据不一致时界面不用它。
export const previousQuery = ref('')

function previousParams(payload) {
  if (!payload?.since || !payload?.until) return null
  const since = new Date(`${payload.since}T00:00:00`)
  const until = new Date(`${payload.until}T00:00:00`)
  const span = Math.round((until - since) / 86400000) + 1
  const prevUntil = new Date(since)
  prevUntil.setDate(prevUntil.getDate() - 1)
  const prevSince = new Date(prevUntil)
  prevSince.setDate(prevSince.getDate() - (span - 1))
  const params = query()
  params.set('command', payload.command)
  params.set('since', formatTime(prevSince))
  params.set('until', formatTime(prevUntil))
  params.delete('days')
  params.delete('all')
  return params
}

// 请求序号：只认最后一次刷新，旧响应晚到就丢掉。
let latest = 0

async function refresh() {
  const ticket = ++latest
  const current = query().toString()
  // 数据还停在上一组筛选条件时先不取，否则会按旧区间算出一个对不上的对比。
  if (dataQuery.value !== current) return
  const params = previousParams(data.value)
  if (!params) {
    previous.value = null
    previousQuery.value = ''
    return
  }
  try {
    const payload = await get(`/usage?${params.toString()}`)
    // 只认最后一次请求：快速切范围时旧响应可能晚到，不能盖掉当前范围的结果。
    if (ticket !== latest) return
    previous.value = payload
    previousQuery.value = current
  } catch (err) {
    if (ticket !== latest) return
    previous.value = null
    previousQuery.value = ''
  }
}

let timer = 0
watch(
  () => [
    data.value?.command,
    data.value?.since,
    data.value?.until,
    // 数据跟上新筛选条件时 bounds 可能没变，得靠它再触发一次。
    dataQuery.value,
    query().toString(),
  ],
  () => {
    clearTimeout(timer)
    timer = setTimeout(refresh, 300)
  },
  { immediate: true }
)
