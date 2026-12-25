<!--
 * @Author: Himmeltala
 * @Date: 2026-11-21 01:32:50
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\usage\components\CostCalendar.vue
 * @Description: 
-->

<script setup>
import { computed, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { HeatmapChart } from 'echarts/charts'
import { CalendarComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useTheme } from 'vuetify'
import { fmtMoney, fmtTokens } from '../lib/format'
import { CHART_FONT, chartTitle, fadeColor } from '../lib/chartUtils'
import { useChart } from '../composables/useChart'

echarts.use([HeatmapChart, CalendarComponent, TooltipComponent, VisualMapComponent, CanvasRenderer])

const props = defineProps({
  // 按天报表的行：date 是 YYYY-MM-DD，cost 是当天费用，total_tokens 是当天 token。
  rows: { type: Array, default: () => [] },
  title: { type: String, default: '每日费用日历（元）' },
  height: { type: Number, default: 240 },
  // 格子口径：cost 画费用，tokens 画 token 消耗。
  metric: { type: String, default: 'cost' },
})

const box = ref(null)

const theme = useTheme()
const colors = computed(() => theme.current.value.colors)
const dark = computed(() => theme.current.value.dark)

// 同一天可能有多行（不同来源），先按日期合计。
// 费用口径跳过未计价的行，整天都没有计价费用就不出格子，留缺口而不是涂成 0，
// 免得和真正零花费的一天分不开；token 口径不受影响。
const daily = computed(() => {
  const isCost = props.metric !== 'tokens'
  const field = isCost ? 'cost' : 'total_tokens'
  const sums = new Map()
  const all = new Set()
  for (const row of props.rows) {
    const date = String(row.date || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    all.add(date)
    if (isCost && row.cost == null) continue
    sums.set(date, (sums.get(date) || 0) + (Number(row[field]) || 0))
  }
  const dates = [...all].sort()
  const days = [...sums.keys()]
  return {
    dates,
    data: days.map((date) => [date, Number((sums.get(date) || 0).toFixed(6))]),
    max: Math.max(1, ...days.map((date) => sums.get(date) || 0)),
  }
})

function option() {
  const skin = colors.value
  const night = dark.value
  const text = skin['on-surface-variant']
  const line = night ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)'
  const { dates, data, max } = daily.value
  const range = dates.length ? [dates[0], dates[dates.length - 1]] : undefined
  return {
    animationDuration: 240,
    textStyle: { fontFamily: CHART_FONT },
    title: chartTitle(props.title, skin),
    tooltip: {
      trigger: 'item',
      backgroundColor: skin.surface,
      borderColor: line,
      textStyle: { color: skin['on-surface'], fontFamily: CHART_FONT },
      formatter: (item) => {
        const [date, value] = item.value || []
        const text = props.metric === 'tokens' ? `${fmtTokens(value)} token` : `¥${fmtMoney(value)}`
        return `${date}<br/>${item.marker}${text}`
      },
    },
    visualMap: {
      min: 0,
      max,
      calculable: true,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 10,
      itemHeight: 70,
      textStyle: { color: text, fontSize: 11, fontFamily: CHART_FONT },
      inRange: {
        color: [fadeColor(skin.primary, 0.08), fadeColor(skin.primary, 0.4), skin.primary],
      },
    },
    calendar: {
      range,
      top: 52,
      left: 40,
      right: 16,
      bottom: 40,
      cellSize: ['auto', 14],
      splitLine: { lineStyle: { color: line } },
      itemStyle: { color: 'transparent', borderColor: line, borderWidth: 1 },
      dayLabel: { color: text, fontSize: 11, fontFamily: CHART_FONT, firstDay: 1 },
      monthLabel: { color: text, fontSize: 11, fontFamily: CHART_FONT },
      yearLabel: { show: false },
    },
    series: [
      {
        type: 'heatmap',
        coordinateSystem: 'calendar',
        data,
        itemStyle: { borderRadius: 2 },
      },
    ],
  }
}

const { render } = useChart(box, (chart) => chart.setOption(option(), true))

watch(() => [props.rows, props.metric, theme.current.value], render, { deep: true })
</script>

<template>
  <div ref="box" class="calendar" :style="{ height: `${height}px` }"></div>
</template>
