<!--
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\log\components\CommitList.vue
 * @Description: 提交列表：提交号、作者、时间、说明、分支标签与时间线，外加多选导出与加载更多。
-->

<template>
  <aside class="revs" :style="{ '--list-width': `${listWidth}px` }">
    <EmptyState
      v-if="!loading && !entries.length"
      icon="mdi-history"
      :icon-size="40"
      title="还没有提交记录"
    />
    <div
      v-for="entry in entries"
      :key="entry.revision"
      class="revitem"
      :class="{
        active: current && current.revision === entry.revision,
        incoming: !entry.local,
      }"
      @click="$emit('select', entry)"
    >
      <svg
        v-if="lineOf(entry)"
        class="graph"
        :style="{ width: `${graphWidth}px` }"
        aria-hidden="true"
      >
        <template v-for="seg in lineOf(entry).segments" :key="seg.key">
          <path
            v-if="seg.d"
            :d="seg.d"
            :stroke="seg.color"
            fill="none"
            stroke-width="1.6"
            stroke-linecap="round"
          />
          <line
            v-else
            :x1="seg.x1"
            :y1="seg.y1"
            :x2="seg.x2"
            :y2="seg.y2"
            :stroke="seg.color"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </template>
        <circle :cx="lineOf(entry).x" :cy="DOT_Y" r="3.6" :fill="lineOf(entry).color" />
      </svg>
      <div class="revbody" :style="caps.commitGraph ? { paddingLeft: `${graphWidth}px` } : null">
        <div class="line1">
          <label v-if="pickMode" class="pick" @click.stop>
            <input
              type="checkbox"
              :checked="picked.has(entry.revision)"
              @change="$emit('toggle-pick', entry)"
            />
          </label>
          <span class="rev mono">{{ revLabel(entry.revision) }}</span>
          <span class="author">{{ entry.author || '（无作者）' }}</span>
          <span class="date">{{ formatDateTime(entry.date) }}</span>
        </div>
        <div class="msg">{{ firstLine(entry.message) }}</div>
        <div v-if="refsOf(entry).length || stateOf(entry)" class="refs">
          <span
            v-for="mark in refsOf(entry)"
            :key="mark.text"
            class="ref"
            :class="mark.kind"
            :title="mark.title"
          >
            <v-icon size="11">{{ mark.icon }}</v-icon>{{ mark.text }}
          </span>
          <span
            v-if="stateOf(entry)"
            class="ref"
            :class="stateOf(entry).kind"
            :title="stateOf(entry).title"
          >
            <v-icon size="11">{{ stateOf(entry).icon }}</v-icon>{{ stateOf(entry).text }}
          </span>
        </div>
      </div>
    </div>
    <div v-if="entries.length && !exhausted" class="more">
      <v-btn size="small" variant="text" color="primary" :loading="moreLoading" @click="$emit('more')">
        加载更多
      </v-btn>
    </div>
  </aside>
</template>

<script setup>
import { EmptyState } from '@toolx/web-shared/layouts'
import { formatDateTime } from '@toolx/web-shared/format'
import { firstLine } from '../../../utils/format'
import { DOT_Y } from '../lib/gitGraph'

defineProps({
  entries: { type: Array, default: () => [] },
  current: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  exhausted: { type: Boolean, default: false },
  moreLoading: { type: Boolean, default: false },
  pickMode: { type: Boolean, default: false },
  picked: { type: Object, default: () => new Set() },
  caps: { type: Object, required: true },
  listWidth: { type: Number, default: 320 },
  graphWidth: { type: Number, default: 0 },
  lineOf: { type: Function, required: true },
  refsOf: { type: Function, required: true },
  stateOf: { type: Function, required: true },
  revLabel: { type: Function, required: true },
})

defineEmits(['select', 'toggle-pick', 'more'])
</script>

<style scoped>
.revs {
  width: var(--list-width, 320px);
  flex: 0 0 var(--list-width, 320px);
  overflow: auto;
}
.revitem {
  position: relative;
  padding: 8px 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  cursor: pointer;
}
.graph {
  position: absolute;
  top: 0;
  left: 6px;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.revbody {
  min-width: 0;
}
.revitem:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.revitem.active {
  background: rgba(var(--v-theme-primary), 0.14);
}
.revitem.incoming {
  box-shadow: inset 2px 0 0 rgb(var(--v-theme-modified));
}
.more {
  display: flex;
  justify-content: center;
  padding: 4px 0 12px;
}
.line1 {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.pick {
  display: inline-flex;
  align-items: center;
  align-self: center;
  cursor: pointer;
}
.pick input {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: rgb(var(--v-theme-primary));
  cursor: pointer;
}
.rev {
  font-size: 0.78rem;
  font-weight: 600;
  color: rgb(var(--v-theme-primary));
}
.refs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 3px;
}
.ref {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 4px;
  border-radius: 6px;
  font-size: 0.66rem;
  line-height: 1.6;
  white-space: nowrap;
}
.ref.head {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.12);
}
.ref.upstream {
  color: rgb(var(--v-theme-on-surface-variant));
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.ref.pending {
  color: rgb(var(--v-theme-modified));
  background: rgba(var(--v-theme-modified), 0.12);
}
.ref.local {
  color: rgb(var(--v-theme-on-surface-variant));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.22);
}
.ref.tag {
  color: rgb(var(--v-theme-modified));
  border: 1px solid rgba(var(--v-theme-modified), 0.4);
}
.author {
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface));
}
.date {
  font-size: 0.7rem;
  color: rgb(var(--v-theme-on-surface-variant));
  margin-left: auto;
  white-space: nowrap;
}
.msg {
  margin-top: 2px;
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
