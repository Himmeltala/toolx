/*
 * @Author: Himmeltala
 * @Date: 2026-11-24 16:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \idex\web\src\features\editor\core\languageExtension.js
 * @Description: CodeMirror 语言键到语言扩展的映射；认不出的返回空数组。
 */
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { json } from '@codemirror/lang-json'
import { sql } from '@codemirror/lang-sql'
import { yaml } from '@codemirror/lang-yaml'
import { markdown } from '@codemirror/lang-markdown'
import { xml } from '@codemirror/lang-xml'
import { sass } from '@codemirror/lang-sass'
import { less } from '@codemirror/lang-less'
import { StreamLanguage } from '@codemirror/language'
import { properties } from '@codemirror/legacy-modes/mode/properties'

const EXTENSIONS = {
  html: () => html(),
  xml: () => xml(),
  json: () => json(),
  css: () => css(),
  scss: () => sass(),
  less: () => less(),
  sql: () => sql(),
  yaml: () => yaml(),
  markdown: () => markdown(),
  ini: () => StreamLanguage.define(properties),
  properties: () => StreamLanguage.define(properties),
}

// 传处理器时先问它自己的 grammar；否则按语言名的内置映射兜底。
export function languageExtension(handler, path) {
  const grammar = handler && typeof handler.grammar === 'function' ? handler.grammar(path) : null
  if (grammar) return [grammar]
  const key = typeof handler === 'string' ? handler : handler && handler.cmLanguage ? handler.cmLanguage(path) : ''
  const make = EXTENSIONS[key]
  return make ? [make()] : []
}
