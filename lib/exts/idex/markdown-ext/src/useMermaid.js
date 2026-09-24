/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \lib\exts\idex\markdown-ext\src\useMermaid.js
 * @Description: 把预览里的 mermaid 代码块画成图：按需加载、去抖、渲染失败保留原文。
*/

import { nextTick, onBeforeUnmount, watch } from 'vue'

// mermaid 体积大，文档里真出现图才加载；加载失败只保留源码，不打扰阅读。
let loader = null
let appliedTheme = ''
let seq = 0
// mermaid 的渲染带全局状态，多个预览同时画图时排队执行。
let queue = Promise.resolve()

function documentTheme() {
  return document.querySelector('.v-theme--dark') ? 'dark' : 'default'
}

function configure(mermaid) {
  const theme = documentTheme()
  if (theme === appliedTheme) return
  mermaid.initialize({
    startOnLoad: false,
    // 图表来自用户文件，按严格模式过滤脚本与事件。
    securityLevel: 'strict',
    // 语法错误自己接住，不让 mermaid 往页面里塞错误图。
    suppressErrorRendering: true,
    theme,
  })
  appliedTheme = theme
}

function loadMermaid() {
  if (!loader) {
    loader = import('mermaid').then(({ default: mermaid }) => {
      configure(mermaid)
      return mermaid
    })
  }
  return loader
}

function renderOne(mermaid, id, code) {
  const task = queue.then(() => mermaid.render(id, code))
  queue = task.then(() => {}, () => {})
  return task
}

// 导出时复用同一份加载与排队逻辑：传 mermaid 代码，回 SVG 字符串。
export async function renderMermaidSvg(id, code) {
  const mermaid = await loadMermaid()
  configure(mermaid)
  const { svg } = await renderOne(mermaid, id, code)
  return svg
}

export function useMermaid(root, html) {
  let timer = 0
  // 每次内容变化代际加一：换掉旧内容后，晚到的渲染结果直接丢弃。
  let generation = 0

  async function renderAll() {
    const el = root.value
    if (!el) return
    const nodes = Array.from(el.querySelectorAll('pre.mermaid'))
    if (!nodes.length) return
    const gen = generation
    let mermaid
    try {
      mermaid = await loadMermaid()
    } catch (err) {
      return
    }
    if (gen !== generation) return
    configure(mermaid)
    for (const node of nodes) {
      if (gen !== generation || !node.isConnected) return
      const code = node.textContent || ''
      if (!code.trim()) continue
      try {
        const { svg } = await renderOne(mermaid, `mermaid-${++seq}`, code)
        if (gen !== generation || !node.isConnected) continue
        node.innerHTML = svg
        node.classList.add('is-rendered')
      } catch (err) {
        node.classList.add('is-failed')
        node.title = err && err.message ? err.message : '图表语法有误'
      }
    }
  }

  function schedule() {
    generation++
    clearTimeout(timer)
    // 双栏编辑时每敲一个字都会重渲染，等停顿再画图。
    timer = setTimeout(() => {
      timer = 0
      nextTick(renderAll)
    }, 300)
  }

  watch(html, schedule, { immediate: true })

  onBeforeUnmount(() => {
    clearTimeout(timer)
    generation++
  })
}
