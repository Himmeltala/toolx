<!--
 * @Author: Himmeltala
 * @Date: 2026-11-13 09:37:48
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\components\BrandIcon.vue
 * @Description: 
-->

<script setup>
import { computed } from 'vue'
import { BRANDS } from '../utils/brandIcons'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 16 },
})

const brand = computed(() => BRANDS[props.name] || null)
</script>

<template>
  <svg
    v-if="brand"
    class="brand-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    role="img"
    :aria-label="brand.title"
  >
    <path :d="brand.path" :fill="brand.hex || 'currentColor'" />
  </svg>
</template>

<style scoped>
.brand-icon {
  display: block;
  flex: 0 0 auto;
}
</style>
