<!--
 * @Author: Himmeltala
 * @Date: 2026-12-18 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-18 00:00:00
 * @FilePath: \lib\exts\idex\svn-blame-ext\src\SvnBlameHover.vue
 * @Description: SVN blame 悬停卡片：插件自己的 UI，宿主只给浮层位置。
-->
<template>
  <div class="svn-blame-hover">
    <div class="head">
      <code class="rev">{{ revision }}</code>
      <span v-if="time" class="time">{{ time }}</span>
    </div>
    <div class="row">
      <span class="label">作者</span>
      <span>{{ author || '（没有作者信息）' }}</span>
    </div>
    <div class="row">
      <span class="label">版本</span>
      <code class="full">{{ revision }}</code>
    </div>
  </div>
</template>

<script setup>
defineProps({
  revision: { type: String, default: '' },
  author: { type: String, default: '' },
  time: { type: String, default: '' },
})
</script>

<style scoped>
.svn-blame-hover {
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
.rev {
  font-weight: 600;
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
}
.time {
  opacity: 0.65;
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
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
}
</style>
