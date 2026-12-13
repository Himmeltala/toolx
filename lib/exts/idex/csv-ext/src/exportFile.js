/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 19:31:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:31:00
 * @FilePath: \lib\exts\idex\csv-ext\src\exportFile.js
 * @Description: CSV/TSV 导出 Excel：当前草稿按页面同样的分隔符解析，整份写进 xlsx。
 */

import { parseDelimited } from './csv.js'
import { xlsxBlob } from './xlsx.js'

function fileNameOf(path) {
  const name = String(path || '').split('/').pop() || ''
  const stem = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\r\n]+/g, '-').trim()
  return stem || 'table'
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 下载开始后再释放，立即释放部分浏览器会拿到空文件。
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * 页签右键菜单的“导出 Excel”：导整份数据，不受预览的行列上限影响。
 *
 * @param {{ text: string, path: string }} ctx 宿主给的动作上下文，text 含未保存修改。
 * @returns {void}
 */
export function exportXlsx(ctx) {
  const text = String(ctx.text || '')
  if (!text.trim()) throw new Error('文件是空的，没有可导出的内容')
  const path = String(ctx.path || '')
  const delimiter = path.toLowerCase().endsWith('.tsv') ? '\t' : ','
  const rows = parseDelimited(text, delimiter)
  if (!rows.length) throw new Error('没有可导出的数据')
  const name = fileNameOf(path)
  download(xlsxBlob(rows, { sheet: name }), `${name}.xlsx`)
}
