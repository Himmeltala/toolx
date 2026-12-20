<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:57:40
 * @FilePath: \lib\exts\idex\markdown-ext\src\EditorPane.vue
 * @Description: 文本源码编辑框：行号、着色层与光标行高亮，供 Markdown 源码与双栏使用。
-->
<template>
  <div class="edit-body">
    <div ref="gutterRef" class="gutter" aria-hidden="true">
      <div v-if="visibleRange.start > 1" :style="{ height: topPad }" />
      <div v-for="n in visibleLines" :key="n" class="ln" :class="markerClass(n)">{{ n }}</div>
      <div v-if="visibleRange.end < lineCount" :style="{ height: bottomPad }" />
    </div>
    <div class="edit-stage">
      <div
        v-show="focused"
        class="cur-line"
        :style="lineStyle"
        aria-hidden="true"
      />
      <pre class="layer-code" aria-hidden="true"><code ref="codeRef" v-html="highlighted"></code></pre>
      <textarea
        ref="editorRef"
        :value="modelValue"
        class="editor"
        :class="{ plain: !highlighted }"
        wrap="off"
        spellcheck="false"
        @input="onInput"
        @scroll="onScroll"
        @keydown.tab.prevent="insertTab"
        @keyup="syncCaret"
        @mouseup="syncCaret"
        @focus="onFocus"
        @blur="focused = false"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  highlighted: { type: String, default: '' },
  lineCount: { type: Number, default: 1 },
  // 行号前的诊断标记：行号（从 1 起）-> error / warning / info。
  markers: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['update:modelValue'])

const gutterRef = ref(null)
const codeRef = ref(null)
const editorRef = ref(null)

// 光标所在行单独铺一条底色，跟变更差异里正在编辑的那一行同一套着色。
// 行高与上内边距从编辑框的实际样式量，滚动量与光标行一变就重排。
const focused = ref(false)
const caretLine = ref(0)
const scrollTop = ref(0)
const lineHeight = ref(20)
const padTop = ref(10)
const viewportHeight = ref(600)
const lineStyle = computed(() => ({
  top: `${padTop.value + caretLine.value * lineHeight.value - scrollTop.value}px`,
  height: `${lineHeight.value}px`,
}))

// 行号列只渲染视口附近的行，长文档不用为每一行建 DOM 节点。
const OVERSCAN = 8
const visibleRange = computed(() => {
  const lh = lineHeight.value || 20
  const first = Math.floor(Math.max(0, scrollTop.value - padTop.value) / lh) + 1
  const last = Math.ceil((scrollTop.value + viewportHeight.value - padTop.value) / lh)
  const start = Math.max(1, first - OVERSCAN)
  const end = Math.min(props.lineCount, Math.max(start, last + OVERSCAN))
  return { start, end }
})
const visibleLines = computed(() => {
  const list = []
  for (let n = visibleRange.value.start; n <= visibleRange.value.end; n += 1) list.push(n)
  return list
})
const topPad = computed(() => `${(visibleRange.value.start - 1) * lineHeight.value}px`)
const bottomPad = computed(() => `${Math.max(0, props.lineCount - visibleRange.value.end) * lineHeight.value}px`)

function measure() {
  const el = editorRef.value
  if (!el) return
  const style = getComputedStyle(el)
  lineHeight.value = parseFloat(style.lineHeight) || 20
  padTop.value = parseFloat(style.paddingTop) || 10
  viewportHeight.value = el.clientHeight || viewportHeight.value
}

onMounted(() => {
  nextTick(measure)
})

// 数光标前的回车个数；有选区时算光标所在的那一头。
function syncCaret() {
  const el = editorRef.value
  if (!el) return
  const pos = el.selectionDirection === 'backward' ? el.selectionStart : el.selectionEnd
  const before = el.value.slice(0, pos)
  let line = 0
  for (let i = 0; i < before.length; i += 1) {
    if (before.charCodeAt(i) === 10) line += 1
  }
  caretLine.value = line
  scrollTop.value = el.scrollTop
}

function onFocus() {
  measure()
  focused.value = true
  syncCaret()
}

function onInput(event) {
  emit('update:modelValue', event.target.value)
  syncCaret()
}

function markerClass(n) {
  const level = props.markers ? props.markers[n] : ''
  if (level === 'error') return 'has-error'
  if (level === 'warning') return 'has-warning'
  if (level === 'info' || level === 'hint') return 'has-info'
  return ''
}

// 高亮层与行号列跟着编辑框一起滚，三层始终对在同一位置。
function syncScroll(el) {
  if (codeRef.value) {
    codeRef.value.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`
  }
  if (gutterRef.value) gutterRef.value.scrollTop = el.scrollTop
}

function onScroll(event) {
  syncScroll(event.target)
  scrollTop.value = event.target.scrollTop
  viewportHeight.value = event.target.clientHeight || viewportHeight.value
}

// 编辑框里 Tab 插入四个空格，而不是把焦点移走。
function insertTab(event) {
  const el = event.target
  const start = el.selectionStart
  const end = el.selectionEnd
  emit('update:modelValue', `${props.modelValue.slice(0, start)}    ${props.modelValue.slice(end)}`)
  nextTick(() => {
    el.selectionStart = start + 4
    el.selectionEnd = start + 4
    syncCaret()
  })
}

function resetScroll() {
  const el = editorRef.value
  if (!el) return
  el.scrollTop = 0
  el.scrollLeft = 0
  syncScroll(el)
  // 换文件后视图回到顶部，光标行的高亮从头算起。
  caretLine.value = 0
  scrollTop.value = 0
}

// 内容命中的行选中，并滚到可视区上三分之一处。
async function locate(line) {
  await nextTick()
  const el = editorRef.value
  if (!el) return
  const lines = props.modelValue.split('\n')
  const index = Math.min(Math.max(Number(line) || 1, 1), lines.length)
  let start = 0
  for (let i = 0; i < index - 1; i += 1) start += lines[i].length + 1
  el.focus()
  el.setSelectionRange(start, start + lines[index - 1].length)
  const size = parseFloat(getComputedStyle(el).lineHeight) || 20
  el.scrollTop = Math.max(0, (index - 1) * size - el.clientHeight / 3)
  syncScroll(el)
  measure()
  focused.value = true
  syncCaret()
}

function getViewState() {
  const el = editorRef.value
  if (!el) return null
  return {
    top: Math.round(el.scrollTop),
    left: Math.round(el.scrollLeft),
    selectionStart: el.selectionStart,
    selectionEnd: el.selectionEnd,
    selectionDirection: el.selectionDirection || 'none',
  }
}

function restoreViewState(state) {
  const el = editorRef.value
  if (!el || !state) return
  const apply = () => {
    if (!el) return
    el.scrollTop = Math.max(0, Number(state.top) || 0)
    el.scrollLeft = Math.max(0, Number(state.left) || 0)
    const max = el.value.length
    const start = Math.min(Math.max(Number(state.selectionStart) || 0, 0), max)
    const end = Math.min(Math.max(Number(state.selectionEnd) || start, 0), max)
    try {
      el.setSelectionRange(start, end, state.selectionDirection || 'none')
    } catch (err) {
      // 选区方向不合法时忽略，滚动位置仍然还原。
    }
    syncScroll(el)
    scrollTop.value = el.scrollTop
  }
  apply()
  requestAnimationFrame(apply)
}

defineExpose({ resetScroll, locate, getViewState, restoreViewState })
</script>

<style scoped src="./EditorPane.css"></style>
