<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 05:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 04:50:00
 * @FilePath: \idex\web\src\features\browse\components\BrowseTree.vue
 * @Description: 左栏目录树：树头、按工作副本或指定目录搜索、结果列表、多选与悬浮信息。
-->
<template>
  <aside
    class="tree"
    :style="{ '--tree-width': `${width}px` }"
    @mouseover="onRowHover"
    @mousemove="onRowMove"
    @click.capture="onTreeClick"
    @mouseleave="cancelHover"
  >
    <div ref="headRef" class="tree-head">
      <div class="tree-tools-row">
        <v-text-field
          ref="searchRef"
          v-model="query"
          density="compact"
          variant="solo-filled"
          rounded="lg"
          flat
          hide-details
          :placeholder="scoped ? `在 ${scope} 中搜索` : '搜索文件名或文件内容'"
          class="search"
          @keyup.enter="runSearch"
          @keydown.esc="clearSearch"
        >
          <template #prepend-inner>
            <span
              class="mode-chip"
              role="button"
              :title="
                mode === 'name'
                  ? '当前按文件名搜索，点击改为搜索文件内容'
                  : '当前按文件内容搜索，点击改为按文件名'
              "
              @click.stop="toggleMode"
            >
              {{ mode === 'name' ? '文件名' : '内容' }}
            </span>
          </template>
        </v-text-field>
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn
              v-bind="menuProps"
              icon="mdi-dots-horizontal"
              size="x-small"
              variant="text"
              class="head-btn"
              title="更多"
              aria-label="更多"
            />
          </template>
          <v-list density="compact" class="more-menu">
            <v-list-item @click="refreshTree">
              <template #prepend>
                <v-icon size="18">mdi-refresh</v-icon>
              </template>
              <v-list-item-title>刷新目录树</v-list-item-title>
            </v-list-item>
            <v-list-item :disabled="!activePath" @click="locateActive">
              <template #prepend>
                <v-icon size="18">mdi-crosshairs-gps</v-icon>
              </template>
              <v-list-item-title>定位当前文件</v-list-item-title>
            </v-list-item>
            <template v-if="scoped">
              <v-divider />
              <v-list-item @click="clearScope">
                <template #prepend>
                  <v-icon size="18">mdi-folder-search-outline</v-icon>
                </template>
                <v-list-item-title>清除搜索范围</v-list-item-title>
              </v-list-item>
            </template>
            <v-divider />
            <v-list-item @click="collapseAll">
              <template #prepend>
                <v-icon size="18">mdi-collapse-all-outline</v-icon>
              </template>
              <v-list-item-title>全部收起</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>
      </div>
      <!-- 右键「在目录中搜索」后钉住范围；点叉回到整个工作副本重搜。 -->
      <div
        v-if="scoped"
        class="scope-bar"
        :title="`只搜这个目录：${scope}`"
      >
        <v-icon size="16" class="scope-icon">mdi-folder-search-outline</v-icon>
        <span class="scope-path">{{ scope }}</span>
        <v-btn
          icon="mdi-close"
          size="x-small"
          variant="text"
          title="在整个工作副本中搜索"
          @click="clearScope"
        />
      </div>
    </div>

    <template v-if="searching">
      <div class="result-head">
        <span v-if="search.loading">正在搜索…</span>
        <span v-else-if="search.error" class="bad">{{ search.error }}</span>
        <span v-else>
          {{ search.matches.length }} 条结果
          <template v-if="search.truncated">，只列了前面一部分</template>
        </span>
      </div>
      <div v-if="!search.loading && !search.error && !search.matches.length" class="search-empty">
        <v-icon size="16">mdi-file-search-outline</v-icon>
        <span>没有找到匹配的文件</span>
      </div>
      <div v-for="row in resultRows" :key="`${row.type}:${row.path}`" class="snode">
        <div
          class="srow"
          :class="{
            dir: row.type === 'dir',
            file: row.type === 'file',
            picked: row.type === 'file' && activePath === row.full,
          }"
          :style="{ paddingLeft: `${4 + row.depth * 18}px` }"
          :title="row.path"
          @click="onResultRow(row)"
        >
          <template v-if="row.type === 'dir'">
            <v-icon size="16" class="sarrow">
              {{ collapsedDirs.has(row.path) ? 'mdi-chevron-right' : 'mdi-chevron-down' }}
            </v-icon>
            <v-icon size="16" class="sfolder" :style="folderIcon(row).color ? { color: folderIcon(row).color } : null">
              {{ folderIcon(row).icon }}
            </v-icon>
          </template>
          <template v-else>
            <span class="sarrow-space" />
            <v-icon size="16" class="sicon" :style="fileIcon(row).color ? { color: fileIcon(row).color } : null">
              {{ fileIcon(row).icon }}
            </v-icon>
          </template>
          <span class="sname">{{ row.name }}</span>
          <span v-if="row.type === 'file' && row.hits.length > 1" class="scount">
            {{ row.hits.length }}
          </span>
        </div>
        <div
          v-for="hit in row.hits || []"
          :key="hit.line"
          class="shit"
          :style="{ paddingLeft: `${4 + row.depth * 18 + 36}px` }"
          @click="openResultHit(row, hit)"
        >
          <span class="shit-line mono">{{ hit.line }}</span>
          <span class="shit-text mono">{{ hit.text }}</span>
        </div>
      </div>
    </template>

    <FileTree
      v-show="!searching"
      :key="ws.id"
      ref="treeRef"
      :loader="loadLayer"
      :root="rootNode"
      :root-path="ws.root"
      :download-of="downloadOf"
      :row-class="rowClass"
      :icon-of="iconOf"
      :extractable="extractablePath"
      :selected="selectedPaths"
      :selection-menu="selectionMenu"
      :extra-menu="treeExtraMenu"
      selectable
      pick-on-row-click
      :texts="treeTexts"
      editable
      copyable
      :pasteable="pasteable"
      refreshable
      movable
      @pick="emit('pick', $event)"
      @action="onTreeAction"
      @select="emit('select', $event)"
      @clear-selection="emit('clear-selection')"
      @drag-start="onTreeDragStart"
    />

    <!-- 悬浮 1.5 秒给的基础信息；位置跟着鼠标指针走，不挡操作。 -->
    <div v-if="hoverInfo.on" class="hover-card" :style="{ left: `${hoverInfo.x}px`, top: `${hoverInfo.y}px` }">
      <template v-if="hoverInfo.loading">正在读取…</template>
      <template v-else-if="hoverInfo.error">{{ hoverInfo.error }}</template>
      <template v-else>
        <div v-for="row in hoverInfo.rows" :key="row.label" class="hover-row">
          <span class="hover-key">{{ row.label }}</span>
          <span class="hover-val" :class="{ mono: row.mono }">{{ row.value }}</span>
        </div>
      </template>
    </div>
  </aside>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { FileTree } from '@toolx/web-shared'
