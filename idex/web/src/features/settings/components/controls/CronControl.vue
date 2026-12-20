<!--
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \idex\web\src\features\settings\components\controls\CronControl.vue
 * @Description: Cron 周期控件：友好周期选项生成 5 段 Cron 表达式，也可直接编辑表达式。
-->
<template>
  <div class="cron">
    <div class="row">
      <v-select
        v-model="state.mode"
        :items="CRON_MODES"
        item-title="title"
        item-value="value"
        density="compact"
        variant="outlined"
        hide-details
        class="mode"
      />
      <template v-if="state.mode === 'minutes'">
        <span class="word">每</span>
        <v-text-field
          v-model.number="state.interval"
          type="number"
          min="1"
          max="59"
          density="compact"
          variant="outlined"
          hide-details
          class="num"
        />
        <span class="word">分钟</span>
      </template>
      <template v-else-if="state.mode === 'hourly'">
        <span class="word">每小时第</span>
        <v-text-field
          v-model.number="state.minute"
          type="number"
          min="0"
          max="59"
          density="compact"
          variant="outlined"
          hide-details
          class="num"
        />
        <span class="word">分钟</span>
      </template>
      <template v-else-if="state.mode === 'daily'">
        <span class="word">每天</span>
        <CronTimeField v-model="time" />
      </template>
      <template v-else-if="state.mode === 'weekly'">
        <span class="word">每周</span>
        <v-btn-toggle
          v-model="state.days"
          multiple
          divided
          density="compact"
          variant="outlined"
          class="days"
        >
          <v-btn
            v-for="day in DAYS"
            :key="day.value"
            :value="day.value"
            size="x-small"
            class="day"
          >
            {{ day.label }}
          </v-btn>
        </v-btn-toggle>
        <CronTimeField v-model="time" />
      </template>
      <template v-else-if="state.mode === 'monthly'">
        <span class="word">每月</span>
        <v-text-field
          v-model.number="state.dayOfMonth"
          type="number"
          min="1"
          max="31"
          density="compact"
          variant="outlined"
          hide-details
          class="num"
        />
        <span class="word">日</span>
        <CronTimeField v-model="time" />
      </template>
      <v-text-field
        v-else
        v-model="state.custom"
        placeholder="分 时 日 月 周"
        density="compact"
        variant="outlined"
        hide-details
        spellcheck="false"
        class="custom mono"
      />
    </div>
    <p v-if="expression.error" class="err">{{ expression.error }}</p>
  </div>
</template>

<script setup>
import { computed, reactive, watch } from 'vue'
import { useSettingsStore } from '../../../../stores/settings'
import { CRON_MODES, buildCron, parseCronValue } from '../../lib/cronBuilder'
import CronTimeField from './CronTimeField.vue'

const props = defineProps({
  item: { type: Object, required: true },
})

const settings = useSettingsStore()
const DAYS = [
  { value: 1, label: '一' },
  { value: 2, label: '二' },
  { value: 3, label: '三' },
  { value: 4, label: '四' },
  { value: 5, label: '五' },
  { value: 6, label: '六' },
  { value: 0, label: '日' },
]

const state = reactive({
  mode: 'custom',
  interval: 30,
  minute: 0,
  hour: 9,
  days: [1],
  dayOfMonth: 1,
  custom: '',
})

function assign(next) {
  state.mode = next.mode
  state.interval = next.interval
  state.minute = next.minute
  state.hour = next.hour
  state.days = [...next.days]
  state.dayOfMonth = next.dayOfMonth
  state.custom = next.custom
}

assign(parseCronValue(settings.get(props.item.key)))

watch(
  () => settings.get(props.item.key),
  (value) => {
    const current = buildCron(state).value
    if (String(value ?? '').trim() === current) return
    assign(parseCronValue(value))
  },
)

const expression = computed(() => buildCron(state))

watch(expression, (result) => {
  if (!result.valid) return
  if (settings.get(props.item.key) === result.value) return
  settings.set(props.item.key, result.value)
})

const pad = (value) => String(value).padStart(2, '0')

const time = computed({
  get: () => `${pad(Number(state.hour) || 0)}:${pad(Number(state.minute) || 0)}`,
  set: (text) => {
    const match = /^(\d{1,2}):(\d{1,2})/.exec(String(text || ''))
    if (!match) return
    const hour = Number(match[1])
    const minute = Number(match[2])
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return
    state.hour = hour
    state.minute = minute
  },
})
</script>

<style scoped>
.cron {
  width: 100%;
  padding-right: 8px;
}
.row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.mode {
  flex: 0 0 auto;
  width: 156px;
}
.num {
  flex: 0 0 auto;
  width: 86px;
}
.custom {
  flex: 1 1 240px;
  min-width: 200px;
  max-width: 360px;
}
.word {
  font-size: 0.8rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.days {
  flex: 0 0 auto;
}
.day {
  min-width: 28px;
  padding: 0 6px;
}
.err {
  margin: 6px 0 0;
  font-size: 0.74rem;
  color: rgb(var(--v-theme-error));
}
.mono {
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
}
</style>
