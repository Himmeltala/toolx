<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \lib\exts\idex\markdown-ext\src\MarkdownView.vue
 * @Description: Markdown 预览渲染，Mermaid 图支持右键下载与复制 PNG。
-->

<template>
  <div ref="rootEl" class="markdown-view">
    <div
      ref="bodyEl"
      class="md-body"
      v-html="html"
      @click="onClick"
      @contextmenu="onContextMenu"
    />
    <ContextMenu v-model="menu.on" :x="menu.x" :y="menu.y" :items="menuItems" @select="onMenu" />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { ContextMenu } from '@toolx/web-shared/feedbacks'
import { downloadBlob } from '@toolx/web-shared/files'
import { formatTime } from '@toolx/web-shared/format'
import { copyImageBlob, svgToPngBlob } from './image.js'
import { renderMarkdown } from './markdown.js'
import { useMermaid } from './useMermaid.js'

const props = defineProps({
  modelValue: { type: String, default: '' },
  // 这期只占位，留给以后解析相对路径的图片与链接。
  path: { type: String, default: '' },
  // 文件视图统一传入；纯渲染视图只用到注册回调，用来交视图位置。
  markers: { type: Object, default: () => ({}) },
  editor: { type: Object, default: () => ({}) },
  register: { type: Function, default: null },
  services: { type: Object, default: null },
})

const rootEl = ref(null)
const bodyEl = ref(null)
const html = shallowRef(renderMarkdown(props.modelValue))
let renderTimer = 0

// 双栏编辑时每敲一个字都会改正文，等停顿后整篇重渲染预览。
watch(
  () => props.modelValue,
  (value) => {
    clearTimeout(renderTimer)
    renderTimer = setTimeout(() => {
      renderTimer = 0
      html.value = renderMarkdown(value)
    }, 150)
  },
)
onBeforeUnmount(() => clearTimeout(renderTimer))
useMermaid(bodyEl, html)

function resetScroll() {
  const el = rootEl.value
  if (!el) return
  el.scrollTop = 0
  el.scrollLeft = 0
}

function getViewState() {
  const el = rootEl.value
  if (!el) return null
  return {
    top: Math.round(el.scrollTop),
    left: Math.round(el.scrollLeft),
  }
}

function restoreViewState(state) {
  const el = rootEl.value
  if (!el || !state) return
  const apply = () => {
    if (!el) return
    el.scrollTop = Math.max(0, Number(state.top) || 0)
    el.scrollLeft = Math.max(0, Number(state.left) || 0)
  }
  apply()
  requestAnimationFrame(apply)
}

const api = { resetScroll, getViewState, restoreViewState }

onMounted(() => {
  if (props.register) props.register(api)
})

onBeforeUnmount(() => {
  if (props.register) props.register(null)
})

defineExpose(api)

function notify(text, color = 'primary') {
  if (typeof props.services?.notify === 'function') props.services.notify(text, color)
}

const menu = reactive({ on: false, x: 0, y: 0 })
const menuItems = [
  { action: 'download', label: '下载 PNG', icon: 'mdi-download', hint: '透明背景' },
  { action: 'copy', label: '复制图片', icon: 'mdi-content-copy' },
]
let targetSvg = null

function onContextMenu(event) {
  const svg = event.target instanceof Element ? event.target.closest('pre.mermaid.is-rendered svg') : null
  if (!svg) return
  event.preventDefault()
  targetSvg = svg
  menu.x = event.clientX
  menu.y = event.clientY
  menu.on = true
}

async function onMenu(action) {
  const svg = targetSvg
  if (!svg) return
  try {
    const blob = await svgToPngBlob(svg)
    if (action === 'download') {
      downloadBlob(blob, `mermaid-${formatTime(new Date(), 'YYYY-MM-DD_HHmmss')}.png`)
      notify('已下载 PNG', 'primary')
    } else if (action === 'copy') {
      await copyImageBlob(blob)
      notify('已复制图片', 'primary')
    }
  } catch (err) {
    notify(err.message || '图表转图片失败', 'error')
  }
}

