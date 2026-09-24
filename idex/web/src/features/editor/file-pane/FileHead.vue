<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:19:44
 * @FilePath: \idex\web\src\features\editor\file-pane\FileHead.vue
 * @Description: 文件头：工作区根名、相对路径面包屑与文件大小。
-->
<template>
  <div class="file-head">
    <nav class="crumbs">
      <span class="seg" :title="rootName">{{ rootName }}</span>
      <template v-for="(seg, i) in crumbs" :key="seg.path">
        <span class="sep">/</span>
        <span class="seg" :class="{ last: i === crumbs.length - 1 }" :title="seg.path">
          {{ seg.name }}
        </span>
      </template>
    </nav>
    <slot name="actions" />
    <span v-if="sizeText" class="meta">{{ sizeText }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  rootName: { type: String, default: '/' },
  path: { type: String, default: '' },
  size: { type: Number, default: undefined },
})

const crumbs = computed(() => {
  const parts = String(props.path || '').split('/').filter(Boolean)
  let acc = ''
  return parts.map((name) => {
    acc = acc ? `${acc}/${name}` : name
    return { name, path: acc }
  })
})

const sizeText = computed(() => {
  if (props.size === undefined || props.size === null) return ''
  const bytes = Number(props.size) || 0
  if (bytes < 1024) return `${bytes} 字节`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
})
</script>

<style scoped>
.file-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 34px;
  padding: 0 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.crumbs {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.seg {
  flex: 0 1 auto;
  min-width: 0;
  padding: 0 2px;
  border: none;
  background: none;
  font: inherit;
  font-size: 0.78rem;
  color: rgb(var(--v-theme-primary));
  cursor: default;
  overflow: hidden;
  text-overflow: ellipsis;
}
.seg.last {
  color: rgb(var(--v-theme-on-surface));
}
.sep {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.78rem;
}
.meta {
  flex: 0 0 auto;
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
