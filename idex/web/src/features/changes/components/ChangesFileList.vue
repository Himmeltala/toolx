<!--
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\changes\components\ChangesFileList.vue
 * @Description: 变更文件列表：分组、目录树与平铺切换、行内暂存或纳入动作，只渲染传进来的行。
-->

<template>
  <aside class="files">
    <div class="list-head">
      <v-spacer />
      <v-btn-toggle
        :model-value="mode"
        variant="text"
        divided
        mandatory
        class="modes"
        @update:model-value="$emit('update:mode', $event)"
      >
        <v-btn value="flat" size="x-small" icon="mdi-view-list-outline" title="平铺列表" />
        <v-btn value="tree" size="x-small" icon="mdi-file-tree-outline" title="目录树" />
      </v-btn-toggle>
    </div>
    <EmptyState
      v-if="!loading && empty"
      icon="mdi-source-branch"
      :icon-size="44"
      title="工作副本是干净的"
      hint="没有未提交的变更。"
    />
    <div v-for="group in groups" :key="group.key" class="group">
      <div class="group-head">
        <span class="group-title">{{ group.title }}</span>
        <span class="count">{{ group.count }}</span>
        <v-spacer />
        <v-btn
          v-if="group.action"
          size="x-small"
          icon
          variant="text"
          :title="group.action"
          :loading="group.busy"
          :disabled="!group.count"
          @click="$emit('group-action', group)"
        >
          <v-icon>{{ group.icon }}</v-icon>
        </v-btn>
      </div>
      <ul>
        <li
          v-for="row in group.rows"
          :key="row.kind + ':' + row.path"
          class="item"
          :class="{ active: row.active }"
          :style="{ paddingLeft: 8 + row.depth * 16 + 'px' }"
          :title="row.kind === 'dir' ? row.path : null"
          @click="row.kind === 'dir' ? $emit('toggle-dir', group, row.path) : $emit('pick', row.file, group)"
          @contextmenu.prevent.stop="
            row.kind === 'dir' ? null : $emit('menu', row.file, group, $event)
          "
        >
          <template v-if="row.kind === 'dir'">
            <v-icon size="16" class="chev">
              {{ row.collapsed ? 'mdi-chevron-right' : 'mdi-chevron-down' }}
            </v-icon>
            <v-icon size="16" class="dir-icon">
              {{ row.collapsed ? 'mdi-folder-outline' : 'mdi-folder-open-outline' }}
            </v-icon>
            <span class="dir-name" :title="row.path">{{ row.name }}</span>
            <span class="dir-count">{{ row.count }}</span>
          </template>
          <template v-else>
            <span class="letter" :style="{ color: row.tone }">{{ row.letter }}</span>
            <v-icon
              size="16"
              class="ficon"
              :style="row.icon.color ? { color: row.icon.color } : null"
            >
              {{ row.icon.icon }}
            </v-icon>
            <div class="names">
              <div class="name mono" :title="row.path">{{ row.name }}</div>
              <div v-if="mode === 'flat' && row.dir" class="dir mono" :title="row.path">
                {{ row.dir }}
              </div>
            </div>
            <v-icon
              v-if="row.marked"
              size="14"
              class="held"
              title="默认不渲染，点开才加载差异"
            >
              mdi-eye-off-outline
            </v-icon>
            <v-btn
              v-if="row.action"
              size="x-small"
              variant="text"
              class="row-action"
              :title="row.action.title"
              :loading="row.busy"
              @click.stop="$emit('row-action', group, row.file)"
            >
              <v-icon size="16">{{ row.action.icon }}</v-icon>
            </v-btn>
          </template>
        </li>
      </ul>
    </div>
  </aside>
</template>

<script setup>
import { EmptyState } from '@toolx/web-shared/layouts'

defineProps({
  groups: { type: Array, default: () => [] },
  mode: { type: String, default: 'flat' },
  loading: { type: Boolean, default: false },
  empty: { type: Boolean, default: false },
})

defineEmits(['update:mode', 'pick', 'menu', 'group-action', 'row-action', 'toggle-dir'])
</script>

<style scoped>
.files {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
  scrollbar-gutter: stable;
}
.files > .group {
  flex: 0 0 auto;
}
.files ul {
  list-style: none;
  margin: 0;
  padding: 4px;
}
.group + .group {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.list-head {
  display: flex;
  align-items: center;
  padding: 0;
}
.list-head :deep(.v-btn),
.list-head :deep(.v-btn-toggle) {
  height: 24px !important;
  min-height: 24px;
}
.group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 2px;
}
.group-head :deep(.v-btn__prepend .v-icon) {
  font-size: 16px;
  width: 16px;
  height: 16px;
}
.group-head :deep(.v-btn__prepend) {
  margin-inline-end: 2px;
}
.group-title {
  font-size: 0.75rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}
.count {
  font-size: 0.75rem;
  color: rgb(var(--v-theme-on-surface-variant));
  white-space: nowrap;
}
.item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 6px;
  cursor: pointer;
  min-height: 30px;
}
.item:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.item.active {
  background: rgba(var(--v-theme-primary), 0.14);
}
.row-action {
  flex: 0 0 auto;
  min-width: 26px;
  padding: 0 4px;
  opacity: 0;
}
.item:hover .row-action,
.item.active .row-action,
.row-action:focus-visible {
  opacity: 1;
}
.chev {
  flex: 0 0 16px;
  color: rgb(var(--v-theme-on-surface-variant));
}
.dir-icon {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-primary));
}
.dir-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dir-count {
  flex: 0 0 auto;
  min-width: 18px;
  padding: 0 4px;
  border-radius: 9px;
  text-align: center;
  font-size: 0.68rem;
  color: rgb(var(--v-theme-on-surface-variant));
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.letter {
  flex: 0 0 16px;
  text-align: center;
  font-weight: 600;
  font-size: 0.8rem;
}
.ficon {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-on-surface-variant));
}
.names {
  flex: 1 1 auto;
  min-width: 0;
}
.name {
  font-size: 0.8rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dir {
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.held {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