function onClick(event) {
  const link = event.target instanceof Element ? event.target.closest('a') : null
  if (!link) return
  const href = link.getAttribute('href') || ''
  // 相对链接先不跳，免得把整个页面导航走；外链已经带了 target=_blank。
  if (!/^https?:\/\//i.test(href)) event.preventDefault()
}
</script>

<style scoped>
.markdown-view {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 12px 16px 32px;
}
.md-body {
  font-size: 0.84rem;
  line-height: 1.65;
  color: rgb(var(--v-theme-on-surface));
  word-break: break-word;
}
.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3) {
  margin: 1.2em 0 0.5em;
  line-height: 1.35;
  font-weight: 600;
}
.md-body :deep(h1) {
  font-size: 1.35rem;
  padding-bottom: 0.25em;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.md-body :deep(h2) {
  font-size: 1.15rem;
  padding-bottom: 0.2em;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.md-body :deep(h3) {
  font-size: 1rem;
}
.md-body :deep(p),
.md-body :deep(ul),
.md-body :deep(ol),
.md-body :deep(blockquote),
.md-body :deep(table),
.md-body :deep(pre) {
  margin: 0 0 0.9em;
}
.md-body :deep(ul),
.md-body :deep(ol) {
  padding-left: 1.4em;
}
.md-body :deep(li + li) {
  margin-top: 0.2em;
}
.md-body :deep(blockquote) {
  padding: 0.1em 0 0.1em 0.9em;
  border-left: 3px solid rgba(var(--v-theme-on-surface), 0.25);
  color: rgb(var(--v-theme-on-surface-variant));
}
.md-body :deep(hr) {
  border: none;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  margin: 1.2em 0;
}
.md-body :deep(a) {
  color: rgb(var(--v-theme-primary));
}
.md-body :deep(img) {
  max-width: 100%;
}
.md-body :deep(code) {
  padding: 1px 4px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-family: var(--toolx-font-mono);
  font-size: 0.92em;
}
.md-body :deep(pre) {
  overflow-x: auto;
  padding: 8px 8px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}
.md-body :deep(pre.mermaid) {
  display: flex;
  justify-content: center;
  padding: 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.md-body :deep(pre.mermaid.is-rendered) {
  border: 0;
  background: none;
  padding: 0;
}
.md-body :deep(pre.mermaid.is-failed) {
  border-color: rgb(var(--v-theme-error));
}
.md-body :deep(pre.mermaid svg) {
  max-width: 100%;
  height: auto;
}
.md-body :deep(pre code) {
  padding: 0;
  background: none;
  font-size: 1em;
}
.md-body :deep(table) {
  border-collapse: collapse;
}
.md-body :deep(th),
.md-body :deep(td) {
  padding: 4px 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.md-body :deep(th) {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.md-body :deep(.hljs-comment),
.md-body :deep(.hljs-quote) {
  color: rgb(var(--v-theme-on-surface-variant));
  font-style: italic;
}
.md-body :deep(.hljs-keyword),
.md-body :deep(.hljs-selector-tag),
.md-body :deep(.hljs-built_in),
.md-body :deep(.hljs-type) {
  color: rgb(var(--v-theme-primary));
}
.md-body :deep(.hljs-string),
.md-body :deep(.hljs-regexp),
.md-body :deep(.hljs-addition) {
  color: rgb(var(--v-theme-added));
}
.md-body :deep(.hljs-number),
.md-body :deep(.hljs-literal),
.md-body :deep(.hljs-attr),
.md-body :deep(.hljs-attribute),
.md-body :deep(.hljs-property) {
  color: rgb(var(--v-theme-modified));
}
.md-body :deep(.hljs-title),
.md-body :deep(.hljs-section),
.md-body :deep(.hljs-name) {
  color: rgb(var(--v-theme-primary));
}
.md-body :deep(.hljs-tag),
.md-body :deep(.hljs-meta) {
  color: rgb(var(--v-theme-on-surface-variant));
}
.md-body :deep(.hljs-deletion) {
  color: rgb(var(--v-theme-deleted));
}
</style>
