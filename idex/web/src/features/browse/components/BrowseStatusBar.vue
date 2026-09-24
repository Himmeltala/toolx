<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 05:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 05:00:00
 * @FilePath: \idex\web\src\features\browse\components\BrowseStatusBar.vue
 * @Description: 浏览页底部状态栏：光标位置、语言、语言服务器、扩展条目与编码。
-->
<template>
  <div v-if="visible" class="statusbar">
    <button type="button" class="cell link" title="跳到行（Ctrl+G）" @click="emit('goto')">
      {{ caret.line }}:{{ caret.column }}
    </button>
    <span class="cell">{{ languageLabel }}</span>
    <span class="cell" :class="{ muted: !serverReady }" :title="serverTitle">{{ serverLabel }}</span>
    <!-- 扩展往状态栏放的小条目。 -->
    <button
      v-for="item in items"
      :key="`${item.extension || ''}.${item.id}`"
      type="button"
      class="cell link"
      :class="{ 'has-component': item.component }"
      :title="item.title || item.text || ''"
      @click="emit('run', item)"
    >
      <component :is="item.component" v-if="item.component" v-bind="item.props" />
      <template v-else>
        <v-icon v-if="item.icon" size="14" class="mr-1">{{ item.icon }}</v-icon>{{ item.text || item.title }}
      </template>
    </button>
    <v-spacer />
  </div>
</template>

<script setup>
defineProps({
  visible: { type: Boolean, default: false },
  caret: { type: Object, default: () => ({ line: 1, column: 1 }) },
  languageLabel: { type: String, default: '' },
  serverReady: { type: Boolean, default: false },
  serverLabel: { type: String, default: '' },
  serverTitle: { type: String, default: '' },
  items: { type: Array, default: () => [] },
})
const emit = defineEmits(['goto', 'run'])
</script>

<style scoped>
.statusbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 2px 12px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  background: rgba(var(--v-theme-on-surface), 0.03);
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.cell {
  flex: 0 0 auto;
}
.cell.link {
  padding: 0 2px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.cell.link:hover {
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.cell.muted {
  color: rgb(var(--v-theme-warning));
}
</style>
