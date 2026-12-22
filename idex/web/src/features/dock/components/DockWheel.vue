<!--
 * @Author: Himmeltala
 * @Date: 2026-12-22 23:02:56
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:14:17
 * @FilePath: \idex\web\src\features\dock\components\DockWheel.vue
 * @Description: 长按 Tab 呼出的功能圆盘：按住瞄准、松开执行，也支持点击。
-->
<template>
  <Teleport to="body">
    <Transition name="wheel">
      <div v-if="open" class="wheel-mask" @mousedown.self="closeWheel">
        <div ref="wheelRef" class="wheel" role="menu" aria-label="功能圆盘">
          <svg class="wheel-svg" viewBox="0 0 400 400" aria-hidden="true">
            <g
              v-for="(path, index) in sectors"
              :key="`sector:${index}`"
              class="wheel-sector"
              :class="{ active: index === active, empty: index >= items.length }"
              @mousedown.prevent
              @click="pick(index)"
            >
              <path :d="path" />
            </g>
          </svg>
          <button
            v-for="(item, index) in items"
            :key="item.id"
            type="button"
            class="wheel-item"
            :class="{ active: index === active }"
            :style="itemStyle(index)"
            :title="item.title"
            role="menuitem"
            @mousedown.prevent
            @click="pick(index)"
          >
            <v-icon size="27" class="wheel-icon">{{ item.icon }}</v-icon>
            <span class="wheel-label">{{ item.title }}</span>
          </button>
          <div class="wheel-hub" :class="{ active: active >= 0 }">
            <v-icon size="27" class="hub-icon">{{ activeItem ? activeItem.icon : 'mdi-chart-pie' }}</v-icon>
            <span v-if="activeItem" class="wheel-hub-label">{{ activeItem.title }}</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useWheelActions } from '../composables/useWheelActions.js'
import { wheelIndexAt, wheelSectorPath } from '../lib/wheel.js'
import { toast } from '../../../utils/notice.js'

const HOLD_MS = 240
const DEADZONE = 26

const { items, slots } = useWheelActions()
const open = ref(false)
const active = ref(-1)
const wheelRef = ref(null)
const pointer = { x: 0, y: 0, seen: false }
let holdTimer = 0

const activeItem = computed(() => (active.value >= 0 ? items.value[active.value] || null : null))

const sectors = computed(() =>
  Array.from({ length: slots.value }, (_, index) =>
    wheelSectorPath(index, slots.value, { inner: 92, outer: 198 }),
  ),
)

function itemStyle(index) {
  const count = slots.value
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / count
  const reach = count > 8 ? 36 : 34.5
  return {
    left: `${50 + Math.cos(angle) * reach}%`,
    top: `${50 + Math.sin(angle) * reach}%`,
  }
}

function isEditable(target) {
  if (!(target instanceof Element)) return false
  return !!target.closest(
    'input, textarea, select, [contenteditable="true"], .cm-editor, .xterm',
  )
}

function updateActive(x, y) {
  const el = wheelRef.value
  if (!el || !items.value.length) {
    active.value = -1
    return
  }
  const rect = el.getBoundingClientRect()
  const dx = x - (rect.left + rect.width / 2)
  const dy = y - (rect.top + rect.height / 2)
  const index = wheelIndexAt(dx, dy, slots.value, DEADZONE)
  active.value = index >= 0 && index < items.value.length ? index : -1
}

function showWheel() {
  if (!items.value.length) return
  open.value = true
  active.value = -1
  nextTick(() => {
    if (pointer.seen && open.value) updateActive(pointer.x, pointer.y)
  })
}

function closeWheel() {
  open.value = false
  active.value = -1
}

function cancelHold() {
  if (holdTimer) {
    clearTimeout(holdTimer)
    holdTimer = 0
  }
}

function onKeyDown(event) {
  if (open.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelHold()
    closeWheel()
    return
  }
  if (event.key !== 'Tab') return
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
  if (isEditable(event.target)) return
  event.preventDefault()
  if (event.repeat || open.value || holdTimer) return
  holdTimer = setTimeout(() => {
    holdTimer = 0
    showWheel()
  }, HOLD_MS)
}

function onKeyUp(event) {
  if (event.key !== 'Tab') return
  if (holdTimer) {
    cancelHold()
    return
  }
  if (!open.value) return
  event.preventDefault()
  const index = active.value
  closeWheel()
  if (index >= 0) pick(index)
}

