<!--
 * @Author: Himmeltala
 * @Date: 2026-12-22 23:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:20:50
 * @FilePath: \idex\web\src\features\shell\components\PaletteShell.vue
 * @Description: 顶部面板统一外壳：提供遮罩、卡片、过渡动画、头部、主体和底部插槽。
-->
<template>
  <Teleport to="body">
    <Transition name="palette">
      <div v-if="modelValue" class="palette-mask" @mousedown.self="close">
        <div
          ref="cardRef"
          class="palette-card"
          role="dialog"
          :aria-label="label"
          tabindex="-1"
        >
          <div class="palette-head"><slot name="head" /></div>
          <div class="palette-body"><slot /></div>
          <div class="palette-foot"><slot name="foot" /></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
  modelValue: { type: Boolean, default: false },
  label: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue'])
const cardRef = ref(null)

function close() {
  emit('update:modelValue', false)
}

function focus() {
  cardRef.value?.focus()
}

defineExpose({ focus })
</script>

<style scoped>
.palette-enter-active,
.palette-leave-active {
  transition: opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.palette-enter-active .palette-card,
.palette-leave-active .palette-card {
  transition:
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.palette-enter-from,
.palette-leave-to {
  opacity: 0;
}
.palette-enter-from .palette-card,
.palette-leave-to .palette-card {
  transform: translateY(-6px) scale(0.98);
  opacity: 0;
}
.palette-mask {
  position: fixed;
  inset: 0;
  z-index: 3300;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 8vh 16px 0;
  background: rgba(0, 0, 0, 0.25);
}
.palette-card {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: 60vh;
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.35);
  outline: none;
}
.palette-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}
.palette-head :slotted(.palette-icon) {
  flex: 0 0 auto;
  opacity: 0.6;
}
.palette-head :slotted(.palette-input) {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: none;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 0.92rem;
}
.palette-head :slotted(.palette-title) {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.92rem;
  font-weight: 500;
}
.palette-head :slotted(.palette-count) {
  flex: 0 0 auto;
  font-size: 0.7rem;
  color: rgb(var(--v-theme-on-surface-variant));
  opacity: 0.75;
}
.palette-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 4px;
}
.palette-foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
  padding: 4px 12px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  font-size: 0.7rem;
  opacity: 0.75;
}
.palette-foot :slotted(b) {
  font-weight: 600;
}
.palette-foot :slotted(code) {
  padding: 0 3px;
  border-radius: 3px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}
</style>
