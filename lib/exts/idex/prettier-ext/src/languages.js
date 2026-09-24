/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 15:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 15:00:00
 * @FilePath: \lib\exts\idex\prettier-ext\src\languages.js
 * @Description: 扩展名到 Prettier 解析器与所需插件的对照表。
 */

// 扩展名到解析器与插件名；插件在 index.js 里动态 import。
export const LANGUAGES = {
  js: { parser: 'babel', plugins: ['babel', 'estree'] },
  jsx: { parser: 'babel', plugins: ['babel', 'estree'] },
  mjs: { parser: 'babel', plugins: ['babel', 'estree'] },
  cjs: { parser: 'babel', plugins: ['babel', 'estree'] },
  ts: { parser: 'typescript', plugins: ['typescript', 'estree'] },
  tsx: { parser: 'typescript', plugins: ['typescript', 'estree'] },
  mts: { parser: 'typescript', plugins: ['typescript', 'estree'] },
  cts: { parser: 'typescript', plugins: ['typescript', 'estree'] },
  json: { parser: 'json', plugins: ['babel', 'estree'] },
  jsonc: { parser: 'json', plugins: ['babel', 'estree'] },
  json5: { parser: 'json5', plugins: ['babel', 'estree'] },
  css: { parser: 'css', plugins: ['postcss'] },
  scss: { parser: 'scss', plugins: ['postcss'] },
  less: { parser: 'less', plugins: ['postcss'] },
  md: { parser: 'markdown', plugins: ['markdown'] },
  markdown: { parser: 'markdown', plugins: ['markdown'] },
  yaml: { parser: 'yaml', plugins: ['yaml'] },
  yml: { parser: 'yaml', plugins: ['yaml'] },
  html: { parser: 'html', plugins: ['html'] },
  htm: { parser: 'html', plugins: ['html'] },
  vue: { parser: 'vue', plugins: ['html'] },
}

export function extensionOf(path) {
  const name = String(path || '')
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

// 不认识的扩展名返回 null，交回语言服务器。
export function languageOf(path) {
  return LANGUAGES[extensionOf(path)] || null
}

export function languageExtensions() {
  return Object.keys(LANGUAGES)
}
