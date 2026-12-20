/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-26 09:26:41
 * @FilePath: \idex\web\src\features\editor\core\completion.js
 * @Description: 补全结果转成 CodeMirror 选项，并只接受最后一次请求。
 */
// 补全结果转成 CodeMirror 的选项，并提供一个只认最后一次请求的闸门。

import { offsetAt } from './positions.js'

const TYPES = {
  function: 'function',
  method: 'function',
  constructor: 'function',
  variable: 'variable',
  field: 'variable',
  property: 'variable',
  constant: 'variable',
  class: 'class',
  interface: 'class',
  struct: 'class',
  enum: 'class',
  typeParameter: 'class',
  module: 'namespace',
  namespace: 'namespace',
  keyword: 'keyword',
}

function documentationText(value) {
  if (!value) return ''
  if (typeof value === 'string') return value
  return String(value.value || '')
}

function insertTextOf(item) {
  return String(item.insertText || item.label || '')
}

export function snapshotMatches(left, right) {
  return String(left) === String(right)
}

export function textEditChanges(snapshot, current, edit, fallback) {
  if (!snapshotMatches(snapshot, current)) return null
  const from = offsetAt(current, edit.start.line, edit.start.character)
  const to = offsetAt(current, edit.end.line, edit.end.character)
  if (from > to) return null
  return { from, to, insert: String(edit.newText ?? fallback ?? '') }
}

function applyTextEdit(item, snapshot, snapshotDoc) {
  const edit = item.textEdit
  return (view, _completion, from, to) => {
    const doc = view.state.doc
    let current
    if (snapshotDoc) {
      if (doc === snapshotDoc) current = snapshot
      else if (doc.length !== snapshot.length) current = null
      else current = doc.toString()
    } else {
      current = doc.toString()
    }
    const change = current === null
      ? null
      : textEditChanges(snapshot, current, edit, insertTextOf(item))
    try {
      if (!change) {
        view.dispatch({ changes: { from, to, insert: insertTextOf(item) } })
        return
      }
      view.dispatch({
        changes: change,
        selection: { anchor: change.from + change.insert.length },
      })
    } catch (err) {
      // 服务器给的区间在当前文档上不成立时不落盘。
    }
  }
}

// 光标前的词从哪里开始：成员访问与参数前缀只取最后一段，触发符本身也给一个空锚点。
const WORD_BEFORE = /[\p{L}\p{N}_$@.-]*$/u
// 打这些字符后立刻补全：模板里的标签、指令、属性都要靠触发符。
const TRIGGER_CHARS = new Set(['.', '-', ':', '@', '<', '=', '"', "'", '/'])

export function completionAnchor(text, pos) {
  const source = String(text ?? '')
  const at = Math.max(0, Math.min(Number(pos) || 0, source.length))
  const before = source.slice(0, at)
  const word = (before.match(WORD_BEFORE) || [''])[0]
  const cut = Math.max(word.lastIndexOf('.'), word.lastIndexOf('-'))
  const from = at - word.length + cut + 1
  const previous = before[at - 1]
  const triggered = from === at && TRIGGER_CHARS.has(previous)
  // 已经打上字（<di、:ms）也算触发过，告诉服务器前一个字符是什么。
  const lead = before[from - 1]
  return {
    from,
    empty: from === at,
    trigger: triggered,
    triggerChar: TRIGGER_CHARS.has(lead) ? lead : triggered ? previous : '',
  }
}

function applyInsertText(item) {
  const insert = insertTextOf(item)
  return (view, _completion, from, to) => {
    try {
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      })
    } catch (err) {
      // 当前选区已失效时不动文档。
    }
  }
}

export function completionOptions(items, snapshot = '') {
  const snapshotText = typeof snapshot === 'string'
    ? snapshot
    : String((snapshot && snapshot.text) ?? '')
  const snapshotDoc = snapshot && typeof snapshot === 'object' ? snapshot.doc || null : null
  return (items || [])
    .filter((item) => item && item.label && !item.additionalTextEdits)
    .map((item) => {
      const option = {
        label: String(item.label),
        type: TYPES[item.kind] || null,
      }
      if (item.detail) option.detail = String(item.detail)
      const info = documentationText(item.documentation)
      if (info) option.info = info
      if (item.textEdit) option.apply = applyTextEdit(item, snapshotText, snapshotDoc)
      else if (item.insertText && item.insertText !== item.label) {
        option.apply = applyInsertText(item)
      }
      return option
    })
}

export function latestRequests() {
  let seq = 0
  return {
    run(fn) {
      const mine = ++seq
      return Promise.resolve()
        .then(fn)
        .then((value) => (mine === seq ? value : undefined))
    },
    cancel() {
      seq += 1
    },
  }
}
