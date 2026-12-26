<!--
 * @Author: Himmeltala
 * @Date: 2026-11-11 14:18:02
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\usage\components\BarChart.vue
 * @Description: 
-->

<script setup>
import { computed, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { BarChart, HeatmapChart, LineChart } from 'echarts/charts'
import { LegendComponent, GridComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useTheme } from 'vuetify'
import { fmtTokens } from '../lib/format'
import { CHART_FONT, chartTitle, fadeColor } from '../lib/chartUtils'
import { useChart } from '../composables/useChart'

const PEAK = '高峰'
const OFF = '空闲'

echarts.use([
  BarChart,
  LineChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  CanvasRenderer,
])

const props = defineProps({
  // 单系列：items: [{ label, value, peak, tokens }]，柱子按档位染成高峰或空闲色。
  items: { type: Array, default: () => [] },
  // 多系列：categories 是横轴刻度，series 是 [{ name, color, data }]，一个名字一组柱子并排。
  categories: { type: Array, default: () => [] },
  series: { type: Array, default: () => [] },
  // 标题与图例写在图内，跟命令行报表的写法一致。
  title: { type: String, default: '' },
  // 图例说明柱子颜色的含义，单系列是「高峰 / 空闲」，多系列是各组自己的名字；
  // 点图例可以把对应的柱子或折线收起来，再点一下放回来。
  legend: { type: Boolean, default: false },
  // 图的像素高度，卡片的宽度由栅格给，高度得自己定，否则 canvas 没有可用尺寸。
  height: { type: Number, default: 260 },
  // bar 柱状，heatmap 色块矩阵。
  mode: { type: String, default: 'bar' },
  // 金额小数位，默认与全站一致取 4 位。
  digits: { type: Number, default: 4 },
  // 叠加在费用柱上的折线，如 token 消耗：[{ name, color, data }]，与横轴刻度对齐，走右侧纵轴。
  lines: { type: Array, default: () => [] },
  // 主系列口径：cost 画费用，tokens 画 token 消耗，只影响提示与纵轴的写法。
  metric: { type: String, default: 'cost' },
})

function money(value) {
  return (Number(value) || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: props.digits,
    maximumFractionDigits: props.digits,
  })
}

// 主系列的数值写法：费用带 ¥，token 用万、亿缩写。
function amount(value) {
  return props.metric === 'tokens' ? `${fmtTokens(value)} token` : `¥${money(value)}`
}

const box = ref(null)

// 颜色全部取自 Vuetify 主题，页面切换深浅色时整张图跟着重画。
const theme = useTheme()
const colors = computed(() => theme.current.value.colors)
const dark = computed(() => theme.current.value.dark)

// 多系列看有没有横轴类别，不能看 series 是否为空：费用口径下整段未计价时
// series 会被过滤成空，但类别仍在，叠加的 token 折线与按横轴的提示都靠它。
const multi = computed(() => props.categories.length > 0)

// 横轴刻度：多系列时用给好的类别，单系列用每根柱子自己的短名。
const labels = computed(() =>
  multi.value ? props.categories : props.items.map((item) => item.short || item.label),
)

function seriesOf(skin) {
  if (multi.value) {
    return props.series.map((item) => ({
      type: 'bar',
      name: item.name,
      barMaxWidth: 28,
      data: item.data,
      itemStyle: { color: item.color, borderRadius: [2, 2, 0, 0] },
    }))
  }
  // 每根柱子的档位不一定相同，所以高峰、空闲各占一条系列，同一时刻只有一条有值。
  return [
    {
      type: 'bar',
      name: PEAK,
      barMaxWidth: 28,
      barGap: '-100%',
      data: props.items.map((item) => (item.peak ? item.value : null)),
      itemStyle: { color: skin.peak, borderRadius: [2, 2, 0, 0] },
    },
    {
      type: 'bar',
      name: OFF,
      barMaxWidth: 28,
      barGap: '-100%',
      data: props.items.map((item) => (item.peak ? null : item.value)),
      itemStyle: { color: skin.off, borderRadius: [2, 2, 0, 0] },
    },
  ]
}

function heatRows() {
  if (multi.value) return props.series.map((item) => ({ name: item.name, data: item.data }))
  return [{ name: props.metric === 'tokens' ? 'token' : '费用', data: props.items.map((item) => item.value) }]
}

function heatCells(rows) {
  const cells = []
  rows.forEach((row, y) => {
    row.data.forEach((value, x) => {
      if (value == null || !Number.isFinite(Number(value))) return
      cells.push([x, y, Number(value)])
    })
  })
  return cells
}

