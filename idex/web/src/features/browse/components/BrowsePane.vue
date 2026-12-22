<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 05:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \idex\web\src\features\browse\components\BrowsePane.vue
 * @Description: 单个页签的内容区：插件预览、过大文件占位或编辑器；具体能力由父组件打包传入。
-->
<template>
  <div class="pane">
    <component
      :is="viewer.component"
      v-if="mode === 'viewer' && viewer"
      :key="`preview:${tab.path}`"
      :url="viewer.url"
      :name="tab.name"
      :path="tab.path"
      :size="tab.size"
      :settings="viewer.settings"
      :services="viewer.services"
      @source="emit('source')"
    />
    <EmptyState
      v-else-if="mode === 'held' && held"
      icon="mdi-file-hidden"
      :icon-size="28"
      :path="tab.path"
      :hint="`这个文件有 ${formatBytes(held.size)}，超过 ${formatBytes(held.max)} 的预览上限，默认不加载。`"
      action="下载文件"
      action-icon="mdi-download"
      @action="emit('download')"
    />
    <FilePane
      v-else-if="mode === 'editor'"
      :ref="(el) => editor.setEditor(tab.path, el)"
      :root-name="editor.rootName"
      :size="editor.size"
      :loader="editor.loader"
      :saver="editor.saver"
      :before-save="editor.beforeSave"
      :initial-mode="editor.initialMode"
      :handlers="editor.handlers"
      :editor="editor"
      :services="editor.services"
      @mode-change="emit('mode-change', $event)"
      @saved="emit('saved', $event)"
      @dirty="emit('dirty', tab.path, $event)"
      @edit="emit('edit', $event)"
      @definition="emit('definition', $event)"
      @menu="emit('menu', $event)"
      @rename="emit('rename', $event)"
      @caret="emit('caret', $event)"
      @hover="emit('hover', $event)"
      @hover-end="emit('hover-end')"
      @diffhunk="emit('diffhunk', $event)"
    >
      <template v-if="editor.headAction" #head-actions>
        <v-btn size="small" variant="text" color="primary" @click="emit('source')">
          {{ editor.headAction }}
        </v-btn>
      </template>
      <template #editor="{ value, update, register, touch }">
        <CodeEditorShell
          :model-value="value"
          @update:model-value="update"
          :path="tab.path"
          :minimap="editor.settings.minimap"
          :minimap-width="editor.settings.minimapWidth"
          :minimap-text-opacity="editor.settings.minimapTextOpacity"
          :minimap-row="editor.settings.minimapRow"
          :minimap-syntax="editor.settings.minimapSyntax"
          :register="register"
          :markers="editor.markers"
          :diff="editor.diff"
          :active="editor.active"
          :can-define="editor.canDefine"
          v-bind="editor.viewProps"
          @definition="emit('definition', $event)"
          @menu="emit('menu', $event)"
          @rename="emit('rename', $event)"
          @caret="emit('caret', $event)"
          @edit="touch(); emit('edit', $event)"
          @hover="emit('hover', $event)"
          @hover-end="emit('hover-end')"
          @diffhunk="emit('diffhunk', $event)"
        />
      </template>
    </FilePane>
  </div>
</template>

<script setup>
import { EmptyState } from '@toolx/web-shared/layouts'
import { formatBytes } from '@toolx/web-shared/format'
import FilePane from '../../editor/file-pane/FilePane.vue'
import CodeEditorShell from '../../editor/components/CodeEditorShell.vue'

defineProps({
  tab: { type: Object, required: true },
  // viewer / held / editor 三种渲染形态。
  mode: { type: String, default: 'editor' },
  // { component, url, settings, services }
  viewer: { type: Object, default: null },
  // { size, max }
  held: { type: Object, default: null },
  // 编辑器需要的一组能力与数据：加载、保存、图标、行级标记与事件。
  editor: { type: Object, default: () => ({}) },
})
const emit = defineEmits([
  'source',
  'download',
  'mode-change',
  'saved',
  'dirty',
  'edit',
  'definition',
  'menu',
  'rename',
  'caret',
  'hover',
  'hover-end',
  'diffhunk',
])
</script>

<style scoped>
.pane {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
</style>
