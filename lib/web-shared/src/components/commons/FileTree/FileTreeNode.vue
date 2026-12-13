<!--
 * @Author: Himmeltala
 * @Date: 2026-11-13 23:20:04
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\src\components\commons\FileTree\FileTreeNode.vue
 * @Description: 
-->

<template>
  <div class="branch">
    <div
      class="row"
      :class="[rowClass ? rowClass(node) : null, { clickable: pickOnRowClick, 'drag-over': dragOver, picked }]"
      :data-path="key"
      :data-type="node.type"
      :style="{ paddingLeft: 4 + depth * 18 + 'px' }"
      :draggable="movable"
      @click="onRowClick"
      @contextmenu.prevent.stop="onContext"
      @dragstart="onDragStart"
      @dragend="onDragEnd"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <v-btn
        v-if="isDir"
        icon
        size="x-small"
        variant="text"
        class="arrow"
        :title="open ? '收起' : '展开'"
        @click.stop="emit('toggle', key)"
      >
        <v-icon size="16">{{ open ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon>
      </v-btn>
      <span v-else class="arrow-space" />
      <!-- 目录正在读这一层时，用转圈顶替文件夹图标，读完自动复原。 -->
      <v-progress-circular
        v-if="isDir && open && state.loading"
        indeterminate
        :size="14"
        :width="2"
        class="spin"
      />
      <v-icon v-else size="16" :class="isDir ? 'folder' : 'file'" :style="iconStyle">
        {{ icon }}
      </v-icon>
      <slot name="row-before-label" :node="node" :open="open" :state="state" />
      <span class="label" :class="labelClass">{{ nameOf(node) }}</span>
      <slot name="row-after-label" :node="node" :open="open" :state="state" />
    </div>

    <template v-if="isDir && open">
      <p v-if="state.error" class="hint bad">{{ state.error }}</p>
      <template v-else>
        <FileTreeNode
          v-for="child in state.entries"
          :key="keyOf(child)"
          :node="child"
          :depth="depth + 1"
          :expanded="expanded"
          :cache="cache"
          :key-of="keyOf"
          :dir-of="dirOf"
          :name-of="nameOf"
          :icon-of="iconOf"
          :label-class="labelClass"
          :row-class="rowClass"
          :pick-on-row-click="pickOnRowClick"
          :texts="texts"
          :movable="movable"
          :selectable="selectable"
          :selected-keys="selectedKeys"
          @toggle="emit('toggle', $event)"
          @select="emit('select', $event)"
          @pick="emit('pick', $event)"
          @context="emit('context', $event)"
          @drag-start="(node, event) => emit('drag-start', node, event)"
          @drag-end="emit('drag-end')"
          @drop-on="emit('drop-on', $event)"
        >
          <template #row-before-label="scope">
            <slot name="row-before-label" v-bind="scope" />
          </template>
          <template #row-after-label="scope">
            <slot name="row-after-label" v-bind="scope" />
          </template>
        </FileTreeNode>
        <p v-if="state.truncated" class="hint">{{ text.truncated }}</p>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { fileIcon } from '../../../utils/commons/fileIcons.js'

const props = defineProps({
  node: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  expanded: { type: Object, required: true },
  cache: { type: Object, required: true },
  keyOf: { type: Function, required: true },
  dirOf: { type: Function, required: true },
  nameOf: { type: Function, required: true },
  iconOf: { type: Function, default: null },
  labelClass: { type: String, default: '' },
  rowClass: { type: Function, default: null },
  pickOnRowClick: { type: Boolean, default: false },
  // 长按后可拖到别的目录：按住一段时间才开启原生拖动，避免误拖。
  movable: { type: Boolean, default: false },
  texts: { type: Object, default: () => ({}) },
  // 多选：Ctrl/Cmd 点行切换，选中项加虚线框。
  selectable: { type: Boolean, default: false },
  selectedKeys: { type: Object, default: null },
})

const emit = defineEmits(['toggle', 'pick', 'context', 'select', 'drag-start', 'drag-end', 'drop-on'])

// 每层的提示文案由调用方给，这里只兜底。
const DEFAULTS = {
  truncated: '这一层文件太多，只列了前面一部分。',
}
const text = computed(() => ({ ...DEFAULTS, ...props.texts }))
const EMPTY = { loading: false, error: '', entries: [], truncated: false }

const key = computed(() => props.keyOf(props.node))
const isDir = computed(() => props.dirOf(props.node))
const picked = computed(() => !!(props.selectable && props.selectedKeys && props.selectedKeys.has(String(key.value))))

const dragOver = ref(false)

function onDragStart(event) {
  if (!props.movable) {
    event.preventDefault()
    return
  }
  event.dataTransfer.effectAllowed = 'copyMove'
  event.dataTransfer.setData('text/plain', String(key.value))
  emit('drag-start', props.node, event)
}

function onDragEnd() {
  emit('drag-end')
}

// 从系统里拖文件进来是上传，别当成树内移动把它拦在行上。
function externalFiles(event) {
  return [...(event.dataTransfer?.types || [])].includes('Files')
}

function onDragOver(event) {
  if (externalFiles(event)) return
  if (!props.movable || !isDir.value) return
  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  dragOver.value = true
}

function onDragLeave() {
  dragOver.value = false
}

function onDrop(event) {
  if (externalFiles(event)) return
  if (!props.movable || !isDir.value) return
  event.preventDefault()
  event.stopPropagation()
  dragOver.value = false
  emit('drop-on', props.node)
}
const open = computed(() => props.expanded[key.value] === true)
const state = computed(() => props.cache[key.value] || EMPTY)

// 目录也给插件一次机会：state 里带上收起还是展开；没命中再回落到内置文件夹图标。
const iconInfo = computed(() => {
  const name = props.nameOf(props.node)
  const hit = props.iconOf ? props.iconOf(name, { dir: isDir.value, open: open.value }) : null
  if (isDir.value) {
    if (hit && hit.icon) return hit
    return { icon: open.value ? 'mdi-folder-open-outline' : 'mdi-folder-outline', color: '' }
  }
  return hit || fileIcon(name)
})
const icon = computed(() => iconInfo.value.icon)
const iconStyle = computed(() => (iconInfo.value.color ? { color: iconInfo.value.color } : null))

function onRowClick(event) {
  // Ctrl/Cmd 点行只切换多选，不展开也不打开。
  if (props.selectable && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    emit('select', props.node)
    return
  }
  // 只有调用方允许整行响应时才处理：压缩树只认复选框，浏览树整行都能点。
  if (!props.pickOnRowClick) return
  if (isDir.value) emit('toggle', key.value)
  else emit('pick', props.node)
}

function onContext(event) {
  emit('context', { node: props.node, event })
}
</script>

<style scoped>
.branch {
  min-width: 0;
}
.row.drag-over {
  outline: 1px dashed rgb(var(--v-theme-primary));
  outline-offset: -1px;
  background: rgba(var(--v-theme-primary), 0.12);
}
.row {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 28px;
  padding-right: 8px;
  border-radius: 6px;
}
.row:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.row.clickable {
  cursor: pointer;
}
.row.picked {
  outline: 1px dashed rgb(var(--v-theme-primary));
  outline-offset: -1px;
  background: rgba(var(--v-theme-primary), 0.12);
}
.arrow {
  flex: 0 0 auto;
}
.arrow-space {
  flex: 0 0 32px;
}
.folder {
  color: rgb(var(--v-theme-primary));
  flex: 0 0 auto;
}
.spin {
  flex: 0 0 auto;
  margin: 0 1px;
}
.file {
  color: rgb(var(--v-theme-on-surface-variant));
  flex: 0 0 auto;
}
.label {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.84rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hint {
  margin: 2px 0 2px 28px;
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.hint.bad {
  color: rgb(var(--v-theme-error));
}
</style>
