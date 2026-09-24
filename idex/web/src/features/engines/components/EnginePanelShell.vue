<!--
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\engines\components\EnginePanelShell.vue
 * @Description: 引擎页签的公共骨架：标题、登记状态、错误横幅、空态与服务表，各引擎只填动作与表行。
-->

<template>
  <div class="panel">
    <header class="head">
      <div class="titles">
        <h2>{{ baseName(root) }}</h2>
        <p class="root" :title="root">{{ root }}</p>
      </div>
      <div v-if="registered" class="actions">
        <slot name="actions" />
      </div>
    </header>

    <EngineRegisterState
      v-if="!registered"
      :loading="loading"
      :error="error"
      :waiting="waiting"
      :enabling="enabling"
      :enable-error="enableError"
      :labels="labels"
      @retry="$emit('retry')"
      @enable="$emit('enable')"
    />

    <template v-else>
      <div v-if="error" class="banner">
        <v-icon size="18" color="warning">mdi-alert</v-icon>
        <span>{{ error }}</span>
        <v-spacer />
        <v-btn size="small" variant="text" @click="$emit('retry')">重试</v-btn>
      </div>

      <slot name="toolbar" />

      <EmptyState v-if="!rows.length" :icon="emptyIcon" :icon-size="44" :title="emptyTitle" :hint="emptyHint" />

      <ServiceTable
        v-else
        :rows="rows"
        :name-title="nameTitle"
        :show-path="showPath"
        show-restart
        :focus-id="focusId"
        :focus-seq="focus ? focus.seq : 0"
        @start="$emit('start', $event)"
        @stop="$emit('stop', $event)"
        @restart="$emit('restart', $event)"
        @settings="$emit('settings', $event)"
        @log="$emit('log', $event)"
      >
        <template #row-extra="{ row }">
          <slot name="row-extra" :row="row" />
        </template>
      </ServiceTable>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { EmptyState } from '@toolx/web-shared/layouts'
import { ServiceTable } from '@toolx/web-shared'
import EngineRegisterState from './EngineRegisterState.vue'
import { baseName } from '../../../utils/format'

const props = defineProps({
  root: { type: String, default: '' },
  registered: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  waiting: { type: Boolean, default: false },
  enabling: { type: Boolean, default: false },
  enableError: { type: String, default: '' },
  labels: { type: Object, required: true },
  rows: { type: Array, default: () => [] },
  nameTitle: { type: String, default: '' },
  showPath: { type: Boolean, default: true },
  focus: { type: Object, default: null },
  // 顶栏定位时按这个页签名匹配，不同引擎互不抢行。
  focusKind: { type: String, required: true },
  emptyIcon: { type: String, default: 'mdi-console-line' },
  emptyTitle: { type: String, default: '' },
  emptyHint: { type: String, default: '' },
})

defineEmits(['enable', 'retry', 'start', 'stop', 'restart', 'settings', 'log'])

const focusId = computed(() =>
  props.focus && props.focus.kind === props.focusKind ? props.focus.svcId : ''
)
</script>

<style scoped>
.panel {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 8px;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.titles h2 {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 600;
}
.root {
  margin: 2px 0 0;
  font-size: 0.8rem;
  color: rgb(var(--v-theme-on-surface-variant));
  word-break: break-all;
}
.actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 4px 8px;
  border-radius: 8px;
  font-size: 0.82rem;
  background: rgba(var(--v-theme-warning), 0.12);
}
</style>
