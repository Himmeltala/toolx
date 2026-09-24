/*
 * @Author: Himmeltala
 * @Date: 2026-11-11 14:18:02
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\usage\composables\useUsage.js
 * @Description: 
 */

// 取数：页面保持一条 SSE 长连接，服务端每 3 秒重算一次，数字有变化才推，前端只负责画。
// 断线由 EventSource 自己重连，重连后服务端先推当前值；页面不再手动刷新。

import { ref } from 'vue'
import { query } from './useView'

export const data = ref(null)
export const error = ref('')
// 当前这份数据对应的查询串：对比取区间前先核对，数据没跟上筛选项时不能拿旧区间算。
export const dataQuery = ref('')

let source = null
// 服务端已经按内容去重，这里再挡一道：同一份数据不触发表格重排与图表重画。
let last = ''

function apply(payload, params) {
  data.value = payload
  dataQuery.value = params
  error.value = ''
}

// 换筛选条件时先关旧连接，再按新参数连；推送间隔由服务端统一取 3 秒。
export function subscribe() {
  close()
  last = ''
  const params = query().toString()
  source = new EventSource(`/api/usage/stream?${params}`)
  source.addEventListener('usage', (event) => {
    if (event.data === last) return
    last = event.data
    try {
      apply(JSON.parse(event.data), params)
    } catch (err) {
      error.value = '推送的数据解析失败'
    }
  })
  source.addEventListener('failure', (event) => {
    try {
      error.value = JSON.parse(event.data).error || '服务端推送失败'
    } catch (err) {
      error.value = '服务端推送失败'
    }
  })
  source.addEventListener('error', () => {
    // 断线后 EventSource 会自己重连；只有它放弃重连时才留下提示。
    if (source && source.readyState === EventSource.CLOSED) error.value = '推送连接已断开'
  })
}

export function close() {
  if (source) source.close()
  source = null
}
