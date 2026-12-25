<!--
 * @Author: Himmeltala
 * @Date: 2026-12-03 14:20:50
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\shared\widgets\SessionBrowser.vue
 * @Description: 
-->

<template>
  <div class="sessions">
    <div class="panel">
      <div class="bar">
        <v-text-field
          v-model="search"
          density="compact"
          variant="solo-filled"
          rounded="lg"
          flat
          hide-details
          :placeholder="searchLabel"
          class="search"
          @keydown.esc="search = ''"
        />
        <v-btn
          icon="mdi-refresh"
          size="small"
          variant="text"
          :loading="busy"
          title="刷新"
          aria-label="刷新"
          class="head-btn"
          @click="refresh"
        />
        <v-btn
          icon="mdi-trash-can-outline"
          size="small"
          variant="text"
          title="回收站"
          aria-label="回收站"
          class="head-btn"
          @click="garbageOpen = true"
        />
        <v-btn
          icon="mdi-delete-sweep-outline"
          size="small"
          variant="text"
          color="error"
          :disabled="!selectedIds.length || !sessions.writable"
          title="移进回收目录"
          aria-label="移进回收目录"
          class="head-btn"
          @click="deleteOpen = true"
        />
      </div>

      <div class="table">
        <v-data-table
          v-model="selected"
          :headers="headers"
          :items="rows"
          item-value="id"
          show-select
          density="compact"
          fixed-header
          :loading="!sessions.loaded"
          :items-per-page="50"
          :no-data-text="noDataText"
        >
          <template v-for="key in cellKeys" :key="key" #[`item.${key}`]="{ item }">
            <slot :name="`item.${key}`" :item="item">{{ item[key] }}</slot>
          </template>
        </v-data-table>
      </div>
    </div>

    <SessionsGarbageDialog
      v-model="garbageOpen"
      :load="sessions.garbageList"
      :restore="sessions.restore"
      :purge="sessions.purge"
    />

    <SessionsDeleteDialog
      v-model="deleteOpen"
      :rows="selectedRows"
      :garbage="sessions.garbage"
      :note="note"
      :submit="remove"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, useSlots, watch } from 'vue'
import { toast } from '../../../../composables/notice'
import SessionsDeleteDialog from '../modals/SessionsDeleteDialog.vue'
import SessionsGarbageDialog from '../modals/SessionsGarbageDialog.vue'

// 各工具的会话列表只差列、额外筛选与单元格；搜索、选择、回收站与移走在这里统一。
const props = defineProps({
  sessions: { type: Object, required: true },
  headers: { type: Array, required: true },
  decorate: { type: Function, default: null },
  note: { type: String, default: '' },
  noDataText: { type: String, default: '还没有会话' },
  searchLabel: { type: String, default: '搜索会话或项目' },
  unit: { type: String, default: '个文件' },
})

const slots = useSlots()
const search = ref('')
const selected = ref([])
const notice = ref('')
const busy = ref(false)
const deleteOpen = ref(false)
const garbageOpen = ref(false)

watch(notice, (text) => text && toast(text, 'success'))
watch(
  () => props.sessions.error,
  (text) => {
    if (text) toast(text, 'error')
  }
)

const cellKeys = computed(() =>
  props.headers.map((item) => item.key).filter((key) => slots[`item.${key}`])
)

const rows = computed(() => {
  const text = search.value.trim().toLowerCase()
  return props.sessions.items
    .filter((row) => {
      if (!text) return true
      return (
        row.id.toLowerCase().includes(text) ||
        String(row.project || '').toLowerCase().includes(text)
      )
    })
    .map((row) => (props.decorate ? props.decorate(row) : row))
})

// 不同 Vuetify 版本的 v-model 可能给 id 也可能给整行，这里统一取 id。
const selectedIds = computed(() =>
  selected.value.map((item) => (typeof item === 'string' ? item : item.id))
)

const selectedRows = computed(() =>
  props.sessions.items.filter((row) => selectedIds.value.includes(row.id))
)

async function refresh() {
  busy.value = true
  try {
    await props.sessions.refresh()
  } finally {
    busy.value = false
  }
}

async function remove(ids) {
  const data = await props.sessions.trash(ids ?? selectedIds.value)
  selected.value = []
  notice.value = `已移走 ${data.moved} ${props.unit}到 ${data.garbage}`
  return data
}

onMounted(refresh)
</script>

<style scoped>
.sessions {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding-bottom: 0.4rem;
  /* 工具条与表格之间一条线，跟配置档、记忆页同一口径。 */
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.search {
  flex: 1 1 12rem;
  min-width: 0;
}

.head-btn {
  flex: 0 0 auto;
  opacity: 0.86;
}

.head-btn:hover {
  opacity: 1;
}

.table {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-top: 0.4rem;
}

.panel {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 0.5rem;
}

.table :deep(.v-data-table) {
  flex: 1 1 auto;
  min-height: 0;
}

</style>
