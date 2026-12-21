<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\HeaderMetrics.vue
 * @Description: 顶栏性能指标：订阅服务端指标推送，按顶栏设置显示各项。
-->
<template>
  <Metrics
    v-if="show"
    class="ml-5"
    :dark="dark"
    :metrics="metrics"
    :visible="header.metrics"
  />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useTheme } from 'vuetify'
import { Metrics } from '@toolx/web-shared/metrics'
import { metricsEventsUrl } from '../../../utils/api'
import { useHeaderSettings } from '../../settings/composables/useSettings'

const theme = useTheme()
const header = useHeaderSettings()
const dark = computed(() => !!theme.current.value.dark)
const metrics = ref(null)
// 五个指标一个都不显示时整块隐藏，右上角不留空白。
const show = computed(() => Object.values(header.value.metrics).some(Boolean))
let source = null

onMounted(() => {
  source = new EventSource(metricsEventsUrl())
  source.addEventListener('metrics', (event) => {
    try {
      metrics.value = JSON.parse(event.data)
    } catch (err) {
      // 单条坏了跳过，下一份再补。
    }
  })
})

onBeforeUnmount(() => {
  if (source) source.close()
})
</script>
