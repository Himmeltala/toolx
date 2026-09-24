<!--
 * @Author: Himmeltala
 * @Date: 2026-11-25 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-26 18:40:00
 * @FilePath: \idex\web\src\features\log\components\AppLogPanel.vue
 * @Description: 日志面板：级别筛选、展开详情、复制、清空与加载更多。
-->
<template>
  <div class="log-panel">
    <div class="head">
      <v-chip
        v-for="item in filters"
        :key="item.value"
        size="x-small"
        :variant="level === item.value ? 'flat' : 'text'"
        :color="level === item.value ? 'primary' : undefined"
        @click="level = item.value"
      >
        {{ item.title }} {{ item.count }}
      </v-chip>
      <v-spacer />
      <v-btn size="small" variant="text" :disabled="!total" @click="clearAll">清空</v-btn>
    </div>

    <div class="list">
      <EmptyState
        v-if="error"
        icon="mdi-alert-circle-outline"
        :icon-size="36"
        :title="error"
        hint="稍后重试或刷新页面。"
      />
      <LoadingState v-else-if="loading && !items.length" hint="正在读取…" />
      <EmptyState
        v-else-if="!items.length"
        icon="mdi-text-box-outline"
        :icon-size="40"
        :title="`没有${levelText}。`"
      />
      <div v-for="entry in items" :key="entry.id" class="item" @click="toggle(entry.id)">
        <v-icon size="16" :color="colorOf(entry.level)">
          {{ iconOf(entry.level) }}
        </v-icon>
        <div class="body">
          <div class="line">
            <span class="time">{{ timeOf(entry.at) }}</span>
            <span class="msg" :class="{ expanded: opened.has(entry.id) }">{{ entry.message }}</span>
          </div>
          <template v-if="opened.has(entry.id)">
            <pre v-if="entry.detail" class="detail">{{ entry.detail }}</pre>
            <div class="detail-actions">
              <span class="source">{{ entry.source }}</span>
              <v-spacer />
              <v-btn size="x-small" variant="text" @click.stop="copyEntry(entry)">复制</v-btn>
            </div>
          </template>
        </div>
        <v-btn
          class="copy"
          icon
          size="x-small"
          variant="text"
          title="复制完整日志"
          @click.stop="copyEntry(entry)"
        >
          <v-icon size="16">mdi-content-copy</v-icon>
        </v-btn>
      </div>
      <div v-if="hasMore" class="more">
        <v-btn size="small" variant="text" color="primary" :loading="loading" @click="more">
          加载更多
        </v-btn>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive } from 'vue'
import { EmptyState, LoadingState } from '@toolx/web-shared/layouts'
import { formatDateTime } from '@toolx/web-shared/format'
import { storeToRefs } from 'pinia'
import { copyText } from '@toolx/web-shared'
import { useAppLogsStore } from '../../../stores/appLogs'
import { toast } from '../../../utils/notice'

const store = useAppLogsStore()
const {
  items,
  counts,
  total,
  hasMore,
  loading,
  error,
  level,
} = storeToRefs(store)
const opened = reactive(new Set())

const filters = computed(() => [
  { value: 'all', title: '全部', count: total.value },
  { value: 'error', title: '错误', count: counts.value.error },
  { value: 'warning', title: '告警', count: counts.value.warning },
  { value: 'info', title: '正常', count: counts.value.info },
])

const LEVEL_STYLE = {
  error: { icon: 'mdi-alert-circle-outline', color: 'failed', text: '错误' },
  warning: { icon: 'mdi-alert-outline', color: 'warning', text: '告警' },
  info: { icon: 'mdi-information-outline', color: 'info', text: '正常' },
}

const levelText = computed(
  () => ({ error: '错误', warning: '告警', info: '正常日志' })[level.value] || '日志',
)

function iconOf(itemLevel) {
  return (LEVEL_STYLE[itemLevel] || LEVEL_STYLE.info).icon
}

function colorOf(itemLevel) {
  return (LEVEL_STYLE[itemLevel] || LEVEL_STYLE.info).color
}

// 列表里省掉年份，复制文本用完整时间。
function timeOf(at) {
  return fullTimeOf(at).slice(5)
}

function fullTimeOf(at) {
  return formatDateTime(at, true)
}

function toggle(id) {
  if (opened.has(id)) opened.delete(id)
  else opened.add(id)
}

async function copyEntry(entry) {
  const level = (LEVEL_STYLE[entry.level] || LEVEL_STYLE.info).text
  const source = entry.source ? ` ${entry.source}` : ''
  const head = `${fullTimeOf(entry.at)} [${level}]${source}`
  const text = `${head}\n${entry.message}${entry.detail ? `\n\n${entry.detail}` : ''}`
  const ok = await copyText(text)
  if (ok) toast('已复制', 'primary')
}

async function clearAll() {
  await store.clear()
  opened.clear()
}

onMounted(store.ensure)
</script>

<style scoped>
.log-panel {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.none {
  padding: 16px 12px;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.82rem;
}
.none.bad {
  color: rgb(var(--v-theme-failed));
}
.item {
  display: flex;
  gap: 8px;
  padding: 8px 8px;
  cursor: pointer;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.item:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.body {
  min-width: 0;
  flex: 1 1 auto;
}
.copy {
  flex: 0 0 auto;
  opacity: 0;
  transition: opacity 0.15s;
}
.item:hover .copy,
.copy:focus-visible {
  opacity: 1;
}
.line {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}
.time {
  flex: 0 0 auto;
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.msg {
  font-size: 0.8rem;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: break-all;
}
.msg.expanded {
  display: block;
}
.detail {
  margin: 4px 0 0;
  padding: 4px 8px;
  max-height: 220px;
  overflow: auto;
  font-size: 0.72rem;
  white-space: pre-wrap;
  word-break: break-all;
  background: rgb(var(--v-theme-surface-variant));
  border-radius: 6px;
}
.detail-actions {
  display: flex;
  align-items: center;
  margin-top: 2px;
}
.source {
  font-size: 0.7rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.more {
  display: flex;
  justify-content: center;
  padding: 4px 0;
}
</style>
