/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 19:42:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:06:00
 * @FilePath: \lib\exts\idex\viewers-ext\src\exportCsv.js
 * @Description: Excel 右键导出 CSV：后端用 LibreOffice 转第一张表，前端只负责下载。
 */

import { downloadBlob } from '@toolx/web-shared/files'

const API = '/__idex/api/office/sheet-csv'
const TIMEOUT = 120000

function base64Blob(text, type) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type })
}

/**
 * 页签右键的“导出为 CSV”：只导第一张工作表，编码 UTF-8 带 BOM。
 *
 * @param {{ path: string, wsId: string }} ctx 宿主给的动作上下文。
 * @returns {Promise<void>}
 */
export async function exportCsv(ctx) {
  if (!ctx.wsId) throw new Error('没有工作区，无法读取文件')
  const query = new URLSearchParams({ ws: ctx.wsId, path: ctx.path })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT)
  try {
    const response = await fetch(`${API}?${query}`, { signal: controller.signal })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.error || `导出失败（${response.status}）`)
    if (!payload.data) throw new Error('后端没有返回文件')
    downloadBlob(base64Blob(payload.data, 'text/csv;charset=utf-8'), payload.name || 'sheet.csv')
  } finally {
    clearTimeout(timer)
  }
}
