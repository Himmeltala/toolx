<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 20:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:46:00
 * @FilePath: \lib\exts\idex\database-ext\src\DatabaseView.vue
 * @Description: 数据库 Dock 视图：连接配置、库表树、列与分页数据；只读浏览。
-->
<template>
  <div class="db-pane">
    <div class="db-bar">
      <v-icon size="16">mdi-database</v-icon>
      <span class="db-conn mono">{{ connected ? connectionLabel : '未连接' }}</span>
      <v-chip v-if="info" size="small" variant="tonal">{{ info.title }} {{ info.version }}</v-chip>
      <span class="db-spacer" />
      <v-btn v-if="!connected" size="small" variant="tonal" color="primary" :loading="busy" @click="dialog = true">
        连接
      </v-btn>
      <template v-else>
        <v-btn size="small" variant="text" @click="dialog = true">切换连接</v-btn>
        <v-btn size="small" variant="text" color="error" @click="disconnect">断开</v-btn>
      </template>
    </div>

    <v-dialog v-model="dialog" max-width="560" :z-index="dialogZ">
      <v-card title="连接数据库">
        <v-card-text>
          <div v-if="profiles.length" class="db-recent">
            <div class="db-recent-title">最近连接</div>
            <v-list density="compact" nav class="db-recent-list">
              <v-list-item
                v-for="item in profiles"
                :key="profileKey(item)"
                @click="useProfile(item)"
              >
                <template #prepend>
                  <v-icon size="16">mdi-database</v-icon>
                </template>
                <v-list-item-title class="mono">{{ profileTitle(item) }}</v-list-item-title>
                <v-list-item-subtitle class="db-recent-sub">
                  {{ item.kind || 'mysql' }}
                  <template v-if="item.remember === false"> · 未存密码</template>
                </v-list-item-subtitle>
              </v-list-item>
            </v-list>
            <v-divider class="db-recent-sep" />
          </div>
          <div class="db-form">
            <v-select
              v-model="kind"
              :items="kindItems"
              density="compact"
              variant="outlined"
              hide-details
              label="类型"
              :disabled="busy"
              @update:model-value="applyKind"
            />
            <template v-for="field in currentFields" :key="field.key">
              <v-select
                v-if="field.type === 'enum'"
                v-model="values[field.key]"
                :items="field.choices || []"
                density="compact"
                variant="outlined"
                hide-details
                :label="field.label"
                :disabled="busy"
              />
              <v-text-field
                v-else
                v-model="values[field.key]"
                :type="field.secret ? 'password' : 'text'"
                density="compact"
                variant="outlined"
                hide-details
                :label="field.label"
                :hint="field.description || ''"
                :disabled="busy"
              />
            </template>
            <v-checkbox
              v-model="remember"
              density="compact"
              hide-details
              label="记住连接与密码；刷新后自动重连"
            />
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="busy" @click="dialog = false">取消</v-btn>
          <v-btn color="primary" variant="tonal" :loading="busy" @click="connect">连接</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <div class="db-body">
      <aside class="db-tree">
        <EmptyState
          v-if="!connected"
          icon="mdi-database-lock-outline"
          :icon-size="24"
          hint="点「连接」填写连接信息。"
        />
        <EmptyState
          v-else-if="!databases.length"
          icon="mdi-database-off-outline"
          :icon-size="24"
          hint="这个实例没有可浏览的库。"
        />
        <v-list v-else density="compact" nav class="db-list">
          <template v-for="name in databases" :key="name">
            <v-list-item :active="opened === name" @click="toggleDb(name)">
              <template #prepend>
                <v-icon size="16">mdi-database</v-icon>
              </template>
              <v-list-item-title class="mono">{{ name }}</v-list-item-title>
              <template #append>
                <v-icon size="16">{{ opened === name ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon>
              </template>
            </v-list-item>
            <template v-if="opened === name">
              <LoadingState v-if="tree.loading" class="db-tree-state" :size="20" :width="2" hint="读取表…" />
              <div v-else-if="!tree.items.length" class="db-tree-state">
                <EmptyState icon="mdi-table-off-outline" :icon-size="20" hint="没有表。" />
              </div>
              <v-list-item
                v-for="item in tree.items"
                :key="`${name}:${item.name}`"
                class="db-table-item"
                :active="active.database === name && active.table === item.name"
                @click="selectTable(name, item.name)"
              >
                <template #prepend>
                  <v-icon size="14">{{ item.type === 'view' ? 'mdi-table-eye' : 'mdi-table' }}</v-icon>
                </template>
                <v-list-item-title class="mono">{{ item.name }}</v-list-item-title>
                <template #append>
                  <v-chip v-if="item.type === 'view'" size="x-small" variant="tonal">视图</v-chip>
                </template>
              </v-list-item>
            </template>
          </template>
        </v-list>
      </aside>

      <section class="db-main">
        <template v-if="active.table">
          <v-tabs
            v-model="active.tab"
            density="compact"
            height="34"
            class="db-tabs"
            @update:model-value="switchTab"
          >
            <v-tab value="data">数据</v-tab>
            <v-tab value="columns">结构</v-tab>
            <v-tab value="ddl">DDL</v-tab>
          </v-tabs>

          <div v-if="active.tab === 'data'" class="db-panel db-data">
            <LoadingState v-if="active.loading" hint="读取数据…" />
            <div v-else class="db-scroll">
              <v-table density="compact" class="db-rows mono">
                <thead>
                  <tr>
                    <th v-for="name in active.rowsColumns" :key="name">{{ name }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, index) in active.rows" :key="index">
                    <td v-for="(cell, col) in row" :key="col" :class="{ null: cell === null }">
                      {{ cellText(cell) }}
                    </td>
                  </tr>
                </tbody>
              </v-table>
              <EmptyState
                v-if="!active.rows.length"
                icon="mdi-table-off-outline"
                :icon-size="24"
                hint="这张表没有数据。"
              />
            </div>
            <div class="db-foot">
              <div class="db-size">
                <v-btn icon="mdi-minus" variant="text" :disabled="active.loading" @click="stepPageSize(-10)" />
                <v-text-field
                  v-model.number="pageSize"
                  type="number"
                  density="compact"
                  variant="outlined"
                  hide-details
                  class="db-size-input"
                  :disabled="active.loading"
                  @change="applyPageSize"
                />
                <v-btn icon="mdi-plus" variant="text" :disabled="active.loading" @click="stepPageSize(10)" />
              </div>
              <span class="db-unit">行/页</span>
              <span class="db-offset">{{ pageLabel }}</span>
              <span class="db-spacer" />
              <v-btn variant="text" :disabled="active.loading || active.offset === 0" @click="loadRows(0)">
                首页
              </v-btn>
              <v-btn variant="text" :disabled="active.loading || active.offset === 0" @click="loadRows(active.offset - pageSize)">
                上一页
              </v-btn>
              <v-btn variant="text" :disabled="active.loading || !active.hasMore" @click="loadRows(active.offset + pageSize)">
                下一页
              </v-btn>
              <v-btn
                variant="text"
                :disabled="active.loading || !pageCount || active.offset >= lastOffset"
                @click="loadRows(lastOffset)"
              >
                末页
              </v-btn>
            </div>
          </div>

          <div v-else-if="active.tab === 'columns'" class="db-panel">
            <LoadingState v-if="active.columnsLoading" hint="读取表结构…" />
            <div v-else class="db-scroll">
              <v-table density="compact" class="db-columns mono">
                <thead>
                  <tr>
                    <th>列</th>
                    <th>类型</th>
                    <th>可空</th>
                    <th>键</th>
                    <th>额外</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="column in active.columns" :key="column.name">
                    <td class="db-col-name">{{ column.name }}</td>
                    <td>{{ column.type }}</td>
                    <td>{{ column.nullable ? 'NULL' : 'NOT NULL' }}</td>
                    <td>{{ column.key }}</td>
                    <td class="db-dim">{{ column.extra }}</td>
                  </tr>
                </tbody>
              </v-table>
              <EmptyState
                v-if="active.columnsLoaded && !active.columns.length"
                icon="mdi-table-off-outline"
                :icon-size="24"
                hint="没有列信息。"
              />
            </div>
          </div>

          <div v-else class="db-panel">
            <LoadingState v-if="active.ddlLoading" hint="读取 DDL…" />
            <pre v-else-if="active.ddl" class="db-ddl mono">{{ active.ddl }}</pre>
            <EmptyState
              v-else-if="active.ddlLoaded"
              icon="mdi-code-braces-box"
              :icon-size="24"
              hint="没有 DDL。"
            />
          </div>
        </template>
        <EmptyState
          v-else-if="!connected"
          icon="mdi-database-lock-outline"
          :icon-size="28"
          hint="先连接数据库。"
        />
        <EmptyState
          v-else
          icon="mdi-table-search"
          :icon-size="28"
          hint="从左边选一张表查看数据、结构与 DDL。"
        />
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { EmptyState, LoadingState } from '@toolx/web-shared/layouts'

const props = defineProps({
  wsId: { type: String, default: '' },
  services: { type: Object, default: () => ({}) },
  settings: { type: Object, default: () => ({}) },
})

const PROFILES_KEY = 'idex.database.profiles'

// 数据库类型与连接字段由后端适配器声明，前端不写死 MySQL。
const adapters = ref([])
const kind = ref('')
const values = reactive({})
const kindItems = computed(() => adapters.value.map((item) => ({ title: item.title, value: item.kind })))
const currentAdapter = computed(() => adapters.value.find((item) => item.kind === kind.value) || null)
const currentFields = computed(() => currentAdapter.value?.fields || [])

function adapterOf(id) {
  return adapters.value.find((item) => item.kind === id) || null
}

function defaultsOf(adapter) {
  const out = {}
  for (const field of adapter?.fields || []) out[field.key] = field.default ?? ''
  return out
}

function resetValues(adapter, saved = {}) {
  for (const key of Object.keys(values)) delete values[key]
  Object.assign(values, defaultsOf(adapter), saved)
}

function applyKind(next) {
  kind.value = next
  resetValues(adapterOf(next))
}

function profileTitle(item) {
  const adapter = adapterOf(item.kind)
  const parts = (adapter?.titleKeys || [])
    .map((key) => item.values?.[key])
    .filter((value) => value !== '' && value !== null && value !== undefined)
  return parts.length ? parts.join(' / ') : (adapter?.title || item.kind || '')
}

const connectionLabel = computed(() => profileTitle({ kind: kind.value, values }))

// Dock 自己就在高图层；弹窗必须用宿主给的 dialog 层级，不然被面板压住。
const dialogZ = computed(() => {
  const value = props.services && props.services.ui && props.services.ui.zIndex
  return (value && Number(value.dialog)) || 3300
})

const pageSize = ref(50)
const busy = ref(false)
const connected = ref(false)
const dialog = ref(false)
const remember = ref(true)
const profiles = ref([])
const info = ref(null)
const databases = ref([])
const opened = ref('')
const tree = reactive({ loading: false, items: [] })
const active = reactive({
  database: '',
  table: '',
  tab: 'data',
  columns: [],
  columnsLoaded: false,
  columnsLoading: false,
  ddl: '',
  ddlLoaded: false,
  ddlLoading: false,
  rowsColumns: [],
  rows: [],
  hasMore: false,
  offset: 0,
  total: 0,
  countLoaded: false,
  loading: false,
})

const pageNo = computed(() => Math.floor(active.offset / pageSize.value) + 1)
const pageCount = computed(() =>
  active.total > 0 ? Math.max(1, Math.ceil(active.total / pageSize.value)) : 0,
)
const lastOffset = computed(() => (pageCount.value ? (pageCount.value - 1) * pageSize.value : 0))
const pageLabel = computed(() => {
  if (!active.countLoaded) return `从 ${active.offset + 1} 行起`
  if (!active.total) return '共 0 行'
  return `第 ${pageNo.value} / ${pageCount.value} 页 · 共 ${active.total} 行`
})
// 连接成功时的配置快照；改表单不会悄悄换到另一台库。
let connection = null

function profileKey(item) {
  const adapter = adapterOf(item.kind)
  const secret = new Set((adapter?.fields || []).filter((field) => field.secret).map((field) => field.key))
  const entries = Object.entries(item.values || {}).filter(([key]) => !secret.has(key))
  entries.sort(([left], [right]) => left.localeCompare(right))
  return [item.kind, JSON.stringify(entries)].join('|')
}

function loadProfiles() {
  try {
    const list = JSON.parse(window.localStorage.getItem(PROFILES_KEY) || '[]')
    return Array.isArray(list)
      ? list.filter((item) => item && typeof item === 'object' && item.kind && item.values)
      : []
  } catch (err) {
    return []
  }
}

function saveProfile() {
  // 不记住密码时也不把密码写进历史。
  const stored = { ...values }
  for (const field of currentFields.value) {
    if (field.secret && !remember.value) stored[field.key] = ''
  }
  const entry = { kind: kind.value, values: stored, remember: remember.value, usedAt: Date.now() }
  const key = profileKey(entry)
  // 不设条数上限；同一配置只保留最新那条。
  const next = [entry, ...profiles.value.filter((item) => profileKey(item) !== key)]
  profiles.value = next
  try {
    window.localStorage.setItem(PROFILES_KEY, JSON.stringify(next))
  } catch (err) {
    // 浏览器不让存就算了，不影响这次连接。
  }
}

function useProfile(item) {
  const adapter = adapterOf(item.kind)
  if (!adapter) return
  kind.value = item.kind
  resetValues(adapter, item.values || {})
  remember.value = item.remember !== false
}

async function loadAdapters() {
  const response = await fetch('/__idex/api/database/adapters')
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `读取数据库类型失败（${response.status}）`)
  adapters.value = Array.isArray(data.adapters) ? data.adapters : []
  if (!adapters.value.length) throw new Error('没有可用的数据库适配器')
}

onMounted(async () => {
  const size = props.settings && props.settings.get ? props.settings.get('pageSize') : undefined
  pageSize.value = Math.max(1, Math.min(200, Number(size) || 50))
  profiles.value = loadProfiles()
  try {
    await loadAdapters()
  } catch (err) {
    fail(err, '读取数据库类型失败')
    return
  }
  const saved = profiles.value.find((item) => adapterOf(item.kind))
  if (saved) {
    useProfile(saved)
    if (saved.remember !== false) connect()
    return
  }
  const first = adapters.value[0]
  if (first) {
    kind.value = first.kind
    resetValues(first)
  }
})

function disconnect() {
  connected.value = false
  info.value = null
  databases.value = []
  opened.value = ''
  tree.loading = false
  tree.items = []
  connection = null
  resetTable()
}

// 错误统一走宿主提示，不占 Dock 里的布局。
function fail(err, fallback) {
  const text = err && err.message ? err.message : fallback
  if (props.services && typeof props.services.notify === 'function') {
    props.services.notify(text, 'error')
    return
  }
  console.warn('[database]', text)
}

async function call(action, payload) {
  const response = await fetch(`/__idex/api/database/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`)
  return data
}

async function connect() {
  if (busy.value) return
  busy.value = true
  connected.value = false
  info.value = null
  databases.value = []
  opened.value = ''
  resetTable()
  try {
    const config = { kind: kind.value, ...values }
    info.value = await call('connect', { config })
    const data = await call('databases', { config })
    connection = config
    databases.value = Array.isArray(data.databases) ? data.databases : []
    connected.value = true
    dialog.value = false
    saveProfile()
  } catch (err) {
    fail(err, '连接失败')
  } finally {
    busy.value = false
  }
}

async function toggleDb(name) {
  if (!connection) return
  if (opened.value === name) {
    opened.value = ''
    return
  }
  opened.value = name
  tree.loading = true
  tree.items = []
  try {
    const data = await call('tables', { config: connection, database: name })
    tree.items = Array.isArray(data.tables) ? data.tables : []
  } catch (err) {
    fail(err, '读取表失败')
  } finally {
    tree.loading = false
  }
}

function resetTable() {
  active.database = ''
  active.table = ''
  active.tab = 'data'
  active.columns = []
  active.columnsLoaded = false
  active.columnsLoading = false
  active.ddl = ''
  active.ddlLoaded = false
  active.ddlLoading = false
  active.rowsColumns = []
  active.rows = []
  active.hasMore = false
  active.offset = 0
  active.total = 0
  active.countLoaded = false
  active.loading = false
}

async function selectTable(database, table) {
  resetTable()
  active.database = database
  active.table = table
  loadRows(0)
  // 总行数单独问：大表 COUNT 慢时不挡住首屏数据。
  call('count', { config: connection, database, table })
    .then((data) => {
      if (active.database !== database || active.table !== table) return
      active.total = Number(data.total) || 0
      active.countLoaded = true
    })
    .catch(() => {
      if (active.database === database && active.table === table) active.countLoaded = false
    })
}

// 每页条数改了回到第一页，总数不重查。
function stepPageSize(delta) {
  pageSize.value = Math.max(1, Math.min(200, (Number(pageSize.value) || 50) + delta))
  applyPageSize()
}

function applyPageSize() {
  const value = Math.max(1, Math.min(200, Number(pageSize.value) || 50))
  pageSize.value = value
  if (active.table) loadRows(0)
}

// 结构与 DDL 第一次切过去才读，避免打开表就多发两次请求。
function switchTab(tab) {
  if (tab === 'columns' && !active.columnsLoaded) loadColumns()
  if (tab === 'ddl' && !active.ddlLoaded) loadDdl()
}

async function loadColumns() {
  if (active.columnsLoading) return
  active.columnsLoading = true
  try {
    const data = await call('columns', {
      config: connection,
      database: active.database,
      table: active.table,
    })
    active.columns = Array.isArray(data.columns) ? data.columns : []
    active.columnsLoaded = true
  } catch (err) {
    fail(err, '读取表结构失败')
  } finally {
    active.columnsLoading = false
  }
}

async function loadDdl() {
  if (active.ddlLoading) return
  active.ddlLoading = true
  try {
    const data = await call('ddl', {
      config: connection,
      database: active.database,
      table: active.table,
    })
    active.ddl = String(data.ddl || '')
    active.ddlLoaded = true
  } catch (err) {
    fail(err, '读取 DDL 失败')
  } finally {
    active.ddlLoading = false
  }
}

function applyRows(data) {
  active.rowsColumns = Array.isArray(data.columns) ? data.columns : []
  active.rows = Array.isArray(data.rows) ? data.rows : []
  active.hasMore = data.hasMore === true
}

async function loadRows(offset) {
  if (!active.table || active.loading) return
  active.loading = true
  try {
    const data = await call('rows', {
      config: connection,
      database: active.database,
      table: active.table,
      limit: pageSize.value,
      offset: Math.max(0, offset),
    })
    active.offset = Math.max(0, offset)
    applyRows(data)
  } catch (err) {
    fail(err, '读取数据失败')
  } finally {
    active.loading = false
  }
}

function cellText(value) {
  if (value === null) return 'NULL'
  return typeof value === 'string' ? value : String(value)
}
</script>

<style scoped>
.db-pane {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.78rem;
}
.db-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  flex-wrap: wrap;
}
.db-conn { color: rgb(var(--v-theme-on-surface)); }
.db-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding-top: 4px;
}
.db-form > :first-child,
.db-form > :last-child { grid-column: 1 / -1; }
.db-body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
.db-tree {
  flex: 0 0 240px;
  min-height: 0;
  overflow: auto;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.db-list { padding: 0; }
.db-tree-state { padding: 2px 6px; }
.db-tree :deep(.empty-state) { padding: 12px 8px; }
.db-table-item { padding-left: 20px; }
.db-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.db-offset,
.db-dim { color: rgb(var(--v-theme-on-surface-variant)); }
.db-spacer { flex: 1 1 auto; }
.db-tabs {
  flex: 0 0 auto;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.db-panel {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.db-data { flex-direction: column; }
.db-recent { margin: -4px 0 8px; }
.db-recent-title { padding: 0 4px 2px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 0.72rem; }
.db-recent-list { max-height: 180px; overflow: auto; padding: 0; }
.db-recent-sub { font-size: 0.7rem; }
.db-recent-sep { margin-top: 6px; }
.db-size { display: flex; align-items: center; flex: 0 0 auto; }
.db-size-input { width: 64px; flex: 0 0 auto; }
.db-size-input :deep(input) { appearance: textfield; -moz-appearance: textfield; text-align: center; }
.db-size-input :deep(input::-webkit-outer-spin-button), .db-size-input :deep(input::-webkit-inner-spin-button) { appearance: none; margin: 0; }
.db-foot :deep(.v-btn) { height: 40px; }
.db-unit { color: rgb(var(--v-theme-on-surface-variant)); font-size: 0.8rem; white-space: nowrap; }
.db-foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding: 2px 10px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.db-scroll {
  flex: 1 1 0%;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  overflow: auto;
}
.db-ddl {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  font-size: 0.72rem;
  white-space: pre;
}
.db-columns :deep(td),
.db-columns :deep(th),
.db-rows :deep(td),
.db-rows :deep(th) {
  max-width: 320px;
  padding: 3px 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
.db-columns :deep(.db-col-name) { font-weight: 600; }
.db-rows :deep(thead th) {
  position: sticky;
  top: 0;
  background: rgb(var(--v-theme-surface));
  font-weight: 600;
}
.db-rows :deep(td.null) {
  color: rgb(var(--v-theme-on-surface-variant));
  font-style: italic;
}
</style>
