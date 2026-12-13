/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 20:14:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:14:00
 * @FilePath: \lib\exts\idex\viewers-ext\src\exportMarkdown.js
 * @Description: docx 右键导出 Markdown：后端用 pandoc 转 GFM，图片内嵌为 data URI。
 */

import { downloadBlob } from '@toolx/web-shared/files'

const API = '/__idex/api/office/docx-markdown'
const TIMEOUT = 90000

function base64Blob(text, type) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type })
}

/**
 * 页签右键的“导出为 Markdown”：后端 pandoc 转换，图片按 data URI 内嵌。
 *
 * @param {{ path: string, wsId: string }} ctx 宿主给的动作上下文。
 * @returns {Promise<void>}
 */
export async function exportMarkdown(ctx) {
  if (!ctx.wsId) throw new Error('没有工作区，无法读取文件')
  const query = new URLSearchParams({ ws: ctx.wsId, path: ctx.path })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT)
  try {
    const response = await fetch(`${API}?${query}`, { signal: controller.signal })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.error || `导出失败（${response.status}）`)
    if (!payload.data) throw new Error('后端没有返回文件')
    downloadBlob(
      base64Blob(payload.data, 'text/markdown;charset=utf-8'),
      payload.name || 'document.md',
    )
  } finally {
    clearTimeout(timer)
  }
}
