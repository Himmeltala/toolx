<!--
 * @Author: Himmeltala
 * @Date: 2026-12-07 22:32:37
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-14 00:00:00
 * @FilePath: \llmx\web\src\views\settings\claude\modals\ClaudeSessionDetailDialog.vue
 * @Description: 
-->

<template>
  <FloatingDialog
    :model-value="modelValue"
    auto-height
    :initial-width="960"
    :initial-height="720"
    :min-width="560"
    :min-height="420"
    storage-key="session-detail"
    storage="llmx.dialog-layouts"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>会话 {{ id }}</template>

    <p v-if="loading" class="hint">正在读取…</p>
    <template v-else-if="error" />
    <template v-else-if="info">
      <div class="facts">
        <span>项目：{{ info.project || '-' }}</span>
        <span>开始：{{ info.started || '-' }}</span>
        <span>最后活动：{{ info.ended || '-' }}</span>
        <span>请求：{{ info.requests }}</span>
        <span>token：{{ formatCompact(info.total_tokens) }}</span>
        <span>费用：{{ info.cost == null ? '-' : `¥${formatMoney(info.cost)}` }}</span>
        <span>文件：{{ info.files.length }} 个，{{ formatBytes(info.size) }}</span>
      </div>
      <p class="hint files">
        <span v-for="file in info.files" :key="file" class="mono">{{ file }}</span>
      </p>

      <v-tabs v-model="tab" density="compact" class="tabs">
        <v-tab value="usage">用量</v-tab>
        <v-tab value="messages">消息与导出</v-tab>
      </v-tabs>

      <template v-if="tab === 'usage'">
        <v-chip-group v-if="info.models.length" column>
          <v-chip v-for="model in info.models" :key="model" size="small" variant="tonal">
            {{ model }}
          </v-chip>
        </v-chip-group>
        <p v-if="info.unpriced_models.length" class="text-body-2 text-medium-emphasis my-2">
          {{ unpricedText(info.unpriced_models) }}
        </p>

        <v-table density="compact" class="rows">
          <thead>
            <tr>
              <th>模型</th>
              <th>API 地址</th>
              <th class="num">请求</th>
              <th class="num">token</th>
              <th class="num">费用</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in info.rows" :key="`${row.model}/${row.api}`">
              <td>{{ row.model }}</td>
              <td class="mono">{{ row.api || '-' }}</td>
              <td class="num">{{ row.requests }}</td>
              <td class="num">{{ formatCompact(row.total_tokens) }}</td>
              <td class="num">{{ row.cost == null ? '-' : `¥${formatMoney(row.cost)}` }}</td>
            </tr>
          </tbody>
        </v-table>
        <p v-if="!info.rows.length" class="hint">账本里没有这个会话的记录，可能还没导入。</p>
      </template>

      <template v-else>
        <div class="row">
          <span class="tag">搜索</span>
          <v-text-field
            v-model="query"
            label="关键词，多个用逗号或空格分隔"
            density="compact"
            variant="outlined"
            hide-details
            clearable
            prepend-inner-icon="mdi-magnify"
            class="search"
            @keyup.enter="applySearchNow"
          />
          <v-btn variant="text" :disabled="!appliedQuery" @click="clearSearch">清除筛选</v-btn>
          <v-spacer />
          <span class="tag">范围</span>
          <v-checkbox
            v-for="option in KIND_OPTIONS"
            :key="option.value"
            v-model="kinds"
            :value="option.value"
            :label="option.title"
            density="compact"
            hide-details
            class="kind"
          />
        </div>

        <div class="row">
          <span class="tag">排除</span>
          <v-btn
            variant="tonal"
            color="error"
            prepend-icon="mdi-filter-remove-outline"
            :disabled="!appliedQuery || !kinds.length"
            @click="removeByKeyword"
          >
            排除这些匹配
          </v-btn>
          <v-chip
            v-for="rule in rules"
            :key="rule.key"
            size="small"
            color="error"
            variant="tonal"
            closable
            @click:close="dropRule(rule)"
          >
            {{ ruleLabel(rule) }}
          </v-chip>
          <v-spacer />
          <v-btn
            variant="text"
            prepend-icon="mdi-select-all"
            title="重置筛选与排除，全部消息都导出"
            @click="selectAll"
          >
            全选导出
          </v-btn>
          <v-btn
            variant="text"
            :prepend-icon="order === 'desc' ? 'mdi-sort-descending' : 'mdi-sort-ascending'"
            title="切换消息与导出文件的时间顺序"
            @click="toggleOrder"
          >
            {{ order === 'desc' ? '时间倒序' : '时间升序' }}
          </v-btn>
          <v-checkbox
            v-model="includeAttachments"
            label="导出附件"
            density="compact"
            hide-details
            class="attach"
          />
        </div>

        <div class="row summary">
          <span class="count">总数 {{ all }} 条</span>
          <span class="count excluded">已排除 {{ excluded }} 条</span>
          <span class="count keep">将导出 {{ exportable }} 条</span>
          <span v-if="appliedQuery" class="count">
            关键词命中 {{ total }} 条（其中已排除 {{ matchedExcluded }}）
          </span>
          <v-spacer />
          <v-btn
            color="primary"
            variant="tonal"
            prepend-icon="mdi-download-outline"
            :loading="exporting"
            :disabled="!exportable"
            @click="doExport"
          >
            导出 JSONL
          </v-btn>
          <v-menu>
            <template #activator="{ props: menuProps }">
              <v-btn
                v-bind="menuProps"
                variant="text"
                icon="mdi-dots-vertical"
                title="更多"
              />
            </template>
            <v-list density="compact">
              <v-list-item
                title="删除命中记录"
                :disabled="!appliedQuery || !kinds.length || !total"
                @click="openRemove"
              />
            </v-list>
          </v-menu>
        </div>

        <div class="messages">
          <div
            v-for="item in messages"
            :key="item.id"
            class="msg"
            :class="{ off: item.excluded }"
          >
            <v-checkbox-btn
              :model-value="!item.excluded"
              :disabled="item.reason === 'rule' || item.reason === 'pair'"
              density="compact"
              class="pick"
              @update:model-value="toggle(item)"
            />
            <div class="body">
              <div class="head">
                <v-chip size="x-small" variant="tonal" :color="kindColor(item.kind)">
                  {{ kindText(item.kind) }}
                </v-chip>
                <v-chip v-if="item.excluded" size="x-small" color="error" variant="tonal">
                  {{ reasonText(item.reason) }}
                </v-chip>
                <span v-if="item.tool" class="tool mono">{{ item.tool }}</span>
                <v-btn
                  v-if="item.kind === 'text' || item.kind === 'thinking'"
                  size="x-small"
                  variant="text"
                  prepend-icon="mdi-pencil-outline"
                  @click="editTarget = item"
                >
                  编辑
                </v-btn>
                <v-chip v-if="item.sidechain" size="x-small" variant="text">子代理</v-chip>
                <span class="time">{{ item.time || '-' }}</span>
                <span class="chars">{{ item.chars }} 字</span>
              </div>
              <div class="text">{{ item.preview || '（无正文）' }}</div>
            </div>
          </div>
          <p v-if="msgLoading" class="hint">正在读取会话正文…</p>
          <p v-else-if="!messages.length" class="hint">没有可显示的消息。</p>
          <div v-if="messages.length < total" class="more">
            <v-btn variant="text" :loading="moreLoading" @click="loadMore">加载更多</v-btn>
          </div>
        </div>
      </template>
    </template>

    <v-dialog v-model="removeOpen" max-width="480">
      <v-card>
        <v-card-title>删除命中记录</v-card-title>
        <v-card-text style="padding: 8px 16px 16px">
          把关键词「{{ appliedQuery }}」命中的 {{ total }} 条记录从源文件整行删掉。
          其中已排除的 {{ matchedExcluded }} 条也会删——删除不看排除规则，排除只管导出。
          删掉后无法恢复；Claude Code 重开会话时可能丢这几条上下文，账本统计不回退。
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="removeOpen = false">取消</v-btn>
          <v-btn
            color="error"
            variant="flat"
            :loading="removing"
            :disabled="!total"
            @click="doRemove"
          >
            删除 {{ total }} 条
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ClaudeMessageEditDialog
      v-model="editOpen"
      :id="id"
      :file="editTarget?.file || ''"
      :entry="editTarget?.id || ''"
      :load="loadMessage"
      :save="saveMessage"
      @saved="readMessages(false)"
    />

    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="emit('update:modelValue', false)">关闭</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { toast } from '../../../../composables/notice'
