<!--
 * @Author: Himmeltala
 * @Date: 2026-11-21 17:30:21
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\data\index.vue
 * @Description: 
-->

<script setup>
import { computed, onMounted, ref } from 'vue'
import { formatBytes, formatDateTime, formatNumber, formatTimestamp } from '@toolx/web-shared/format'
import { get, post } from '../../composables/useApi'
import { toast } from '../../composables/notice'
import BrandIcon from '../../components/BrandIcon.vue'
import { SOURCE_LIST } from '../usage/lib/format'

const status = ref(null)
const busy = ref(false)

const sourceOf = (key) => SOURCE_LIST.find((item) => item.key === key)
const sourceName = (key) => sourceOf(key)?.name || key

async function load() {
  try {
    status.value = await get('/store')
  } catch (err) {
    toast(err.message, 'error')
  }
}

// 补录：把源数据里还没入账的请求写进账本，已有的不会重复。
async function backfill() {
  busy.value = true
  try {
    const body = await post('/store', { action: 'import' })
    toast(`补录完成：现扫 ${body.records} 条，新增 ${body.added} 行`, 'primary')
    await load()
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    busy.value = false
  }
}

onMounted(load)

const warnings = computed(() => {
  const out = []
  if (!status.value) return out
  if (!status.value.enabled) out.push('配置里 store.enabled 为 false，账本没有启用。')
  if (status.value.unpriced_models?.length) {
    out.push(`有 ${status.value.unpriced_models.length} 个模型没配价格：${status.value.unpriced_models.join('、')}`)
  }
  const stale = (status.value.sources || []).filter((item) => {
    if (!item.seen_at) return true
    return Date.now() / 1000 - Number(item.seen_at) > 7 * 86400
  })
  if (stale.length) out.push(`超过 7 天没采集到新记录的来源：${stale.map((item) => item.source).join('、')}`)
  if (!status.value.requests) out.push('账本还是空的，先补录一次。')
  return out
})
</script>

<template>
  <v-container fluid class="px-0 pt-2 pb-0 page">
    <template v-if="status">
      <section class="block">
        <header class="block-head">
          账本
          <v-spacer />
          <v-btn
            size="small"
            variant="text"
            prepend-icon="mdi-database-import-outline"
            title="把源数据里还没入账的请求补进来，已有的不会重复"
            :loading="busy"
            @click="backfill"
          >
            补录
          </v-btn>
        </header>
        <div class="block-body grid">
          <div class="wide"><span class="label">位置</span><span class="value mono">{{ status.path }}</span></div>
          <div><span class="label">大小</span><span class="value">{{ formatBytes(status.size || 0) }}</span></div>
          <div><span class="label">请求</span><span class="value">{{ formatNumber(status.requests) }}</span></div>
          <div><span class="label">会话</span><span class="value">{{ formatNumber(status.sessions) }}</span></div>
          <div>
            <span class="label">最近采集</span>
            <span class="value">{{ formatTimestamp(status.seen_at, { fallback: '还没有采集记录' }) }}</span>
          </div>
          <div class="wide">
            <span class="label">数据范围</span>
            <span class="value">
              {{ formatDateTime(status.first_at, true) || '-' }} 至
              {{ formatDateTime(status.last_at, true) || '-' }}
            </span>
          </div>
        </div>
      </section>

      <section v-if="warnings.length" class="block">
        <header class="block-head">数据健康</header>
        <div class="block-body">
          <p v-for="item in warnings" :key="item" class="hint bad">{{ item }}</p>
        </div>
      </section>

      <section class="block">
        <header class="block-head">各来源</header>
        <v-table density="compact">
          <thead>
            <tr>
              <th>来源</th>
              <th class="num">请求</th>
              <th class="num">会话</th>
              <th>最近采集</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in status.sources || []" :key="item.source">
              <td>
                <span class="source">
                  <span class="mark" :title="sourceName(item.source)">
                    <BrandIcon :name="item.source" :size="13" />
                  </span>
                  {{ sourceName(item.source) }}
                </span>
              </td>
              <td class="num">{{ formatNumber(item.requests) }}</td>
              <td class="num">{{ formatNumber(item.sessions) }}</td>
              <td>{{ formatTimestamp(item.seen_at, { fallback: '还没有采集记录' }) }}</td>
            </tr>
          </tbody>
        </v-table>
      </section>
    </template>
  </v-container>
</template>

<style scoped>
.page {
  height: calc(100vh - var(--v-layout-top));
  overflow: auto;
}

/* 分节不用卡片：节头一行加内边距，节与节之间一条底边线划分。 */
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
  padding: 0.25rem 0.75rem 0.75rem;
}

.source {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}
.mark {
  display: inline-grid;
  place-items: center;
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 0.3rem;
  background: rgb(var(--v-theme-surface-variant));
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.68rem;
  font-weight: 700;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px 24px;
}
.grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.grid > .wide {
  grid-column: 1 / -1;
}
.label {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.74rem;
}
.value {
  font-size: 0.84rem;
  line-height: 1.45;
  word-break: break-word;
}
.mono {
  font-family: 'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC',
    'Microsoft YaHei', sans-serif;
  word-break: break-all;
}
.hint {
  margin: 0 0 4px;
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
</style>
