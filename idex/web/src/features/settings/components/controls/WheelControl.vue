<!--
 * @Author: Himmeltala
 * @Date: 2026-12-22 23:02:56
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:14:32
 * @FilePath: \idex\web\src\features\settings\components\controls\WheelControl.vue
 * @Description: 功能圆盘的圆盘式配置控件：拖动排序、拖入添加、拖回可用区移除。
-->
<template>
  <div class="wheel-config">
    <div
      class="preview"
      :class="{ 'drop-into': wheelOver && drag.id, empty: !picked.length }"
      @dragover.prevent="onWheelDragOver"
      @dragleave="onWheelDragLeave"
      @drop.prevent="dropOnWheel"
    >
      <div class="wheel">
        <svg class="wheel-svg" viewBox="0 0 400 400" aria-hidden="true">
          <path
            v-for="(path, index) in sectors"
            :key="index"
            :d="path"
            class="sector"
            :class="{
              empty: index >= picked.length,
              target: dropTarget === index && drag.id && drag.id !== picked[index]?.id,
            }"
          />
        </svg>
        <template v-for="(slot, index) in slotList" :key="slot ? slot.id : `empty:${index}`">
          <div
            v-if="slot"
            class="slot"
            :class="{
              dragging: drag.id === slot.id,
              target: dropTarget === index && drag.id && drag.id !== slot.id,
            }"
            :style="slotStyle(index)"
            :title="`${slot.title} · 拖动排序`"
            draggable="true"
            @dragstart="onWheelDragStart($event, slot)"
            @dragend="resetDrag"
            @dragover.prevent.stop="onSlotDragOver(index)"
            @drop.prevent.stop="dropOnSlot(index)"
          >
            <v-icon size="22" class="slot-icon">{{ slot.icon }}</v-icon>
            <span class="slot-label">{{ slot.title }}</span>
          </div>
          <div
            v-else
            class="slot empty"
            :class="{ target: dropTarget === index && drag.id }"
            :style="slotStyle(index)"
            title="拖入功能"
            @dragover.prevent.stop="onSlotDragOver(index)"
            @drop.prevent.stop="dropOnSlot(index)"
          >
            <v-icon size="16" class="slot-empty-icon">mdi-plus</v-icon>
          </div>
        </template>
        <div class="hub" aria-hidden="true">
          <v-icon size="22">mdi-chart-pie</v-icon>
        </div>
      </div>
    </div>

    <div
      class="tray"
      :class="{ 'drop-remove': trayOver && drag.kind === 'wheel' }"
      @dragover.prevent="onTrayDragOver"
      @dragleave="onTrayDragLeave"
      @drop.prevent="dropOnTray"
    >
      <p class="tray-title">可用功能 · {{ picked.length }}/{{ slots }}</p>
      <div v-if="available.length" class="tray-list">
        <button
          v-for="item in available"
          :key="item.id"
          type="button"
          class="tray-item"
          :class="{ dragging: drag.id === item.id, full: full }"
          :title="full ? `${item.title} · 槽位已满，拖到槽位替换` : `${item.title} · 拖入圆盘或点击添加`"
          draggable="true"
          @dragstart="onTrayDragStart($event, item)"
          @dragend="resetDrag"
          @click="add(item.id)"
        >
          <v-icon size="16" class="tray-icon">{{ item.icon }}</v-icon>
          <span class="tray-name">{{ item.title }}</span>
          <span class="tray-kind">{{ item.kind === 'dock' ? 'Dock' : '功能' }}</span>
          <v-icon size="15" class="tray-add">mdi-plus</v-icon>
        </button>
      </div>
      <p v-else class="tray-empty">全部已在圆盘中。</p>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useSettingsStore } from '../../../../stores/settings'
import { useWheelActions } from '../../../dock/composables/useWheelActions.js'
import { applyWheelDrop, wheelSectorPath } from '../../../dock/lib/wheel.js'

defineProps({
  item: { type: Object, required: true },
})

const settings = useSettingsStore()
const { actions, defaults, slots } = useWheelActions()

const drag = reactive({ kind: '', id: '' })
const dropTarget = ref(-1)
const wheelOver = ref(false)
const trayOver = ref(false)

const configured = computed(() => {
  const value = settings.get('wheel.items')
  return Array.isArray(value) ? value : []
})

const picked = computed(() => {
  const byId = new Map(actions.value.map((entry) => [entry.id, entry]))
  const ids = configured.value.length ? configured.value : defaults.value
  const out = []
  const seen = new Set()
  for (const id of ids) {
    if (out.length >= slots.value) break
    if (seen.has(id)) continue
    const entry = byId.get(id)
    if (!entry) continue
    seen.add(id)
    out.push(entry)
  }
  if (out.length) return out
  return actions.value
    .filter((entry) => defaults.value.includes(entry.id))
    .slice(0, slots.value)
})

const pickedIds = computed(() => picked.value.map((entry) => entry.id))
const slotList = computed(() =>
  Array.from({ length: slots.value }, (_, index) => picked.value[index] || null),
)
const full = computed(() => picked.value.length >= slots.value)

const available = computed(() => {
  const chosen = new Set(pickedIds.value)
  return actions.value.filter((entry) => !chosen.has(entry.id))
})

const sectors = computed(() =>
  Array.from({ length: slots.value }, (_, index) =>
    wheelSectorPath(index, slots.value, { inner: 96, outer: 196 }),
  ),
)

function slotStyle(index) {
  const count = slots.value || 1
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / count
  const reach = count > 9 ? 36 : 34.5
  return {
    left: `${50 + Math.cos(angle) * reach}%`,
    top: `${50 + Math.sin(angle) * reach}%`,
  }
}

function save(ids) {
  settings.set('wheel.items', ids)
}