import { unpricedText } from '../../../../composables/useWarnings.js'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { formatBytes, formatCompact, formatMoney } from '@toolx/web-shared/format'
import ClaudeMessageEditDialog from './ClaudeMessageEditDialog.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  id: { type: String, default: '' },
  load: { type: Function, required: true },
  loadMessages: { type: Function, required: true },
  loadMessage: { type: Function, required: true },
  saveMessage: { type: Function, required: true },
  removeMatches: { type: Function, required: true },
  exportSession: { type: Function, required: true },
})
const emit = defineEmits(['update:modelValue'])

const info = ref(null)
const loading = ref(false)
const error = ref('')
const msgError = ref('')
watch(error, (text) => text && toast(text, 'error'))
watch(msgError, (text) => text && toast(text, 'error'))

const tab = ref('usage')
const query = ref('')
const appliedQuery = ref('')
const messages = ref([])
const total = ref(0)
const all = ref(0)
const excluded = ref(0)
const exportable = ref(0)
const matchedExcluded = ref(0)
const hidden = ref(new Set())
const includeAttachments = ref(false)
const order = ref('asc')
const msgLoading = ref(false)
const moreLoading = ref(false)
const exporting = ref(false)
const editTarget = ref(null)
const removeOpen = ref(false)
const removing = ref(false)
const editOpen = computed({
  get: () => !!editTarget.value,
  set: (value) => {
    if (!value) editTarget.value = null
  },
})

