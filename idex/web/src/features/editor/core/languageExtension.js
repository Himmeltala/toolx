/*
 * @Author: Himmeltala
 * @Date: 2026-11-24 16:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \idex\web\src\features\editor\core\languageExtension.js
 * @Description: CodeMirror 语言键到语言插件的映射；认不出的返回空数组。
 */
import { StreamLanguage } from '@codemirror/language'

// 各语言语法包按需动态加载，打开编辑器时不用把所有语法一起拉进来。
const LOADERS = {
  html: async () => (await import('@codemirror/lang-html')).html(),
  xml: async () => (await import('@codemirror/lang-xml')).xml(),
  json: async () => (await import('@codemirror/lang-json')).json(),
  css: async () => (await import('@codemirror/lang-css')).css(),
  scss: async () => (await import('@codemirror/lang-sass')).sass(),
  less: async () => (await import('@codemirror/lang-less')).less(),
  sql: async () => (await import('@codemirror/lang-sql')).sql(),
  yaml: async () => (await import('@codemirror/lang-yaml')).yaml(),
  markdown: async () => (await import('@codemirror/lang-markdown')).markdown(),
  ini: async () => StreamLanguage.define(
    (await import('@codemirror/legacy-modes/mode/properties')).properties,
  ),
  properties: async () => StreamLanguage.define(
    (await import('@codemirror/legacy-modes/mode/properties')).properties,
  ),
}

// 传处理器时先问它自己的 grammar；否则按语言名的内置映射兜底。
export async function languageExtension(handler, path) {
  const grammar = handler && typeof handler.grammar === 'function' ? handler.grammar(path) : null
  if (grammar) return [grammar]
  const key = typeof handler === 'string' ? handler : handler && handler.cmLanguage ? handler.cmLanguage(path) : ''
  const load = LOADERS[key]
  if (!load) return []
  try {
    return [await load()]
  } catch (err) {
    return []
  }
}
