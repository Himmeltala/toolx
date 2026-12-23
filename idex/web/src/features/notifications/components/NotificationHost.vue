<!--
 * @Author: Himmeltala
 * @Date: 2026-12-22 22:06:36
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 01:15:00
 * @FilePath: \idex\web\src\features\notifications\components\NotificationHost.vue
 * @Description: 右下角统一通知栈：完成提示与可取消的进度任务共用同一套样式。
-->
<template>
  <Teleport to="body">
    <TransitionGroup ref="hostRef" tag="div" name="notice" class="notice-host" aria-live="polite">
      <div
        v-for="item in store.items"
        :key="item.id"
        :data-notice-id="item.id"
        class="notice"
        :class="`level-${item.level}`"
        role="status"
      >
        <v-icon size="18" class="notice-icon">{{ iconOf(item) }}</v-icon>
        <div class="notice-main">
          <div v-if="item.title" class="notice-title">{{ item.title }}</div>
          <div v-if="item.message" class="notice-message">{{ item.message }}</div>
          <div v-if="item.detail" class="notice-detail">{{ item.detail }}</div>
          <div v-if="item.kind === 'progress' && isActive(item)" class="notice-progress">
            <v-progress-linear
              v-if="item.indeterminate"
              indeterminate
              height="4"
              rounded
              color="primary"
            />
            <v-progress-linear
              v-else
              :model-value="item.percent"
              height="4"
              rounded
              color="primary"
            />
            <span v-if="!item.indeterminate" class="notice-percent">
              {{ Math.round(item.percent) }}%
            </span>
          </div>
          <div v-if="item.actions.length" class="notice-actions">
            <v-btn
              v-for="action in item.actions"
              :key="action.id || action.label"
              size="x-small"
              variant="text"
              :color="action.kind === 'danger' ? 'error' : undefined"
              @click="runAction(item, action)"
            >
              <v-icon v-if="action.icon" start size="14">{{ action.icon }}</v-icon>
              {{ action.label }}
            </v-btn>
          </div>
        </div>
        <span v-if="item.count > 1" class="notice-count">{{ item.count }}</span>
        <div class="notice-side">
          <v-btn
            v-if="item.kind === 'progress' && item.state === 'running' && item.cancellable"
            size="x-small"
            variant="text"
            color="error"
            title="取消任务"
            @click="store.cancelProgress(item.id)"
          >
            取消
          </v-btn>
          <span v-else-if="item.kind === 'progress' && item.state === 'cancelling'" class="notice-wait">
            正在取消…
          </span>
          <v-btn
            v-else-if="!isActive(item)"
            icon="mdi-close"
            size="x-small"
            variant="text"
            title="关闭通知"
            @click="store.close(item.id)"
          />
        </div>
      </div>
    </TransitionGroup>
  </Teleport>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNotificationsStore } from '../../../stores/notifications'
import { isTerminalState } from '../lib/model.js'

const GAP = 8
const EDGE = 32

const store = useNotificationsStore()
const hostRef = ref(null)

const ICONS = {
  info: 'mdi-information-outline',
  success: 'mdi-check-circle-outline',
  warning: 'mdi-alert-outline',
  error: 'mdi-alert-circle-outline',
}

function isActive(item) {
  return item.kind === 'progress' && !isTerminalState(item.state)
}

function iconOf(item) {
  if (item.kind === 'progress' && item.state === 'cancelling') return 'mdi-progress-clock'
  if (item.kind === 'progress' && item.state === 'cancelled') return 'mdi-cancel'
  if (item.kind === 'progress' && item.state === 'done') return ICONS.success
  return ICONS[item.level] || ICONS.info
}

async function runAction(item, action) {
  try {
    await action.run({
      id: item.id,
      close: () => store.close(item.id),
      notification: item,
    })
  } catch (err) {
    console.warn('[idex] 通知动作出错', err)
  }
  if (!action.keepOpen && item.kind === 'message') store.close(item.id)
}

function pruneOverflow() {
  const el = hostRef.value?.$el
  if (!el || typeof el.getBoundingClientRect !== 'function') return
  const header = document.querySelector('.v-app-bar')
  const top = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0
  const limit = Math.max(0, (window.innerHeight || 0) - top - EDGE)
  const heights = new Map()
  for (const child of el.children) {
    const id = child.getAttribute('data-notice-id')
    if (id) heights.set(id, child.getBoundingClientRect().height)
  }
  let total = 0
  let count = 0
  for (const item of store.items) {
    const height = heights.get(item.id)
    if (height === undefined) continue
    total += height + (count ? GAP : 0)
    count += 1
  }
  if (total <= limit) return
  const doomed = []
  for (const item of store.items) {
    if (total <= limit) break
    const height = heights.get(item.id)
    if (height === undefined) continue
    doomed.push(item.id)
    total -= height + (count > 1 ? GAP : 0)
    count -= 1
  }
  for (const id of doomed) store.close(id)
}

let scheduled = false
function schedulePrune() {
  if (scheduled) return
  scheduled = true
  nextTick(() => {
    scheduled = false
    pruneOverflow()
  })
}

watch(() => store.items, schedulePrune, { deep: true })
onMounted(() => window.addEventListener('resize', schedulePrune))
onBeforeUnmount(() => window.removeEventListener('resize', schedulePrune))
</script>

<style scoped>
.notice-host {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 3400;
  width: min(380px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: visible;
  pointer-events: none;
}
.notice {
  --notice-accent: rgb(var(--v-theme-info));
  position: relative;
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 10px 10px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-left: 3px solid var(--notice-accent);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  pointer-events: auto;
}
.level-success {
  --notice-accent: rgb(var(--v-theme-ready));
}
.level-warning {
  --notice-accent: rgb(var(--v-theme-warning));
}
.level-error {
  --notice-accent: rgb(var(--v-theme-error));
}
.notice-icon {
  flex: 0 0 auto;
  margin-top: 1px;
  color: var(--notice-accent);
}
.notice-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.notice-title {
  font-size: 0.82rem;
  font-weight: 600;
  line-height: 1.35;
  word-break: break-word;
}
.notice-message {
  font-size: 0.8rem;
  line-height: 1.4;
  word-break: break-word;
}
.notice-title + .notice-message {
  color: rgb(var(--v-theme-on-surface));
}
.notice-detail {
  font-size: 0.72rem;
  line-height: 1.35;
  color: rgb(var(--v-theme-on-surface-variant));
  word-break: break-word;
}
.notice-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 3px;
}
.notice-progress :deep(.v-progress-linear) {
  flex: 1 1 auto;
  min-width: 0;
}
.notice-percent {
  flex: 0 0 auto;
  min-width: 34px;
  text-align: right;
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
  color: rgb(var(--v-theme-on-surface-variant));
}
.notice-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  margin-top: 2px;
  margin-left: -8px;
}
.notice-side {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  min-height: 24px;
}
.notice-wait {
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
  white-space: nowrap;
}
.notice-count {
  position: absolute;
  top: -7px;
  right: -7px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  background: rgb(var(--v-theme-error));
  color: #fff;
  font-size: 0.68rem;
  font-weight: 600;
  line-height: 1;
  box-shadow: 0 0 0 2px rgb(var(--v-theme-surface));
}
.notice-enter-active,
.notice-leave-active {
  transition:
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.notice-enter-from,
.notice-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
.notice-move {
  transition: transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
@media (prefers-reduced-motion: reduce) {
  .notice-enter-active,
  .notice-leave-active,
  .notice-move {
    transition: none;
  }
}
</style>
