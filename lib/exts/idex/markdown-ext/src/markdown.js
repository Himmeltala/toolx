/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:10:00
 * @FilePath: \lib\exts\idex\markdown-ext\src\markdown.js
 * @Description: Markdown 渲染：原始 HTML 一律转义；代码块交给共享着色器，mermaid 只留占位节点。
 */
import MarkdownIt from 'markdown-it'
import { highlightCode } from '@toolx/web-shared/highlight'

const LANG_ALIASES = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  sh: 'bash',
  shell: 'bash',
  yml: 'yaml',
  html: 'xml',
  htm: 'xml',
  vue: 'xml',
  md: 'markdown',
  py: 'python',
}

const md = new MarkdownIt({
  html: false,
  linkify: true,
  highlight(code, lang) {
    const name = LANG_ALIASES[String(lang || '').toLowerCase()] || String(lang || '').toLowerCase()
    // mermaid 先留纯文本节点，预览挂载后再换成图；这里不能出原始 HTML。
    if (name === 'mermaid') return `<pre class="mermaid">${highlightCode(code, '')}</pre>`
    // 没注册的语言由共享着色器按纯文本转义，不往页面里塞原始 HTML。
    return `<pre class="hljs"><code>${highlightCode(code, name)}</code></pre>`
  },
})

const defaultLink =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet('href') || ''
  if (/^https?:\/\//i.test(href)) {
    tokens[idx].attrSet('target', '_blank')
    tokens[idx].attrSet('rel', 'noopener noreferrer')
  }
  return defaultLink(tokens, idx, options, env, self)
}

export function renderMarkdown(text) {
  if (!text) return ''
  return md.render(text)
}