import { api } from '../../../utils/api'
import { extractablePath } from '../lib/browseArchive'
import { useBrowseSearch } from '../composables/useBrowseSearch'
import { useBrowseHover } from '../composables/useBrowseHover'
import { usePreferencesStore } from '../../../stores/preferences'

const props = defineProps({
  ws: { type: Object, required: true },
  activePath: { type: String, default: '' },
  width: { type: Number, default: 300 },
  selectedPaths: { type: Array, default: () => [] },
  selectionMenu: { type: Array, default: () => [] },
  // 拖拽上传时给落点目录描边。
  dragOn: { type: Boolean, default: false },
  dropDir: { type: String, default: '' },
  // 剪贴板里有文件时，目录右键菜单提供粘贴。
  pasteable: { type: Boolean, default: false },
  // 图标解析：文件名 → { icon, color }。
  iconOf: { type: Function, required: true },
  // 插件追加到右键菜单的条目。
  extraMenu: { type: Function, default: null },
})
const emit = defineEmits(['pick', 'action', 'select', 'clear-selection', 'open', 'update:searching'])

const treeRef = ref(null)
const headRef = ref(null)
const searchRef = ref(null)
const preferences = usePreferencesStore()
const { searchMode: mode } = storeToRefs(preferences)
const {
  query,
  searching,
  scope,
  scoped,
  search,
  collapsedDirs,
  resultRows,
  clearSearch,
  toggleResultDir,
  runSearch,
} = useBrowseSearch({ wsId: () => props.ws.id, mode })

// 面板与磁盘同步要知道现在是否在搜索。
watch(searching, (on) => emit('update:searching', on), { immediate: true })

const rootName = computed(
  () => String(props.ws.root || '').replace(/\/+$/, '').split('/').pop() || '/',
)
const rootNode = computed(() => ({ name: rootName.value, path: '', type: 'dir' }))
const loadLayer = (path) => api.tree(props.ws.id, path)
const downloadOf = (node) => api.downloadUrl(props.ws.id, node.path)
const rowClass = (node) => ({
  selected: node.type === 'file' && node.path === props.activePath,
  'drop-target': props.dragOn && node.type === 'dir' && node.path === props.dropDir,
})
const treeTexts = { truncated: '这一层文件太多，只列了前面一部分。' }

