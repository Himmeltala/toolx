/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 02:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \lib\exts\idex\markdown-ext\src\exportFile.js
 * @Description: 导出文件：Mermaid 先画成 PNG，Word 走 pandoc，PDF 走 pandoc + LibreOffice。
 */

import { blobToBase64, downloadBlob } from '@toolx/web-shared/files'
import { svgTextToPngBlob } from './image.js'
import { renderMermaidSvg } from './useMermaid.js'

const BLOCK = /```mermaid[^\n]*\n([\s\S]*?)\n```/g
const API = '/__idex/api/markdown'
const TYPES = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
}
const TIMEOUT = { docx: 90000, pdf: 150000 }

function notify(ctx, text, color = 'primary') {
  if (typeof ctx?.services?.notify === 'function') ctx.services.notify(text, color)
}

function fileNameOf(path, ext) {
  const name = String(path || '').split('/').pop() || 'document'
  const stem = name.replace(/\.[^.]+$/, '') || 'document'
  return `${stem}.${ext}`
}

// 与后端替换顺序一致：第 n 个 mermaid 围栏对应 images[n]，渲染失败的留空让后端保留源码。
async function mermaidImages(text) {
  const blocks = Array.from(text.matchAll(BLOCK))
  const images = []
  for (let i = 0; i < blocks.length; i += 1) {
    try {
      const svg = await renderMermaidSvg(`mermaid-export-${Date.now()}-${i}`, blocks[i][1])
      const blob = await svgTextToPngBlob(svg, 2)
      images.push(await blobToBase64(blob))
    } catch (err) {
      images.push(null)
    }
  }
  return images
}

function base64Blob(text, type) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type })
}

async function exportAs(kind, ctx) {
  const text = String(ctx.text || '')
  if (!text.trim()) throw new Error('文件是空的，没有可导出的内容')
  const name = fileNameOf(ctx.path, kind)
  const images = await mermaidImages(text)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT[kind])
  try {
    const response = await fetch(`${API}/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, name, images }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.error || `导出失败（${response.status}）`)
    if (!payload.data) throw new Error('后端没有返回文件')
    downloadBlob(base64Blob(payload.data, TYPES[kind]), payload.name || name)
    notify(ctx, `已导出 ${payload.name || name}`, 'primary')
  } finally {
    clearTimeout(timer)
  }
}

export function exportDocx(ctx) {
  return exportAs('docx', ctx)
}

export function exportPdf(ctx) {
  return exportAs('pdf', ctx)
}