// selected 是上一次点图例留下的收放状态，重画时照原样带回去。
function option(selected) {
  const skin = colors.value
  const night = dark.value
  const text = skin['on-surface-variant']
  const line = night ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)'
  const isHeat = props.mode === 'heatmap'
  const rows = isHeat ? heatRows() : []
  const cells = isHeat ? heatCells(rows) : []
  const maxValue = cells.reduce((max, cell) => Math.max(max, cell[2]), 0) || 1
  // 叠加折线只在直角坐标系里画；热力图会被折线盖住。
  const comboLines = !isHeat && props.lines.length > 0
  const costSeries = isHeat
    ? [
        {
          type: 'heatmap',
          name: '费用',
          data: cells,
          itemStyle: { borderColor: skin.surface, borderWidth: 1 },
          emphasis: { itemStyle: { shadowBlur: 6, shadowColor: 'rgba(0,0,0,0.3)' } },
        },
      ]
    : seriesOf(skin)
  const extraSeries = comboLines
    ? props.lines.map((item) => ({
        type: 'line',
        name: item.name,
        yAxisIndex: 1,
        smooth: true,
        showSymbol: false,
        symbolSize: 0,
        // 某刻度没有用量就是 0，线贴在最底下，不留断口。
        data: item.data.map((value) => (value == null ? 0 : value)),
        lineStyle: { width: 2, color: item.color },
        itemStyle: { color: item.color },
        emphasis: { focus: 'series' },
      }))
    : []
  const series = [...costSeries, ...extraSeries]
  // 纵轴按主系列口径写；叠加折线时再加一条不画网格线的 token 轴。
  const valueAxis = (tokens) => ({
    type: 'value',
    axisLabel: {
      color: text,
      fontSize: 11,
      fontFamily: CHART_FONT,
      formatter: tokens ? (value) => fmtTokens(value) : (value) => `¥${money(value)}`,
    },
    splitLine: { lineStyle: { color: line } },
  })
  const tokenAxis = () => ({ ...valueAxis(true), splitLine: { show: false } })
  const legendNames = series.map((item) => item.name)
  return {
    animationDuration: 240,
    textStyle: { fontFamily: CHART_FONT },
    grid: { left: 8, right: 8, top: 44, bottom: isHeat ? 48 : 22, containLabel: true },
    tooltip: {
      // 叠加的折线不画数据点，按 item 悬停没有命中面积；改成按横轴取一整列。
      trigger: comboLines ? 'axis' : 'item',
      backgroundColor: skin.surface,
      borderColor: line,
      textStyle: { color: skin['on-surface'], fontFamily: CHART_FONT },
      formatter: (payload) => {
        const items = Array.isArray(payload) ? payload : [payload]
        const first = items[0] || {}
        if (isHeat) {
          const [x, y, value] = first.value || []
          const name = rows[y] ? rows[y].name : ''
          return `${labels.value[x] ?? ''}<br/>${first.marker}${name} ${amount(value)}`
        }
        const index = first.dataIndex
        if (comboLines) {
          // 费用系列写金额，叠加的折线写 token，两边各自按自己的纵轴读。
          const label = labels.value[index] ?? ''
          const rowsOfTip = items
            .filter((entry) => entry.value != null)
            .map((entry) =>
              entry.seriesIndex >= costSeries.length
                ? `${entry.marker}${entry.seriesName} ${fmtTokens(entry.value)} token`
                : `${entry.marker}${entry.seriesName} ¥${money(entry.value)}`,
            )
          return `${label}<br/>${rowsOfTip.join('<br/>')}`
        }
        if (multi.value) {
          const label = labels.value[index] ?? ''
          const lines = items
            .filter((entry) => entry.value != null)
            .map((entry) => `${entry.marker}${entry.seriesName} ${amount(entry.value)}`)
          return `${label}<br/>${lines.join('<br/>')}`
        }
        const picked = props.items[index]
        if (!picked) return ''
        const tokens = props.metric === 'tokens' || picked.tokens == null ? '' : `<br/>${fmtTokens(picked.tokens)} token`
        return `${picked.label}<br/>${amount(picked.value)}${tokens}`
      },
    },
    visualMap: isHeat
      ? {
          min: 0,
          max: maxValue,
          calculable: true,
          orient: 'horizontal',
          right: 12,
          bottom: 0,
          itemWidth: 10,
          itemHeight: 70,
          textStyle: { color: text, fontSize: 11, fontFamily: CHART_FONT },
          inRange: {
            color: [fadeColor(skin.primary, 0.08), fadeColor(skin.primary, 0.4), skin.primary],
          },
        }
      : undefined,
    title: chartTitle(props.title, skin),
    legend:
      props.legend && !isHeat
        ? {
            data: legendNames,
            right: 12,
            top: 8,
            icon: 'roundRect',
            itemWidth: 10,
            itemHeight: 10,
            textStyle: { color: text, fontSize: 11, fontFamily: CHART_FONT },
            // 点图例收起或放回对应的一组；收放状态照上一次的样子接着用。
            selected: selected || {},
          }
        : undefined,
    xAxis: {
      type: 'category',
      // 标注用短名，完整名字放到悬停提示里，免得拥挤时刻度全被跳过。
      data: labels.value,
      axisLine: { lineStyle: { color: line } },
      axisTick: { show: false },
      axisLabel: {
        color: text,
        fontSize: 11,
        fontFamily: CHART_FONT,
        interval: 'auto',
        hideOverlap: true,
      },
    },
    yAxis: isHeat
      ? {
          type: 'category',
          data: rows.map((row) => row.name),
          axisLine: { lineStyle: { color: line } },
          axisTick: { show: false },
          axisLabel: { color: text, fontSize: 11, fontFamily: CHART_FONT },
          splitLine: { show: false },
        }
      : comboLines
        ? [valueAxis(false), tokenAxis()]
        : valueAxis(props.metric === 'tokens'),
    series,
  }
}

// 三秒一次的推送与换主题都会整张重画，notMerge 会丢掉图例的收放状态，重画前先取出来。
const { render } = useChart(box, (chart) => {
  chart.setOption(option(chart.getOption()?.legend?.[0]?.selected), true)
})

watch(() => [props.items, props.categories, props.series, props.lines, props.mode, props.metric], render, {
  deep: true,
})
watch(theme.current, render, { deep: true })
</script>

<template>
  <div ref="box" class="chart" :style="{ height: `${height}px` }"></div>
</template>
