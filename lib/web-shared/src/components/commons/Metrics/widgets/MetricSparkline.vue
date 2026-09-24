<!--
 * @Author: Himmeltala
 * @Date: 2026-11-13 23:44:05
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\src\components\commons\Metrics\widgets\MetricSparkline.vue
 * @Description: 
-->

<template>
  <div class="metric-cell" :title="title">
    <div class="line">
      <span class="name">{{ name }}</span>
      <span class="value" :class="{ hot: isHot }">{{ text }}</span>
    </div>
    <div ref="boxRef" class="chart" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { init, use } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { formatBytes, formatClock } from '../../../../utils/commons/format.js'
import { METRIC_COLORS } from '../palette.js'

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  name: { type: String, required: true },
  title: { type: String, default: '' },
  value: { type: Number, default: null },
  time: { type: Number, default: null },
  color: { type: String, default: 'cpu' },
  hot: { type: Number, default: 85 },
  // percent 显示百分比；speed 把数值当成字节/秒。
  unit: { type: String, default: 'percent' },
  // 速度没有固定上限，纵轴跟着最近的点走。
  autoMax: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
  points: { type: Number, default: 60 },
})

const boxRef = ref(null)
const now = ref(null)
const text = ref('--')
const data = []
const labels = []
let chart = null
let observer = null
let resizeFrame = 0

const isHot = computed(
  () => props.unit === 'percent' && now.value !== null && now.value >= props.hot,
)

const BYTE_UNITS = { units: ['B', 'KB', 'MB', 'GB'], precision: [0, 1, 2, 2] }

function textOf(value) {
  if (props.unit === 'speed') return `${formatBytes(value, BYTE_UNITS)}/s`
  return `${Math.round(value)}%`
}

function palette() {
  return METRIC_COLORS[props.dark ? 'dark' : 'light']
}

function option() {
  const p = palette()
  // color 可以是调色板里的键，也可以直接给一个 CSS 颜色。
  const color = p[props.color] || props.color || p.cpu
  return {
    animation: false,
    grid: { left: 1, right: 1, top: 3, bottom: 1 },
    xAxis: { type: 'category', show: false, boundaryGap: false, data: labels.slice() },
    yAxis: {
      type: 'value',
      show: false,
      min: 0,
      max: props.autoMax ? (range) => Math.max(range.max, 1) : 100,
    },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: p.tip,
      borderWidth: 0,
      padding: [4, 8],
      textStyle: { color: p.tipText, fontSize: 12, fontFamily: 'Roboto, sans-serif' },
      formatter: (ps) => `${props.name} ${ps[0].axisValue}　${textOf(ps[0].value)}`,
    },
    series: [
      {
        type: 'line',
        data: data.slice(),
        showSymbol: false,
        smooth: 0.25,
        lineStyle: { width: 1.5, color },
        areaStyle: { opacity: 0.16, color },
      },
    ],
  }
}

// 头部在窄屏下整块隐藏，隐藏时容器宽度为 0，等它露出来再初始化。
function build() {
  const el = boxRef.value
  if (!el || !el.clientWidth) return
  if (chart) chart.dispose()
  chart = init(el, null, { renderer: 'canvas' })
  chart.setOption(option())
}

watch(
  () => [props.time, props.value],
  ([time, value]) => {
    if (!time) return
    if (typeof value !== 'number') {
      now.value = null
      text.value = '--'
      return
    }
    now.value = value
    text.value = textOf(value)
    data.push(value)
    labels.push(formatClock(time, { fallback: '' }))
    if (data.length > props.points) {
      data.shift()
      labels.shift()
    }
    if (chart) {
      chart.setOption({
        xAxis: { data: labels.slice() },
        series: [{ data: data.slice() }],
      })
    }
  },
  { immediate: true },
)

onMounted(() => {
  // 图表初始化与 resize 都会改画布尺寸，放到下一帧做，避免同一帧重复通知。
  observer = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(() => {
      const el = boxRef.value
      if (!el || !el.clientWidth) return
      if (chart) chart.resize()
      else build()
    })
  })
  if (boxRef.value) observer.observe(boxRef.value)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(resizeFrame)
  if (observer) observer.disconnect()
  if (chart) chart.dispose()
})

// 深浅色切换：整份配置重画，线条与提示框跟着换色。
watch(
  () => props.dark,
  () => {
    if (chart) chart.setOption(option(), true)
  },
)
</script>

<style scoped src="./MetricSparkline.css"></style>