function pick(index) {
  const item = items.value[index]
  closeWheel()
  if (!item) return
  try {
    const result = item.run()
    if (result && typeof result.then === 'function') {
      result.catch((err) => toast(err && err.message ? err.message : '功能执行出错', 'error'))
    }
  } catch (err) {
    toast(err && err.message ? err.message : '功能执行出错', 'error')
  }
}

function onPointerMove(event) {
  pointer.x = event.clientX
  pointer.y = event.clientY
  pointer.seen = true
  if (open.value) updateActive(event.clientX, event.clientY)
}

function onWindowBlur() {
  cancelHold()
  if (open.value) closeWheel()
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('blur', onWindowBlur)
})

onBeforeUnmount(() => {
  cancelHold()
  window.removeEventListener('keydown', onKeyDown, true)
  window.removeEventListener('keyup', onKeyUp, true)
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('blur', onWindowBlur)
})

watch(
  () => items.value.length,
  (count) => {
    if (!count && open.value) closeWheel()
  },
)
</script>

<style scoped>
.wheel-mask {
  position: fixed;
  inset: 0;
  z-index: 3450;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(circle at center, rgba(0, 0, 0, 0.08), rgba(0, 0, 0, 0.3)),
    rgba(0, 0, 0, 0.16);
  backdrop-filter: blur(5px);
}
.wheel {
  --wheel-size: min(560px, calc(100vw - 32px), calc(100vh - 32px));
  position: relative;
  width: var(--wheel-size);
  height: var(--wheel-size);
  user-select: none;
  pointer-events: none;
  filter: drop-shadow(0 22px 46px rgba(0, 0, 0, 0.28));
}
.wheel-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.wheel-sector {
  cursor: pointer;
  pointer-events: auto;
}
.wheel-sector path {
  fill: rgba(var(--v-theme-surface), 0.82);
  stroke: rgba(var(--v-theme-on-surface), 0.12);
  stroke-width: 1.2;
  transition:
    fill var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    stroke var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.wheel-sector:hover path {
  fill: rgba(var(--v-theme-surface), 0.94);
}
.wheel-sector.empty path {
  fill: rgba(var(--v-theme-surface), 0.32);
  stroke-dasharray: 4 4;
}
.wheel-sector.active path {
  fill: rgba(var(--v-theme-primary), 0.16);
  stroke: rgba(var(--v-theme-primary), 0.65);
}
.wheel-item {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 21%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 12px;
  background: none;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  cursor: pointer;
  transform: translate(-50%, -50%);
  pointer-events: auto;
  transition:
    color var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.wheel-item.active {
  color: rgb(var(--v-theme-primary));
  transform: translate(-50%, -50%) scale(1.08);
}
.wheel-icon {
  flex: 0 0 auto;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.12));
}
.wheel-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: clamp(0.66rem, 1.7vmin, 0.78rem);
  font-weight: 500;
  line-height: 1.15;
  text-align: center;
}
.wheel-hub {
  position: absolute;
  left: 50%;
  top: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 25%;
  height: 25%;
  padding: 6px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 50%;
  transform: translate(-50%, -50%);
  background: rgba(var(--v-theme-surface), 0.96);
  color: rgb(var(--v-theme-on-surface-variant));
  box-shadow: inset 0 0 0 4px rgba(var(--v-theme-on-surface), 0.03);
  pointer-events: none;
  transition:
    border-color var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    color var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.wheel-hub.active {
  border-color: rgba(var(--v-theme-primary), 0.72);
  color: rgb(var(--v-theme-primary));
}
.hub-icon {
  flex: 0 0 auto;
}
.wheel-hub-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: clamp(0.68rem, 1.6vmin, 0.8rem);
  font-weight: 600;
  text-align: center;
}
.wheel-enter-active,
.wheel-leave-active {
  transition: opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.wheel-enter-active .wheel,
.wheel-leave-active .wheel {
  transition: transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.wheel-enter-from,
.wheel-leave-to {
  opacity: 0;
}
.wheel-enter-from .wheel,
.wheel-leave-to .wheel {
  transform: scale(0.92) rotate(-4deg);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .wheel-enter-active,
  .wheel-leave-active,
  .wheel-enter-active .wheel,
  .wheel-leave-active .wheel,
  .wheel-item,
  .wheel-sector path,
  .wheel-hub {
    transition: none;
  }
}
</style>
