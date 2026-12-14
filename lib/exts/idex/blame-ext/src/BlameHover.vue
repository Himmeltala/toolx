<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 15:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 15:30:00
 * @FilePath: \lib\exts\idex\blame-ext\src\BlameHover.vue
 * @Description: Git blame 悬停卡片：插件自己的 UI，宿主只给浮层位置。
-->
<template>
  <div class="blame-hover">
    <div class="head">
      <code class="short">{{ short }}</code>
      <span v-if="time" class="time">{{ time }}</span>
    </div>
    <div v-if="summary" class="summary">{{ summary }}</div>
    <div class="row">
      <span class="label">作者</span>
      <span>{{ author }}</span>
    </div>
    <div class="row">
      <span class="label">哈希</span>
      <code class="full">{{ hash }}</code>
    </div>
  </div>
</template>

<script setup>
defineProps({
  short: { type: String, default: '' },
  hash: { type: String, default: '' },
  author: { type: String, default: '' },
  time: { type: String, default: '' },
  summary: { type: String, default: '' },
})
</script>

<style scoped>
.blame-hover {
  max-width: 420px;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  font-size: 12px;
  line-height: 1.5;
}
.head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.short {
  font-weight: 600;
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
}
.time {
  opacity: 0.65;
}
.summary {
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row {
  display: flex;
  gap: 10px;
  margin-top: 3px;
}
.label {
  flex: 0 0 auto;
  opacity: 0.6;
}
.full {
  word-break: break-all;
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
}
</style>
