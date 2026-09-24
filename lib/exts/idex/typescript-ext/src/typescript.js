/*
 * @Author: Himmeltala
 * @Date: 2026-11-24 16:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \lib\exts\idex\typescript-ext\src\typescript.js
 * @Description: JavaScript 与 TypeScript 共用 typescript-language-server。
 */
import { javascript } from '@codemirror/lang-javascript'
import { extensionOf } from './extension.js'

const CM_LANGUAGES = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
}

export default {
  id: 'typescript',
  title: 'TypeScript',
  extensions: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx'],
  label(path) {
    return ['ts', 'tsx'].includes(extensionOf(path)) ? 'TypeScript' : 'JavaScript'
  },
  server: 'typescript',
  cmLanguage(path) {
    return CM_LANGUAGES[extensionOf(path)] || ''
  },
  grammar(path) {
    const key = CM_LANGUAGES[extensionOf(path)]
    if (key === 'jsx') return javascript({ jsx: true })
    if (key === 'typescript') return javascript({ typescript: true })
    if (key === 'tsx') return javascript({ typescript: true, jsx: true })
    return javascript()
  },
  formatOptions() {
    return { tabSize: 4, insertSpaces: true }
  },
}