const KIND_TEXT = {
  text: '正文',
  thinking: '思考',
  tool_use: '工具调用',
  tool_result: '工具结果',
}
const KIND_OPTIONS = Object.entries(KIND_TEXT).map(([value, title]) => ({ value, title }))
const kinds = ref(KIND_OPTIONS.map((item) => item.value))
const rules = ref([])
let ruleSeq = 0

function kindText(kind) {
  return KIND_TEXT[kind] || kind
}

function kindColor(kind) {
  if (kind === 'tool_result') return 'grey'
  if (kind === 'thinking') return 'deep-purple'
  if (kind === 'tool_use') return 'teal'
  return 'primary'
}

function rulePayload() {
  return rules.value.map((rule) => ({ q: rule.q, kinds: rule.kinds }))
}

function applyCounts(data) {
  all.value = data.all
  excluded.value = data.excluded
  exportable.value = data.exportable
  matchedExcluded.value = data.matched_excluded
  total.value = data.total
}

async function readMessages(append) {
  const target = append ? moreLoading : msgLoading
  target.value = true
  try {
    const data = await props.loadMessages(props.id, {
      q: appliedQuery.value,
      kinds: kinds.value,
      offset: append ? messages.value.length : 0,
      limit: 200,
      exclude: [...hidden.value],
      rules: rulePayload(),
      order: order.value,
    })
    messages.value = append ? messages.value.concat(data.items) : data.items
    applyCounts(data)
  } catch (err) {
    msgError.value = err.message
  } finally {
    target.value = false
  }
}

// 只刷新数字，不动当前列表和滚动位置。
async function refreshCounts() {
  try {
    const data = await props.loadMessages(props.id, {
      q: appliedQuery.value,
      kinds: kinds.value,
      limit: 1,
      exclude: [...hidden.value],
      rules: rulePayload(),
      order: order.value,
    })
    applyCounts(data)
  } catch (err) {
    msgError.value = err.message
  }
}

let searchTimer = null

// 输入后稍等再筛选；回车立即筛选。
function applySearchNow(force = false) {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = null
  if (!kinds.value.length) {
    toast('至少选一种类型', 'warning')
    return
  }
  const next = query.value.trim()
  if (!force && next === appliedQuery.value) return
  appliedQuery.value = next
  readMessages(false)
}

watch(query, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(applySearchNow, 500)
})

// 范围变化会改变列表和规则命中口径，按当前关键词重新筛选。
watch(kinds, () => {
  if (appliedQuery.value) applySearchNow(true)
}, { deep: true })

function clearSearch() {
  query.value = ''
  appliedQuery.value = ''
  readMessages(false)
}

function loadMore() {
  readMessages(true)
}

function toggle(item) {
  if (item.reason === 'rule' || item.reason === 'pair') return
  const next = new Set(hidden.value)
  if (next.has(item.id)) next.delete(item.id)
  else next.add(item.id)
  hidden.value = next
  item.excluded = next.has(item.id)
  item.reason = next.has(item.id) ? 'manual' : ''
  refreshCounts()
}

// 重置筛选、排除和规则，恢复成“所有消息都导出”。
function selectAll() {
  query.value = ''
  appliedQuery.value = ''
  kinds.value = KIND_OPTIONS.map((item) => item.value)
  hidden.value = new Set()
  rules.value = []
  readMessages(false)
  toast('已重置筛选与排除，全部消息都导出', 'success')
}

// 排序同时作用于列表和导出文件；翻页从第一页重来。
function toggleOrder() {
  order.value = order.value === 'desc' ? 'asc' : 'desc'
  readMessages(false)
}

function reasonText(reason) {
  if (reason === 'rule') return '关键词排除'
  if (reason === 'pair') return '工具成对排除'
  return '手动排除'
}

function sameRule(rule, word) {
  return (
    rule.q === word &&
    rule.kinds.length === kinds.value.length &&
    rule.kinds.every((kind) => kinds.value.includes(kind))
  )
}

