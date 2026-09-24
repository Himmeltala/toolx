/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:30:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseHover.js
 * @Description: 目录树悬浮卡片：停在同一行一会儿取一次基础信息，卡片跟着指针走。
 */

import { reactive } from 'vue'
import { formatBytes, formatTimestamp } from '@toolx/web-shared/format'
import { api } from '../../../utils/api'

const HOVER_DELAY = 1500
const HOVER_TYPE = { file: '文件', dir: '目录', link: '符号链接' }
const CARD_WIDTH = 280
const CARD_HEIGHT = 200

export function useBrowseHover({ wsId, delay = HOVER_DELAY }) {
  const info = reactive({ on: false, loading: false, error: '', x: 0, y: 0, rows: [] })
  let timer = 0
  let seq = 0
  let path = ''
  // 卡片跟手：位置按鼠标指针算，出现后继续跟着走。
  const point = { x: 0, y: 0 }

  // 贴着指针右下摆；右边或下边放不开就翻到另一侧，再夹进窗口。
  function place(x, y) {
    info.x = x + 16 + CARD_WIDTH > window.innerWidth ? Math.max(8, x - CARD_WIDTH - 16) : x + 16
    info.y = y + 18 + CARD_HEIGHT > window.innerHeight ? Math.max(8, y - CARD_HEIGHT - 18) : y + 18
  }

  function cancel() {
    clearTimeout(timer)
    timer = 0
    path = ''
    info.on = false
  }

  function onRowHover(event) {
    const row = event.target instanceof Element ? event.target.closest('.row[data-path]') : null
    if (!row) {
      cancel()
      return
    }
    point.x = event.clientX
    point.y = event.clientY
    const next = row.dataset.path || ''
    if (!next || next === path) return
    cancel()
    path = next
    timer = setTimeout(() => show(next), delay)
  }

  function onRowMove(event) {
    point.x = event.clientX
    point.y = event.clientY
    if (info.on) place(point.x, point.y)
  }

  async function show(target) {
    const mine = ++seq
    info.on = true
    info.loading = true
    info.error = ''
    info.rows = []
    place(point.x, point.y)
    try {
      const data = await api.stat(wsId(), target)
      if (mine !== seq) return
      info.rows = [
        { label: '名称', value: data.name },
        { label: '类型', value: HOVER_TYPE[data.type] || data.type },
        { label: '大小', value: data.size == null ? '—' : formatBytes(data.size) },
        { label: '修改时间', value: formatTimestamp(data.mtime, { unit: 's', fallback: '—' }) },
        { label: '路径', value: data.abs, mono: true },
      ]
    } catch (err) {
      if (mine === seq) info.error = err.message
    } finally {
      if (mine === seq) info.loading = false
    }
  }

  function dispose() {
    clearTimeout(timer)
    cancel()
  }

  return { info, onRowHover, onRowMove, cancel, dispose }
}
