<!--
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 02:20:00
 * @FilePath: \lib\exts\idex\csv-ext\src\CsvPreview.vue
 * @Description: CSV/TSV 表格预览：首行当表头，带行号，超出上限的只读前一段。
-->
<template>
  <div class="csv-pane">
    <div v-if="loading" class="csv-tip">正在读取表格…</div>
    <div v-else-if="error" class="csv-tip bad">{{ error }}</div>
    <template v-else>
      <div class="csv-meta">
        <span>{{ name }}</span>
        <span>{{ rows }} 行 × {{ columns }} 列</span>
        <span v-if="truncated" class="csv-warn">只显示前 {{ maxRows }} 行、{{ maxCols }} 列</span>
        <button type="button" class="csv-act" @click="emit('source')">查看源码</button>
      </div>
      <div class="csv-scroll">
        <table class="csv-table mono">
          <thead>
            <tr>
              <th class="csv-gutter">#</th>
              <th v-for="(cell, index) in header" :key="index" :title="cell">{{ cell }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in body" :key="rowIndex">
              <td class="csv-gutter">{{ rowIndex + 2 }}</td>
              <td v-for="(cell, index) in row" :key="index" :title="cell">{{ cell }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { parseDelimited } from './csv.js'

const props = defineProps({
  url: { type: String, required: true },
  name: { type: String, default: '' },
  path: { type: String, default: '' },
  size: { type: Number, default: 0 },
  // 本扩展的设置入口，值来自设置弹窗的「CSV 表格」分类。
  settings: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['source'])

const loading = ref(true)
const error = ref('')
// 解析后的完整表格；渲染时按设置截取，改设置不用重新下载。
const raw = ref([])

function setting(key, fallback) {
  const value = props.settings && typeof props.settings.get === 'function'
    ? props.settings.get(key)
    : undefined
  return value === undefined || value === null ? fallback : value
}

const withHeader = computed(() => setting('header', true) !== false)
const maxRows = computed(() => Number(setting('maxRows', 1000)) || 1000)
const maxCols = computed(() => Number(setting('maxCols', 60)) || 60)
const delimiter = computed(() => (String(props.path).toLowerCase().endsWith('.tsv') ? '\t' : ','))
const table = computed(() =>
  raw.value.slice(0, maxRows.value + 1).map((row) => row.slice(0, maxCols.value)),
)
const header = computed(() =>
  withHeader.value
    ? (raw.value[0] || []).slice(0, maxCols.value)
    : Array.from({ length: columns.value }, (_, index) => String(index + 1)),
)
const body = computed(() => (withHeader.value ? table.value.slice(1) : table.value))
const columns = computed(() => raw.value.reduce((max, row) => Math.max(max, row.length), 0))
const rows = computed(() => Math.max(0, raw.value.length - (withHeader.value ? 1 : 0)))
const truncated = computed(
  () => raw.value.length > maxRows.value + 1 || columns.value > maxCols.value,
)

onMounted(async () => {
  try {
    const res = await fetch(props.url)
    if (!res.ok) throw new Error(`读取失败：HTTP ${res.status}`)
    raw.value = parseDelimited(await res.text(), delimiter.value)
  } catch (err) {
    error.value = err && err.message ? err.message : '读取失败'
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.csv-pane {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}
.csv-tip {
  padding: 16px;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.csv-tip.bad {
  color: rgb(var(--v-theme-error));
}
.csv-meta {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
  padding: 4px 10px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  font-size: 0.74rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.csv-warn {
  color: rgb(var(--v-theme-warning));
}
.csv-act {
  margin-left: auto;
  padding: 2px 8px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: rgb(var(--v-theme-primary));
  font-size: 0.74rem;
  cursor: pointer;
}
.csv-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}
.csv-table {
  border-collapse: collapse;
  font-family: var(--idex-editor-font, var(--bash-font-mono, monospace));
  font-size: 0.76rem;
}
.csv-table th,
.csv-table td {
  max-width: 320px;
  padding: 3px 8px;
  overflow: hidden;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.csv-table thead th {
  position: sticky;
  top: 0;
  background: rgb(var(--v-theme-surface));
  font-weight: 600;
}
.csv-gutter {
  color: rgb(var(--v-theme-on-surface-variant));
  text-align: right;
  user-select: none;
}
</style>
