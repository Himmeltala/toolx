<!--
 * @Author: Himmeltala
 * @Date: 2026-11-11 14:18:02
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\usage\components\SummaryCards.vue
 * @Description: 
-->

<script setup>
import { computed, ref } from 'vue'
import { data, dataQuery } from '../composables/useUsage'
import { previous, previousQuery } from '../composables/useCompare'
import { fmtMoney, fmtNum, fmtTokens } from '../lib/format'
import MetricsDialog from './MetricsDialog.vue'

const details = ref(false)

// 只有属于当前这组筛选条件的对比数据才拿来写第二行。
const before = computed(() => (previousQuery.value === dataQuery.value ? previous.value : null))

// 计价请求数：剔除没有价格的请求。
function pricedOf(payload) {
  return (payload?.rows || []).reduce(
    (sum, row) => sum + Math.max(0, (Number(row.requests) || 0) - (Number(row.unpriced) || 0)),
    0,
  )
}

// 平均每请求费用：没有价格或没有计价请求时留空。
function averageOf(payload) {
  const cost = payload?.totals?.cost
  const priced = pricedOf(payload)
  return cost == null || !priced ? null : Number(cost) / priced
}

function rate(now, old) {
  // 任一侧没有数就没有可比性；null 不能当成 0 参与比较。
  if (now == null || old == null) return null
  const value = Number(now)
  const previousValue = Number(old)
  if (!Number.isFinite(value) || !Number.isFinite(previousValue) || previousValue === 0) return null
  return ((value - previousValue) / previousValue) * 100
}

function deltaText(percent) {
  if (percent == null) return '没有可比数据'
  if (Math.abs(percent) < 0.05) return '与上一周期持平'
  return `较上一周期${percent > 0 ? '增加' : '减少'} ${Math.abs(percent).toFixed(1)}%`
}

// 相对上一等长周期的变化：红涨绿跌，持平不上色。
function compareRate(now, old) {
  if (!before.value) return {}
  const percent = rate(now, old)
  return {
    detail: deltaText(percent),
    tone: percent == null ? '' : percent > 0 ? 'bad' : percent < 0 ? 'good' : '',
  }
}

// 卡片只留最常看的数，其余指标与各项平均收进详情弹窗；对比写在各卡下面。
const items = computed(() => {
  const totals = data.value?.totals || {}
  const oldTotals = before.value?.totals || {}
  const average = averageOf(data.value)
  const oldAverage = averageOf(before.value)
  const hit = totals.cache_hit == null ? null : Number(totals.cache_hit) * 100
  const oldHit = oldTotals.cache_hit == null ? null : Number(oldTotals.cache_hit) * 100
  const hitDelta = hit == null || oldHit == null ? null : hit - oldHit
  return [
    {
      title: '请求',
      value: fmtNum(totals.requests),
      icon: 'mdi-counter',
      ...compareRate(totals.requests, oldTotals.requests),
    },
    {
      title: '总 token',
      value: fmtTokens(totals.total_tokens),
      icon: 'mdi-vector-triangle',
      ...compareRate(totals.total_tokens, oldTotals.total_tokens),
    },
    {
      title: '平均每请求费用',
      value: average == null ? '--' : `¥${fmtMoney(average)}`,
      icon: 'mdi-scale-balance',
      ...compareRate(average, oldAverage),
    },
    {
      title: '合计',
      // 全部未计价时合计为空，写 -- 与表格、命令行一致，不兜成 ¥0.00。
      value: totals.cost == null ? '--' : `¥${fmtMoney(totals.cost)}`,
      icon: 'mdi-sigma',
      ...compareRate(totals.cost, oldTotals.cost),
    },
    {
      title: '缓存命中',
      value: hit == null ? '--' : `${hit.toFixed(1)}%`,
      icon: 'mdi-cached',
      detail: !before.value
        ? ''
        : hitDelta == null
          ? '没有可比数据'
          : `${hitDelta >= 0 ? '提高' : '降低'} ${Math.abs(hitDelta).toFixed(1)} 个百分点`,
      tone: hitDelta == null ? '' : hitDelta > 0 ? 'bad' : hitDelta < 0 ? 'good' : '',
    },
  ]
})
</script>

<template>
  <div class="summary">
    <div class="strip">
      <div v-for="item in items" :key="item.title" class="cell">
        <div class="label">
          <v-icon :icon="item.icon" size="15" color="on-surface-variant" />
          {{ item.title }}
        </div>
        <div class="number">{{ item.value }}</div>
        <span class="detail" :class="item.tone">{{ item.detail }}</span>
      </div>
      <div
        class="cell more"
        role="button"
        tabindex="0"
        @click="details = true"
        @keydown.enter="details = true"
        @keydown.space.prevent="details = true"
      >
        <div class="label">
          <v-icon icon="mdi-chart-box-outline" size="15" color="on-surface-variant" />
          更多指标
        </div>
        <div class="number">查看详情</div>
      </div>
    </div>
    <MetricsDialog v-model="details" />
  </div>
</template>

<style scoped>
/* 指标条：一格一个数，格与格之间竖线，整条底下一个横线收边。 */
.strip {
  display: flex;
  flex-wrap: wrap;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.cell {
  flex: 1 1 0;
  min-width: 10.5rem;
  padding: 0.5rem 0.75rem;
  border-left: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.cell:first-child {
  border-left: 0;
}

.label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.74rem;
  color: rgb(var(--v-theme-on-surface-variant));
}

.number {
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
  font-size: 1.3rem;
  font-weight: 600;
  line-height: 1.3;
}

.detail {
  display: block;
  min-height: 1.2em;
  font-size: 0.72rem;
  line-height: 1.2;
  opacity: 0.75;
}

.detail.bad {
  color: rgb(var(--v-theme-error));
  opacity: 1;
}

.detail.good {
  color: rgb(var(--v-theme-success));
  opacity: 1;
}

.more {
  cursor: pointer;
  transition: background-color 0.15s;
}

.more:hover {
  background: rgb(var(--v-theme-surface-variant));
}
</style>
