/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-26 09:26:41
 * @FilePath: \idex\web\src\features\editor\core\diffLines.js
 * @Description: 解析统一差异的 hunk，生成新增、修改与删除行标记。
 */
// 统一差异按行拆开：给编辑器标出新增、修改、删除的行，点击时能拿出原内容。

import { diff } from '@codemirror/merge'

const HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

export function parseDiffHunks(text) {
  const hunks = []
  let current = null
  for (const raw of String(text || '').split('\n')) {
    const match = HEADER.exec(raw)
    if (match) {
      if (current) hunks.push(current)
      current = {
        header: raw,
        oldStart: Number(match[1]),
        oldLines: Number(match[2] || 1),
        newStart: Number(match[3]),
        newLines: Number(match[4] || 1),
        lines: [],
      }
      continue
    }
    if (!current) continue
    if (raw.startsWith(' ') || raw.startsWith('+') || raw.startsWith('-') || raw.startsWith('\\')) {
      current.lines.push({ kind: raw[0], text: raw.slice(1) })
      continue
    }
    hunks.push(current)
    current = null
  }
  if (current) hunks.push(current)
  for (const hunk of hunks) {
    hunk.text = [hunk.header, ...hunk.lines.map((line) => line.kind + line.text)].join('\n')
  }
  return hunks
}

// 行号从 1 起。一块里既有删又有加，加的行算修改；只剩删的块，在删的位置标删除。
export function diffMarks(hunks) {
  const marks = {}
  ;(hunks || []).forEach((hunk, index) => {
    let line = hunk.newStart
    let removed = 0
    let added = 0
    for (const item of hunk.lines || []) {
      if (item.kind === '+') {
        marks[line] = { kind: removed ? 'modify' : 'add', hunk: index }
        line += 1
        added += 1
      } else if (item.kind === ' ') {
        line += 1
      } else if (item.kind === '-') {
        removed += 1
      }
    }
    if (removed && !added) {
      const at = Math.max(1, hunk.newStart)
      marks[at] = { kind: 'delete', hunk: index }
    }
  })
  return marks
}

// 两份文本直接比出的行标记，按右边那份的行号算；差异编辑器的代码地图用。
export function textDiffMarks(original, modified) {
  const text = String(modified ?? '')
  const starts = [0]
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') starts.push(i + 1)
  }
  const lineOf = (offset) => {
    let low = 0
    let high = starts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (starts[mid] <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }
  const marks = {}
  for (const change of diff(String(original ?? ''), text)) {
    if (change.fromB === change.toB) {
      const at = Math.min(change.fromB, Math.max(0, text.length - 1))
      marks[lineOf(at)] = { kind: 'delete' }
      continue
    }
    const kind = change.toA > change.fromA ? 'modify' : 'add'
    const start = lineOf(change.fromB)
    const end = lineOf(Math.max(change.fromB, change.toB - 1))
    for (let line = start; line <= end; line += 1) marks[line] = { kind }
  }
  return marks
}

// 这一块的原文：上下文行与减号行，去掉加号行。
export function hunkOriginal(hunk) {
  if (!hunk) return ''
  return (hunk.lines || [])
    .filter((item) => item.kind !== '+')
    .map((item) => item.text)
    .join('\n')
}
