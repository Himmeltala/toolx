<!--
 * @Author: Himmeltala
 * @Date: 2026-11-21 17:30:21
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-14 00:00:00
 * @FilePath: \llmx\web\src\views\budget\index.vue
 * @Description: 
-->

<script setup>
import { computed, onMounted, ref } from 'vue'
import {
  alerts,
  budgets,
  loadBudgets,
  refreshSpend,
  saveBudgets,
  spend,
  toneOf,
} from '../../composables/useBudgets.js'
import { fmtMoney } from '../usage/lib/format'
import { warningTone } from '../../composables/useWarnings.js'
import { toast } from '../../composables/notice'

const loading = ref(false)
const saving = ref(false)
const draft = ref({ daily: 0, weekly: 0, monthly: 0, items: [] })

const KIND_ITEMS = [
  { value: 'model', title: '模型' },
  { value: 'project', title: '项目' },
  { value: 'api', title: 'API' },
]

function cloneBudgets() {
  return {
    daily: Number(budgets.value.daily) || 0,
    weekly: Number(budgets.value.weekly) || 0,
    monthly: Number(budgets.value.monthly) || 0,
    items: (budgets.value.items || []).map((item) => ({ ...item })),
  }
}

async function refresh() {
  loading.value = true
  try {
    await refreshSpend()
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  try {
    await loadBudgets()
    // 加载预算时会顺带取一次日报；上一次失败时这里再补一次。
    if (!spend.value.loaded) await refreshSpend()
  } catch (err) {
    toast(err.message, 'error')
  }
  draft.value = cloneBudgets()
})

const totals = computed(() => ({
  daily: Number(spend.value.daily) || 0,
  weekly: Number(spend.value.weekly) || 0,
  monthly: Number(spend.value.monthly) || 0,
}))

const totalRows = computed(() => [
  { key: 'daily', name: '每日', spent: totals.value.daily, limit: Number(draft.value.daily) || 0 },
  { key: 'weekly', name: '每周', spent: totals.value.weekly, limit: Number(draft.value.weekly) || 0 },
  { key: 'monthly', name: '每月', spent: totals.value.monthly, limit: Number(draft.value.monthly) || 0 },
])

function itemSpend(item) {
  return Number(spend.value.items?.[item.kind]?.[item.name]) || 0
}

const nameOptions = computed(() => {
  const items = spend.value.items || {}
  return {
    model: Object.keys(items.model || {}).sort(),
    project: Object.keys(items.project || {}).sort(),
    api: Object.keys(items.api || {}).sort(),
  }
})

function addItem() {
  draft.value.items.push({ kind: 'model', name: '', limit: 0 })
}

function removeItem(index) {
  draft.value.items.splice(index, 1)
}

async function save() {
  saving.value = true
  try {
    await saveBudgets({
      daily: Math.max(0, Number(draft.value.daily) || 0),
      weekly: Math.max(0, Number(draft.value.weekly) || 0),
      monthly: Math.max(0, Number(draft.value.monthly) || 0),
      items: draft.value.items
        .map((item) => ({
          kind: item.kind,
          name: String(item.name || '').trim(),
          limit: Math.max(0, Number(item.limit) || 0),
        }))
        .filter((item) => item.name && item.limit > 0),
    })
    toast('预算已保存', 'primary')
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    saving.value = false
  }
}

function tone(spent, limit) {
  return toneOf(spent, limit)
}
</script>

