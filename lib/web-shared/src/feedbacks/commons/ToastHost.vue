<!--
 * @Author: Himmeltala
 * @Date: 2026-11-17 00:15:49
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:39:00
 * @FilePath: \lib\web-shared\src\feedbacks\commons\ToastHost.vue
 * @Description: 页面级提示条，用一条 snackbar 显示反馈信息。
-->
<template>
  <v-snackbar
    :model-value="modelValue"
    :color="color"
    :timeout="timeout"
    :z-index="zIndex"
    location="bottom right"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    {{ text }}
  </v-snackbar>
</template>

<script setup>
defineProps({
  modelValue: { type: Boolean, default: false },
  text: { type: String, default: '' },
  color: { type: String, default: 'grey' },
  timeout: { type: [Number, String], default: 4000 },
  // 高于 Dock 与弹窗：底部面板打开时提示也要看得见。
  zIndex: { type: [Number, String], default: 3400 },
})

defineEmits(['update:modelValue'])
</script>