const {
  info: hoverInfo,
  onRowHover,
  onRowMove,
  cancel: cancelHover,
  dispose: disposeHover,
} = useBrowseHover({ wsId: () => props.ws.id })

// 搜索结果的图标与主树一致：文件走主题表，目录按展开状态取，没命中回落内置文件夹。
function fileIcon(row) {
  return props.iconOf(String(row.name || row.path), { dir: false }) || { icon: 'mdi-file-outline', color: '' }
}

function folderIcon(row) {
  const open = !collapsedDirs.value.has(row.path)
  return (
    props.iconOf(String(row.name || row.path), { dir: true, open }) || {
      icon: open ? 'mdi-folder-open-outline' : 'mdi-folder-outline',
      color: '',
    }
  )
}

// 不带目录时搜整个工作副本；右键菜单带目录进来就钉住那个范围。
function openSearch(dir = '') {
  scope.value = String(dir || '')
  nextTick(() => {
    const field = searchRef.value && searchRef.value.$el
    const input = field && field.querySelector('input')
    if (input) input.focus()
  })
}

// 放开范围：目录不变，查询按整个工作副本重搜。
function clearScope() {
  scope.value = ''
  nextTick(() => {
    const field = searchRef.value && searchRef.value.$el
    const input = field && field.querySelector('input')
    if (input) input.focus()
  })
}

// 插件的右键条目后面补上「在目录中搜索」；插件报错不影响这一项。
function treeExtraMenu(node, info) {
  let items = []
  if (typeof props.extraMenu === 'function') {
    try {
      items = props.extraMenu(node, info) || []
    } catch (err) {
      console.warn('[BrowseTree] extraMenu 出错', err)
    }
  }
  if (info && info.dir) {
    items.push({ action: 'search-dir', label: '在目录中搜索', icon: 'mdi-folder-search-outline' })
  }
  return items
}

// 范围搜索留在这里处理，其余动作照旧交给面板。
function onTreeAction(payload) {
  if (payload && payload.action === 'search-dir') {
    openSearch(String((payload.node && payload.node.path) || ''))
    return
  }
  emit('action', payload)
}

// 搜索范围做成输入框里的一枚按钮，换模式后把焦点放回输入框，查询会按新范围重搜。
function toggleMode() {
  mode.value = mode.value === 'name' ? 'content' : 'name'
  nextTick(() => {
    const field = searchRef.value && searchRef.value.$el
    const input = field && field.querySelector('input')
    if (input) input.focus()
  })
}

// 清掉查询并退出范围搜索，回到目录树。
function closeSearch() {
  clearSearch()
}

// 全局快捷键投递搜索请求，进入资源管理器后由这里消费。
watch(
  () => preferences.pendingSearch,
  (request) => {
    if (!request) return
    mode.value = request.mode
    preferences.pendingSearch = null
    openSearch()
  },
  { immediate: true },
)

// 点目录行收起或展开，点文件行开到第一处命中，点命中行开到那一行。
function onResultRow(row) {
  if (row.type === 'dir') {
    toggleResultDir(row.path)
    return
  }
  const hit = row.hits[0]
  emit('open', { name: row.name, path: row.full, size: row.size, line: hit ? hit.line : 0 })
}

function openResultHit(row, hit) {
  emit('open', { name: row.name, path: row.full, size: row.size, line: hit.line })
}

// 拖出资源管理器时带上绝对路径；拖的是多选里的一项就带上全部选中项。
function onTreeDragStart(node, event) {
  const path = String((node && node.path) || '')
  if (!path) return
  const root = String(props.ws.root || '').replace(/\/+$/, '')
  const paths = props.selectedPaths.includes(path) ? props.selectedPaths : [path]
  event.dataTransfer?.setData('text/plain', paths.map((rel) => `${root}/${rel}`).join('\n'))
}

// 不按 Ctrl 点树里的任何一行，都先清掉多选再走原来的打开/展开。
function onTreeClick(event) {
  if (event.ctrlKey || event.metaKey) return
  emit('clear-selection')
}

function collapseAll() {
  treeRef.value?.collapseAll()
}

function refreshTree() {
  treeRef.value?.reloadExpanded()
}

function parentDir(path) {
  const text = String(path || '')
  const at = text.lastIndexOf('/')
  return at < 0 ? '' : text.slice(0, at)
}

async function locateActive() {
  const path = String(props.activePath || '')
  if (!path) return
  if (searching.value) clearSearch()
  await nextTick()
  await treeRef.value?.reveal(parentDir(path))
  if (props.activePath !== path) return
  await nextTick()
  const inset = (headRef.value?.offsetHeight || 0) + 4
  if (!treeRef.value?.scrollTo(path, inset)) {
    await nextTick()
    treeRef.value?.scrollTo(path, inset)
  }
}