<template>
  <v-container fluid class="px-0 pt-2 pb-0 page">
    <div v-if="alerts.length" class="alerts">
      <v-alert
        v-for="item in alerts"
        :key="item.text"
        :type="warningTone([item])"
        variant="tonal"
        density="compact"
      >
        {{ item.text }}
      </v-alert>
    </div>

    <v-form @submit.prevent="save">
      <section class="block">
        <header class="block-head">总预算</header>
        <div class="block-body">
          <div class="totals">
            <v-text-field
              v-model.number="draft.daily"
              type="number"
              min="0"
              label="每日上限"
              prefix="¥"
              density="compact"
              variant="outlined"
            />
            <v-text-field
              v-model.number="draft.weekly"
              type="number"
              min="0"
              label="每周上限"
              prefix="¥"
              density="compact"
              variant="outlined"
            />
            <v-text-field
              v-model.number="draft.monthly"
              type="number"
              min="0"
              label="每月上限"
              prefix="¥"
              density="compact"
              variant="outlined"
            />
          </div>
          <v-table density="compact" class="table">
            <thead>
              <tr>
                <th>周期</th>
                <th class="num">已花</th>
                <th class="num">上限</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in totalRows" :key="item.key">
                <td>{{ item.name }}</td>
                <td class="num">¥{{ fmtMoney(item.spent) }}</td>
                <td class="num">{{ item.limit ? `¥${fmtMoney(item.limit)}` : '不设' }}</td>
                <td :class="tone(item.spent, item.limit)">
                  {{ item.limit ? `${((item.spent / item.limit) * 100).toFixed(1)}%` : '-' }}
                </td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>

      <section class="block">
        <header class="block-head items-head">
          分项预算
          <v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="addItem">添加</v-btn>
        </header>
        <div class="block-body">
          <p class="hint">按模型、项目或 API 各设一个月度上限。</p>
          <div v-if="!draft.items.length" class="hint">还没有分项预算。</div>
          <div v-for="(item, index) in draft.items" :key="index" class="item-row">
            <v-select
              v-model="item.kind"
              :items="KIND_ITEMS"
              item-title="title"
              item-value="value"
              density="compact"
              variant="outlined"
              hide-details
              class="kind"
            />
            <v-combobox
              v-model="item.name"
              :items="nameOptions[item.kind] || []"
              label="名称"
              density="compact"
              variant="outlined"
              hide-details
              class="name"
            />
            <v-text-field
              v-model.number="item.limit"
              type="number"
              min="0"
              label="月度上限"
              prefix="¥"
              density="compact"
              variant="outlined"
              hide-details
              class="limit"
            />
            <span class="spent" :class="tone(itemSpend(item), Number(item.limit) || 0)">
              ¥{{ fmtMoney(itemSpend(item)) }}
            </span>
            <v-btn icon="mdi-delete-outline" size="small" variant="text" @click="removeItem(index)" />
          </div>
        </div>
      </section>

      <div class="actions">
        <v-btn
          type="submit"
          color="primary"
          variant="flat"
          :loading="saving"
        >
          保存
        </v-btn>
        <v-btn variant="text" :loading="loading" @click="refresh()">刷新花费</v-btn>
      </div>
    </v-form>
  </v-container>
</template>

<style scoped>
.page {
  height: calc(100vh - var(--v-layout-top));
  overflow: auto;
}

.alerts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0.6rem 0.75rem 0;
}

/* 分节不用卡片：节头一行加底边线，节内内容自己带内边距，节与节之间一条线收口。 */
.block {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.block-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem 0.5rem;
  font-size: 0.95rem;
  font-weight: 600;
}

.block-body {
  padding: 0.5rem 0.75rem 0.75rem;
}

.totals {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
  margin-bottom: 8px;
}

.items-head {
  justify-content: space-between;
}

.item-row {
  display: grid;
  grid-template-columns: 100px minmax(160px, 1fr) 150px 110px 40px;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.spent {
  text-align: right;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}
.spent.warn {
  color: rgb(var(--v-theme-peak));
}
.spent.bad {
  color: rgb(var(--v-theme-error));
}
.actions {
  display: flex;
  gap: 8px;
  padding: 0.6rem 0.75rem;
}
.hint {
  margin: 0 0 8px;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.8rem;
}
.hint.bad {
  color: rgb(var(--v-theme-error));
}
.hint.good {
  color: rgb(var(--v-theme-success));
}
.num {
  font-variant-numeric: tabular-nums;
}
.table {
  background: transparent;
}

.table :deep(.v-table__wrapper > table) {
  width: 100%;
}
</style>