async function removeByKeyword() {
  const word = appliedQuery.value
  if (!word) {
    toast('先输入关键词', 'warning')
    return
  }
  if (!kinds.value.length) {
    toast('至少选一种类型', 'warning')
    return
  }
  if (rules.value.some((rule) => sameRule(rule, word))) {
    toast('这条规则已经加了', 'warning')
    return
  }
  try {
    const data = await props.loadMessages(props.id, {
      q: word,
      kinds: kinds.value,
      limit: 1,
      exclude: [...hidden.value],
      rules: rulePayload(),
      order: order.value,
    })
    rules.value = [
      ...rules.value,
      { key: ++ruleSeq, q: word, kinds: [...kinds.value], count: data.total },
    ]
    toast(`关键词命中 ${data.total} 条，已加入排除规则`, data.total ? 'success' : 'warning')
    await readMessages(false)
  } catch (err) {
    msgError.value = err.message
  }
}

function dropRule(rule) {
  rules.value = rules.value.filter((item) => item.key !== rule.key)
  readMessages(false)
}

function ruleLabel(rule) {
  const kindsText = rule.kinds.map((kind) => kindText(kind)).join('、')
  return `${rule.q}（${kindsText}）命中 ${rule.count} 条`
}

async function doExport() {
  exporting.value = true
  try {
    const data = await props.exportSession(
      props.id,
      [...hidden.value],
      includeAttachments.value,
      rules.value.map((rule) => ({ q: rule.q, kinds: rule.kinds })),
      order.value,
    )
    const parts = [`已导出 ${data.kept} 行`]
    if (data.dropped) parts.push(`排除 ${data.dropped} 条`)
    if (data.rule_dropped) parts.push(`其中关键词 ${data.rule_dropped} 条`)
    toast(`${parts.join('，')} 到 ${data.path}`, 'success')
  } catch (err) {
    msgError.value = err.message
  } finally {
    exporting.value = false
  }
}

// 确认前刷一次计数，弹窗里的命中数与已排除数才是当前的。
async function openRemove() {
  await refreshCounts()
  removeOpen.value = true
}

// 删掉的是源文件里的整条记录，删完清空排除与规则（那些 id 已经不存在）。
async function doRemove() {
  removing.value = true
  try {
    const data = await props.removeMatches(props.id, appliedQuery.value, kinds.value)
    removeOpen.value = false
    hidden.value = new Set()
    rules.value = []
    toast(
      data.entries
        ? `已删 ${data.entries} 条记录，改了 ${data.files.length} 个文件`
        : '没有命中记录',
      data.entries ? 'success' : 'warning'
    )
    await readMessages(false)
  } catch (err) {
    msgError.value = err.message
  } finally {
    removing.value = false
  }
}

watch(tab, (value) => {
  if (value === 'messages' && !messages.value.length && !msgLoading.value) readMessages(false)
})

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return
    info.value = null
    error.value = ''
    msgError.value = ''
    loading.value = true
    tab.value = 'usage'
    query.value = ''
    appliedQuery.value = ''
    messages.value = []
    total.value = 0
    all.value = 0
    excluded.value = 0
    exportable.value = 0
    matchedExcluded.value = 0
    hidden.value = new Set()
    rules.value = []
    order.value = 'asc'
    includeAttachments.value = false
    removeOpen.value = false
    kinds.value = KIND_OPTIONS.map((item) => item.value)
    try {
      info.value = await props.load(props.id)
    } catch (err) {
      error.value = err.message
    } finally {
      loading.value = false
    }
  },
)
</script>

<style scoped>
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1.25rem;
  font-size: 0.85rem;
  margin-bottom: 0.5rem;
  flex: 0 0 auto;
}

.tabs {
  flex: 0 0 auto;
}

.rows {
  margin-top: 0.5rem;
}

.mono {
  font-family: 'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 0.78rem;
  word-break: break-all;
}

.files {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin-top: 0.5rem;
  flex: 0 0 auto;
}

.hint {
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.6rem;
  margin: 0.35rem 0;
  flex: 0 0 auto;
}

.tag {
  min-width: 2rem;
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
}

.search {
  flex: 1 1 240px;
  min-width: 200px;
  max-width: 320px;
}

.attach,
.kind {
  flex: 0 0 auto;
}

.count {
  font-size: 0.8rem;
}

.count.excluded {
  color: rgb(var(--v-theme-error));
}

.count.keep {
  color: rgb(var(--v-theme-primary));
}

.messages {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.msg {
  display: flex;
  gap: 0.35rem;
  padding: 0.35rem 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.msg.off {
  opacity: 0.45;
}

.pick {
  flex: 0 0 auto;
  margin-top: -0.15rem;
}

.body {
  min-width: 0;
  flex: 1 1 auto;
}

.head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
}

.tool {
  color: rgb(var(--v-theme-primary));
}

.text {
  font-size: 0.8rem;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.45;
}

.more {
  display: flex;
  justify-content: center;
  padding: 0.35rem 0;
}
</style>