function resetDrag() {
  drag.kind = ''
  drag.id = ''
  dropTarget.value = -1
  wheelOver.value = false
  trayOver.value = false
}

function startDrag(event, kind, item) {
  drag.kind = kind
  drag.id = item.id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = kind === 'wheel' ? 'move' : 'copy'
    event.dataTransfer.setData('text/plain', item.id)
  }
}

function onWheelDragStart(event, item) {
  startDrag(event, 'wheel', item)
}

function onTrayDragStart(event, item) {
  startDrag(event, 'tray', item)
}

function onSlotDragOver(index) {
  if (!drag.id) return
  dropTarget.value = index
}

function onWheelDragOver() {
  if (!drag.id) return
  wheelOver.value = true
  dropTarget.value = -1
}

function onWheelDragLeave(event) {
  if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return
  wheelOver.value = false
  dropTarget.value = -1
}

function onTrayDragOver() {
  if (drag.kind === 'wheel') trayOver.value = true
}

function onTrayDragLeave(event) {
  if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return
  trayOver.value = false
}

function dropOnSlot(index) {
  if (!drag.id) return
  const next = applyWheelDrop(pickedIds.value, { ...drag }, index, slots.value)
  resetDrag()
  save(next)
}

function dropOnWheel() {
  if (!drag.id) return
  if (drag.kind === 'tray') {
    const next = applyWheelDrop(pickedIds.value, { ...drag }, pickedIds.value.length, slots.value)
    resetDrag()
    save(next)
    return
  }
  resetDrag()
}

function dropOnTray() {
  if (drag.kind !== 'wheel') {
    resetDrag()
    return
  }
  if (pickedIds.value.length <= 1) {
    resetDrag()
    return
  }
  const next = pickedIds.value.filter((id) => id !== drag.id)
  resetDrag()
  save(next)
}

function add(id) {
  const ids = [...pickedIds.value]
  if (ids.includes(id) || ids.length >= slots.value) return
  ids.push(id)
  save(ids)
}
</script>

<style scoped>
.wheel-config {
  display: grid;
  grid-template-columns: minmax(200px, 320px) minmax(0, 1fr);
  gap: 16px;
  width: 100%;
  align-items: start;
}
.preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  padding: 4px 0;
  border-radius: 12px;
  transition:
    background var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    box-shadow var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.preview.drop-into {
  background: rgba(var(--v-theme-primary), 0.06);
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-primary), 0.28);
}
.wheel {
  position: relative;
  flex: 0 0 auto;
  width: 100%;
  max-width: 320px;
  aspect-ratio: 1;
  user-select: none;
}
.wheel-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.sector {
  fill: rgba(var(--v-theme-on-surface), 0.04);
  stroke: rgba(var(--v-theme-on-surface), 0.12);
  stroke-width: 1.2;
  transition:
    fill var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    stroke var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.sector.empty {
  fill: rgba(var(--v-theme-on-surface), 0.02);
  stroke-dasharray: 4 4;
}
.sector.target {
  fill: rgba(var(--v-theme-primary), 0.12);
  stroke: rgba(var(--v-theme-primary), 0.55);
}
.slot {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  width: 22%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.68rem;
  text-align: center;
  cursor: grab;
  transform: translate(-50%, -50%);
  transition:
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    color var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.slot:hover {
  color: rgb(var(--v-theme-primary));
}
.slot.dragging {
  opacity: 0.45;
  cursor: grabbing;
}
.slot.target {
  color: rgb(var(--v-theme-primary));
  transform: translate(-50%, -50%) scale(1.08);
}
.slot.empty {
  color: rgb(var(--v-theme-on-surface-variant));
  cursor: default;
}
.slot.empty.target {
  color: rgb(var(--v-theme-primary));
  transform: translate(-50%, -50%) scale(1.08);
}
.slot.target .slot-icon {
  color: inherit;
}
.slot-empty-icon {
  opacity: 0.4;
}
.slot-icon {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-on-surface-variant));
}
.slot-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.15;
}
.hub {
  position: absolute;
  left: 50%;
  top: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24%;
  height: 24%;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 50%;
  transform: translate(-50%, -50%);
  background: rgba(var(--v-theme-surface), 0.94);
  color: rgb(var(--v-theme-on-surface-variant));
  pointer-events: none;
}
.tray {
  min-width: 0;
  min-height: 180px;
  padding: 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  transition:
    border-color var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    background var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.tray.drop-remove {
  border-color: rgba(var(--v-theme-error), 0.55);
  background: rgba(var(--v-theme-error), 0.06);
}
.tray-title {
  margin: 0 0 6px;
  font-size: 0.76rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface-variant));
}
.tray-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 300px;
  overflow-y: auto;
}
.tray-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 30px;
  padding: 3px 6px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 7px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.8rem;
  text-align: left;
  cursor: grab;
  transition:
    background var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    border-color var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.tray-item:hover {
  border-color: rgba(var(--v-theme-primary), 0.45);
  background: rgba(var(--v-theme-primary), 0.08);
}
.tray-item.dragging {
  opacity: 0.45;
  cursor: grabbing;
}
.tray-item.full {
  opacity: 0.55;
}
.tray-icon {
  flex: 0 0 auto;
  opacity: 0.75;
}
.tray-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tray-kind {
  flex: 0 0 auto;
  font-size: 0.68rem;
  color: rgb(var(--v-theme-on-surface-variant));
  opacity: 0.8;
}
.tray-add {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-primary));
}
.tray-empty {
  margin: 12px 0 0;
  font-size: 0.78rem;
  text-align: center;
  color: rgb(var(--v-theme-on-surface-variant));
}
@media (max-width: 760px) {
  .wheel-config {
    grid-template-columns: 1fr;
  }
  .tray-list {
    max-height: 180px;
  }
}
</style>
