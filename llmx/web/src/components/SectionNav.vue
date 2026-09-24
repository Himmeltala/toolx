<!--
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\components\SectionNav.vue
 * @Description: 
-->

<template>
  <v-tabs
    :model-value="modelValue"
    density="compact"
    color="primary"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-tab
      v-for="item in items"
      :key="item.key"
      :value="item.key"
      :prepend-icon="item.icon"
    >
      {{ item.title }}
    </v-tab>
  </v-tabs>
</template>

<script setup>
defineProps({
  // [{ key, title, icon }]，切换条只负责导航，不认具体页面。
  items: { type: Array, required: true },
  modelValue: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue'])
</script>
