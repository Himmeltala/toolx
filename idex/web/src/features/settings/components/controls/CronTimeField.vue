<!--
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-20 00:00:00
 * @FilePath: \idex\web\src\features\settings\components\controls\CronTimeField.vue
 * @Description: Cron 周期控件的时间选择：Vuetify 时间选择器，值保持 24 小时制 HH:mm。
-->
<template>
  <v-menu v-model="open" location="bottom start" :close-on-content-click="false">
    <template #activator="{ props: menuProps }">
      <v-text-field
        v-bind="menuProps"
        :model-value="modelValue"
        readonly
        prepend-inner-icon="mdi-clock-outline"
        density="compact"
        variant="outlined"
        hide-details
        class="time"
      />
    </template>
    <v-time-picker
      :model-value="modelValue"
      format="24hr"
      color="primary"
      hide-title
      density="compact"
      @update:model-value="onPick"
    >
      <template #actions>
        <v-spacer />
        <v-btn variant="text" size="small" color="primary" @click="open = false">确定</v-btn>
      </template>
    </v-time-picker>
  </v-menu>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
  modelValue: { type: String, default: '09:00' },
})

const emit = defineEmits(['update:modelValue'])
const open = ref(false)

function onPick(value) {
  if (value) emit('update:modelValue', value)
}
</script>

<style scoped>
.time {
  flex: 0 0 auto;
  width: 126px;
}
</style>
