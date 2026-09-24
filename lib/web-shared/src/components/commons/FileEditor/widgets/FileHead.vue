<!--
 * @Author: Himmeltala
 * @Date: 2026-11-13 23:44:05
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\src\components\commons\FileEditor\widgets\FileHead.vue
 * @Description: 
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
import { formatBytes } from '../../../../utils/commons/format.js'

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
  return formatBytes(props.size)
})

</script>

<style scoped src="./FileHead.css"></style>
