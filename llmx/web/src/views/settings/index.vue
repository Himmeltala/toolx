<!--
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\index.vue
 * @Description: 
-->

<template>
  <v-container fluid class="px-0 pt-2 pb-0 page">
    <div class="head">
      <v-tabs v-model="tab" density="compact" show-arrows>
        <v-tab
          v-for="item in tabs"
          :key="item.key"
          :value="item.key"
          :disabled="!item.enabled"
        >
          <BrandIcon :name="item.brand" :size="18" class="mr-2" />
          {{ item.title }}
          <v-chip v-if="!item.enabled" size="x-small" variant="tonal" class="ml-2">未接入</v-chip>
        </v-tab>
      </v-tabs>
      <div v-if="sections.length" class="section-nav">
        <SectionNav :key="tab" v-model="section" :items="sections" />
      </div>
    </div>

    <div class="body">
      <template v-if="active">
        <keep-alive>
          <component
            :is="active.component"
            :key="`${tab}:${section}`"
            v-bind="active.props"
          />
        </keep-alive>
      </template>
      <EmptyState v-else icon="mdi-puzzle-outline" hint="这个页签还没接入。" />
    </div>
  </v-container>
</template>

<script setup>
import { computed, ref } from 'vue'
import BrandIcon from '../../components/BrandIcon.vue'
import SectionNav from '../../components/SectionNav.vue'
import { EmptyState } from '@toolx/web-shared/layouts'
import { CLAUDE_SECTIONS } from './claude/sections.js'
import { DSH_SECTIONS } from './dsh/sections.js'

// 加一个工具就是加一项；未接入的先留禁用占位。
const TABS = [
  { key: 'claude', title: 'Claude Code', brand: 'claude', enabled: true },
  { key: 'dsh', title: 'DeepSeek Harness', brand: 'dsh', enabled: true },
  { key: 'opencode', title: 'opencode', brand: 'opencode', enabled: false },
]
const tabs = TABS
const SECTIONS_BY_TAB = { claude: CLAUDE_SECTIONS, dsh: DSH_SECTIONS }

const tab = ref(TABS.find((item) => item.enabled)?.key || 'claude')

const sections = computed(() => SECTIONS_BY_TAB[tab.value] ?? [])

// 换工具页签后旧分区可能不在新工具里，取不到就回到第一个分区。
const picked = ref('')
const section = computed({
  get: () => {
    const keys = sections.value.map((item) => item.key)
    return keys.includes(picked.value) ? picked.value : sections.value[0]?.key || ''
  },
  set: (value) => {
    picked.value = value
  },
})

// 分区本身就是「组件 + 参数」：加工具或换实现只改 sections.js。
const active = computed(
  () => sections.value.find((item) => item.key === section.value) || null,
)
</script>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--v-layout-top));
  overflow: hidden;
}

.head {
  flex: none;
  /* 页签与分区导航合起来是一块头部，上下各用一条线跟正文和分区条分开。 */
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.section-nav {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding-top: 0.75rem;
}
</style>