onBeforeUnmount(disposeHover)

// 面板沿用原来的 treeRef.xxx() 调用，这里转给内部共用树组件。
defineExpose({
  openSearch,
  closeSearch,
  reloadDir: (...args) => treeRef.value?.reloadDir(...args),
  reloadSubtree: (...args) => treeRef.value?.reloadSubtree(...args),
  reloadDirs: (...args) => treeRef.value?.reloadDirs(...args),
  reloadExpanded: () => treeRef.value?.reloadExpanded(),
  reveal: (...args) => treeRef.value?.reveal(...args),
  scrollTo: (path) => treeRef.value?.scrollTo(path, (headRef.value?.offsetHeight || 0) + 4),
  collapseAll,
  expandedKeys: () => treeRef.value?.expandedKeys(),
  restoreExpanded: (...args) => treeRef.value?.restoreExpanded(...args),
})
</script>

<style scoped>
.tree {
  width: var(--tree-width, 300px);
  flex: 0 0 var(--tree-width, 300px);
  overflow: auto;
  padding: 0 4px 4px;
}
.tree :deep(.row.selected) {
  background: rgba(var(--v-theme-primary), 0.16);
}
.tree :deep(.row.selected:hover) {
  background: rgba(var(--v-theme-primary), 0.22);
}
.tree-head {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0 -4px 4px;
  padding: 6px 8px 4px;
  background: rgb(var(--v-theme-surface));
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.tree-tools-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.head-btn {
  flex: 0 0 auto;
  opacity: 0.86;
}
.head-btn:hover {
  opacity: 1;
}
.search {
  flex: 1 1 auto;
  min-width: 0;
}
.search :deep(.v-field) {
  --v-input-control-height: 32px;
  min-height: 32px;
}
.search :deep(.v-field__input) {
  min-height: 32px;
  padding-top: 0;
  padding-bottom: 0;
  font-size: 0.78rem;
}
.more-menu {
  min-width: 216px;
}
.mode-chip {
  display: inline-flex;
  align-items: center;
  height: 22px;
  margin-inline-end: 2px;
  padding: 0 8px;
  border-radius: 11px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  font-size: 0.7rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}
.mode-chip:hover {
  background: rgba(var(--v-theme-primary), 0.18);
}
.scope-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 2px 2px 2px 8px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.76rem;
}
.scope-icon {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-primary));
}
.scope-path {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: rgb(var(--v-theme-primary));
}
.scope-bar .v-btn {
  flex: 0 0 auto;
}
.result-head {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 8px 12px 4px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  background: rgb(var(--v-theme-surface));
  font-size: 0.74rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.result-head .bad {
  color: rgb(var(--v-theme-error));
}
.search-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 16px 8px;
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.snode {
  padding: 0 4px;
}
.srow {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 28px;
  padding-right: 8px;
  border-radius: 6px;
  font-size: 0.84rem;
  cursor: pointer;
}
.srow:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.srow.picked {
  outline: 1px dashed rgb(var(--v-theme-primary));
  outline-offset: -1px;
  background: rgba(var(--v-theme-primary), 0.12);
}
.srow.dir {
  font-size: 0.84rem;
  font-weight: 400;
  color: inherit;
}
.sarrow {
  flex: 0 0 auto;
}
.sarrow-space {
  flex: 0 0 16px;
}
.sfolder {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-primary));
}
.sicon {
  flex: 0 0 auto;
}
.sname {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.scount {
  flex: 0 0 auto;
  min-width: 18px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-size: 0.64rem;
  line-height: 16px;
  text-align: center;
  color: rgb(var(--v-theme-on-surface-variant));
}
.shit {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 1px 2px 1px 12px;
  padding: 2px 8px 2px 4px;
  border-left: 2px solid rgba(var(--v-theme-primary), 0.22);
  border-radius: 0 6px 6px 0;
  font-size: 0.74rem;
  cursor: pointer;
}
.shit:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.shit-line {
  flex: 0 0 auto;
  min-width: 2.2em;
  text-align: right;
  color: rgb(var(--v-theme-on-surface-variant));
  opacity: 0.8;
}
.shit-text {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: rgb(var(--v-theme-on-surface));
}
.hover-card {
  position: fixed;
  z-index: 30;
  width: 280px;
  max-height: 220px;
  overflow: hidden;
  padding: 8px 8px;
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant));
  pointer-events: none;
}
.hover-row {
  display: flex;
  gap: 8px;
  line-height: 1.5;
}
.hover-key {
  flex: 0 0 56px;
}
.hover-val {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgb(var(--v-theme-on-surface));
}
</style>
