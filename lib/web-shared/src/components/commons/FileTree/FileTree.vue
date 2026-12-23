<!--
 * @Author: Himmeltala
 * @Date: 2026-11-23 23:09:19
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 04:50:00
 * @FilePath: \lib\web-shared\src\components\commons\FileTree\FileTree.vue
 * @Description: 通用文件树：按节点渲染目录与文件，展开、选择与懒加载交给调用方。
-->

<template>
  <div ref="rootRef" class="file-tree">
    <template v-if="root">
      <FileTreeNode
        :node="root"
        :depth="0"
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
        :selected-keys="selectedSet"
        @toggle="toggle"
        @select="emit('select', $event)"
        @pick="emit('pick', $event)"
        @context="openMenu"
        @drag-start="onDragStart"
        @drag-end="onDragEnd"
        @drop-on="onDropOn"
      >
        <template #row-before-label="scope">
          <slot name="row-before-label" v-bind="scope" />
        </template>
        <template #row-after-label="scope">
          <slot name="row-after-label" v-bind="scope" />
        </template>
      </FileTreeNode>
    </template>

    <template v-else>
      <!-- 第一层还在读：转个圈，不用文字。 -->
      <div v-if="rootState.loading" class="root-loading">
        <v-progress-circular indeterminate :size="14" :width="2" />
      </div>
      <p v-else-if="rootState.error" class="hint bad">{{ rootState.error }}</p>
      <template v-else>
        <FileTreeNode
          v-for="node in rootState.entries"
          :key="keyOf(node)"
          :node="node"
          :depth="0"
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
          :selected-keys="selectedSet"
          @toggle="toggle"
          @select="emit('select', $event)"
          @pick="emit('pick', $event)"
          @context="openMenu"
          @drag-start="onDragStart"
          @drag-end="onDragEnd"
          @drop-on="onDropOn"
        >
          <template #row-before-label="scope">
            <slot name="row-before-label" v-bind="scope" />
          </template>
          <template #row-after-label="scope">
            <slot name="row-after-label" v-bind="scope" />
          </template>
        </FileTreeNode>
        <p v-if="rootState.truncated" class="hint">{{ text.truncated }}</p>
      </template>
    </template>

      <ContextMenu
      v-model="menu.open"
      :x="menu.x"
      :y="menu.y"
      :items="menuItems"
      @select="run"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import FileTreeNode from './FileTreeNode.vue'
import ContextMenu from '../../../feedbacks/commons/ContextMenu.vue'
import { copyText } from '../../../utils/commons/clipboard.js'

const props = defineProps({
  loader: { type: Function, required: true },
  // 传根节点就在树顶显示这一行（调用方自己给名字与空键），不传就直接列第一层。
  root: { type: Object, default: null },
  keyOf: { type: Function, default: (node) => node.path },
  dirOf: { type: Function, default: (node) => node.type === 'dir' },
  nameOf: { type: Function, default: (node) => node.name },
  // 文件图标解析，返回 { icon, color }；不传用共享库的默认图标表。
  iconOf: { type: Function, default: null },
  labelClass: { type: String, default: '' },
  rowClass: { type: Function, default: null },
  pickOnRowClick: { type: Boolean, default: false },
  // 面板没显示时不读目录，切过来才拉第一层。
  active: { type: Boolean, default: true },
  // 工作区根的绝对路径，有了才显示「复制绝对路径」。
  rootPath: { type: String, default: '' },
  // 节点的下载地址，返回空串表示这一侧不支持下载。
  downloadOf: { type: Function, default: null },
  // 打开右键菜单里的新建、改名、删除；具体怎么做由调用方接 action 事件处理。
  editable: { type: Boolean, default: false },
  // 树读的是磁盘目录时，菜单里加「刷新」，由调用方重读这一层。
  refreshable: { type: Boolean, default: false },
  // 菜单里提供复制；剪贴板里有内容时目录菜单再提供粘贴，具体动作交给调用方接 action。
  copyable: { type: Boolean, default: false },
  pasteable: { type: Boolean, default: false },
  // 长按节点可拖到别的目录，松手后由调用方执行移动。
  movable: { type: Boolean, default: false },
  texts: { type: Object, default: () => ({}) },
  // 传一个判定函数：节点是压缩包时返回真，右键菜单才多出「解压」。
  extractable: { type: Function, default: null },
  // 多选：按住 Ctrl 点行切换选中；右键选中的行给出调用方准备的多选菜单。
  selectable: { type: Boolean, default: false },
  selected: { type: Array, default: () => [] },
  selectionMenu: { type: Array, default: () => [] },
  // 宿主追加的菜单项：收 (node, { dir, selected })，返回带 action/label/run 的条目。
  extraMenu: { type: Function, default: null },
})

const emit = defineEmits(['pick', 'action', 'select', 'clear-selection', 'drag-start'])

const DEFAULTS = {
  truncated: '这一层文件太多，只列了前面一部分。',
  copyRel: '复制相对路径',
  copyAbs: '复制绝对路径',
  copy: '复制',
  paste: '粘贴',
  downloadFile: '下载文件',
  downloadDir: '下载目录',
  copied: '已复制',
  newFile: '新建文件',
  newDir: '新建目录',
  upload: '上传文件',
  compress: '压缩为 zip',
  extract: '解压',
  props: '属性',
  rename: '重命名',
  delete: '删除',
  refresh: '刷新',
}
const text = computed(() => ({ ...DEFAULTS, ...props.texts }))
const EMPTY = { loading: false, error: '', entries: [], truncated: false }

// 展开状态与读过的孩子各存一份，节点自己不带副本。
const expanded = reactive({})
const cache = reactive({})
const started = ref(false)
const rootRef = ref(null)

const rootKey = computed(() => (props.root ? props.keyOf(props.root) : ''))
const selectedSet = computed(() => new Set(props.selected.map(String)))
const rootState = computed(() => cache[rootKey.value] || EMPTY)

async function load(key, force = false) {
  if (!force && cache[key]) return
  const existing = cache[key]
  // 已有内容的目录后台重读：保留旧行到新数据回来，不闪 loading。
  const silent = force && !!existing && !existing.error
  if (!existing) cache[key] = { loading: false, error: '', entries: [], truncated: false }
  const state = cache[key]
  if (!silent) state.loading = true
  state.error = ''
  try {
    const data = await props.loader(key)
    state.entries = data.entries || []
    state.truncated = data.truncated || false
  } catch (err) {
    state.error = err.message
    state.entries = []
  } finally {
    state.loading = false
  }
}

function toggle(key) {
  expanded[key] = !expanded[key]
  if (expanded[key]) load(key)
}

// 从根往下逐层展开到指定路径，搜索命中与面包屑都走这里。
async function reveal(key) {
  expanded[rootKey.value] = true
  await load(rootKey.value)
  let prefix = rootKey.value
  for (const seg of String(key || '').split('/').filter(Boolean)) {
    prefix = prefix ? `${prefix}/${seg}` : seg
    await load(prefix)
    expanded[prefix] = true
  }
}

// 展开到哪些目录可以整份取出、放回：调用方换走再回来时接着摊开原来的层次。
function expandedKeys() {
  return Object.keys(expanded).filter((key) => expanded[key])
}

async function restoreExpanded(keys) {
  const list = Array.isArray(keys) ? keys : []
  await Promise.all(
    list.map(async (key) => {
      expanded[key] = true
      await load(key)
    })
  )
}

// 一键收起：除了根，展开过的目录都合上；读过的孩子还留在缓存里，再展开不用重读。
function collapseAll() {
  for (const key of Object.keys(expanded)) expanded[key] = false
  expanded[rootKey.value] = true
}

// 全量重读：展开状态一并清掉，回到只看第一层。
function reload() {
  for (const key of Object.keys(cache)) delete cache[key]
  for (const key of Object.keys(expanded)) delete expanded[key]
  expanded[rootKey.value] = true
  load(rootKey.value)
}

async function reloadDir(key) {
  await load(key, true)
}

// 重读这个目录和它下面所有展开过的层；收起的分支留着缓存，展开时再读。
async function reloadSubtree(key) {
  const prefix = String(key || '')
  const keys = [prefix]
  for (const item of Object.keys(expanded)) {
    if (!expanded[item] || keys.includes(item)) continue
    if (prefix && item !== prefix && !item.startsWith(prefix + '/')) continue
    keys.push(item)
  }
  await Promise.all(keys.map((item) => load(item, true)))
}

// 外部变化后重读：只动正在展开的层，折叠层的缓存与整棵树的展开状态都留着。
async function reloadExpanded() {
  const keys = Object.keys(expanded).filter((key) => expanded[key])
  await Promise.all(keys.map((key) => load(key, true)))
}

// 只知道哪几处变了：重读这些路径所在的层，折叠着的目录不用管。
async function reloadDirs(keys) {
  const wanted = new Set(Array.isArray(keys) ? keys : [])
  wanted.add(rootKey.value)
  const list = [...wanted].filter((key) => key === rootKey.value || expanded[key])
  await Promise.all(list.map((key) => load(key, true)))
}

// 把某一行滚进视口：切换页签时左侧树跟着定位，行按路径找，不用拼选择器。
// topInset 留给宿主的吸顶栏，避免目标行滚到吸顶栏下面看不见。
function scrollTo(key, topInset = 0) {
  const rows = rootRef.value ? rootRef.value.querySelectorAll('[data-path]') : []
  for (const row of rows) {
    if (row.dataset.path !== key) continue
    let scroller = row.parentElement
    while (scroller) {
      const style = getComputedStyle(scroller)
      if (/(auto|scroll)/.test(style.overflowY)) break
      scroller = scroller.parentElement
    }
    if (!scroller) {
      row.scrollIntoView({ block: 'nearest' })
      return true
    }
    const box = scroller.getBoundingClientRect()
    const rect = row.getBoundingClientRect()
    const top = box.top + topInset
    const bottom = box.bottom
    if (rect.top < top) scroller.scrollTop -= top - rect.top
    else if (rect.bottom > bottom) scroller.scrollTop += rect.bottom - bottom
    return true
  }
  return false
}

async function refreshAll() {
  await Promise.all(Object.keys(cache).map((key) => load(key, true)))
}

function activate() {
  if (!props.active || started.value) return
  started.value = true
  expanded[rootKey.value] = true
  load(rootKey.value)
}

if (props.active) activate()
onMounted(activate)
watch(
  () => props.active,
  (on) => {
    if (on) activate()
  },
)

const menu = reactive({ open: false, x: 0, y: 0, node: null, copied: '' })

// 拖动：节点只报落点，能不能落、怎么移由这里判断，再交给调用方。
const dragging = ref(null)

function parentOf(key) {
  const index = key.lastIndexOf('/')
  return index < 0 ? '' : key.slice(0, index)
}

function onDragStart(node, event) {
  dragging.value = node
  emit('drag-start', node, event)
}

function onDragEnd() {
  dragging.value = null
}

function onDropOn(target) {
  const source = dragging.value
  dragging.value = null
  if (!source || !target || !props.dirOf(target)) return
  const srcKey = String(props.keyOf(source) || '')
  const destKey = String(props.keyOf(target) || '')
  // 根不能拖动；原地放、放进自身子树都不做事。
  if (!srcKey || srcKey === destKey) return
  if (destKey === parentOf(srcKey)) return
  if (destKey.startsWith(srcKey + '/')) return
  emit('action', { action: 'move', node: source, dir: destKey })
}
let copyTimer = 0

const relativePath = computed(() => (menu.node ? String(props.keyOf(menu.node) || '') : ''))
const absolutePath = computed(() => {
  if (!menu.node || !props.rootPath) return ''
  const root = props.rootPath.replace(/\/+$/, '')
  const rel = relativePath.value
  return rel ? `${root}/${rel}` : root
})
const isDirNode = computed(() => (menu.node ? props.dirOf(menu.node) : false))

function openMenu({ node, event }) {
  if (props.selectable && !selectedSet.value.has(String(props.keyOf(node)))) {
    emit('clear-selection')
  }
  menu.node = node
  menu.copied = ''
  menu.x = event.clientX
  menu.y = event.clientY
  menu.open = true
}

// 宿主追加的菜单项，按当前右键的节点算；一个出错不影响内置项。
const extraItems = computed(() => {
  if (typeof props.extraMenu !== 'function' || !menu.node) return []
  try {
    const list = props.extraMenu(menu.node, {
      dir: isDirNode.value,
      selected: selectedSet.value.size,
    })
    return Array.isArray(list) ? list.filter((item) => item && item.action && item.label) : []
  } catch (err) {
    console.warn('[FileTree] extraMenu 出错', err)
    return []
  }
})

// 按当前右键的节点算菜单项：可编辑、目录、路径是否有效都会影响条目。
const menuItems = computed(() => {
  // 右键点在已选中的条目上、且不止一项：整套菜单换成调用方给的多选动作。
  if (
    props.selectable
    && selectedSet.value.size > 1
    && menu.node
    && selectedSet.value.has(String(props.keyOf(menu.node)))
  ) {
    return extraItems.value.length
      ? [...props.selectionMenu, { sep: true }, ...extraItems.value]
      : props.selectionMenu
  }
  const items = []
  const path = relativePath.value
  if (props.pasteable && isDirNode.value) {
    items.push({ action: 'paste', label: text.value.paste, icon: 'mdi-content-paste' })
  }
  if (props.editable) {
    if (isDirNode.value) {
      items.push(
        { action: 'create-file', label: text.value.newFile, icon: 'mdi-file-plus-outline' },
        { action: 'create-dir', label: text.value.newDir, icon: 'mdi-folder-plus-outline' },
        { action: 'upload', label: text.value.upload, icon: 'mdi-cloud-upload-outline' },
        { action: 'compress', label: text.value.compress, icon: 'mdi-zip-box-outline', disabled: !path },
      )
    }
    if (!isDirNode.value && props.extractable && props.extractable(menu.node)) {
      items.push({ action: 'extract', label: text.value.extract, icon: 'mdi-folder-zip-outline', disabled: !path })
    }
    if (props.copyable) {
      items.push({ action: 'copy', label: text.value.copy, icon: 'mdi-content-duplicate', disabled: !path })
    }
    items.push(
      { action: 'rename', label: text.value.rename, icon: 'mdi-form-textbox', disabled: !path },
      { action: 'delete', label: text.value.delete, icon: 'mdi-trash-can-outline', disabled: !path, danger: true },
      { sep: true },
      { action: 'props', label: text.value.props, icon: 'mdi-information-outline' },
      { sep: true },
    )
  }
  items.push({
    action: 'copy-rel',
    label: menu.copied === 'rel' ? text.value.copied : text.value.copyRel,
    icon: 'mdi-content-copy',
    disabled: !path,
    keepOpen: true,
  })
  if (props.rootPath) {
    items.push({
      action: 'copy-abs',
      label: menu.copied === 'abs' ? text.value.copied : text.value.copyAbs,
      icon: 'mdi-link-variant',
      keepOpen: true,
    })
  }
  if (props.refreshable) {
    items.push({
      action: 'refresh',
      label: text.value.refresh,
      icon: 'mdi-refresh',
    })
  }
  if (props.downloadOf) {
    items.push({
      action: 'download',
      label: isDirNode.value ? text.value.downloadDir : text.value.downloadFile,
      icon: isDirNode.value ? 'mdi-folder-zip-outline' : 'mdi-download',
    })
  }
  if (extraItems.value.length) items.push({ sep: true }, ...extraItems.value)
  return items
})

function closeMenu() {
  menu.open = false
  menu.node = null
  menu.copied = ''
  clearTimeout(copyTimer)
}

async function copyPath(kind) {
  const text = kind === 'abs' ? absolutePath.value : relativePath.value
  if (!text || !(await copyText(text))) return
  menu.copied = kind
  clearTimeout(copyTimer)
  copyTimer = setTimeout(closeMenu, 700)
}

// 增删改交给调用方：菜单只报动作与节点，弹窗与接口都在各自面板里。
function run(action) {
  // 宿主追加的项自带 run，找不到再走内置动作。
  const extra = menuItems.value.find((item) => item && item.action === action)
  if (extra && typeof extra.run === 'function') {
    closeMenu()
    extra.run()
    return
  }
  if (action === 'copy-rel') return copyPath('rel')
  if (action === 'copy-abs') return copyPath('abs')
  if (action === 'download') return download()
  if (!menu.node) return
  const node = menu.node
  closeMenu()
  emit('action', { action, node })
}

function download() {
  if (!menu.node || !props.downloadOf) return
  const node = menu.node
  const url = props.downloadOf(node)
  closeMenu()
  if (!url) return
  const name = props.nameOf(node) || 'download'
  const link = document.createElement('a')
  link.href = url
  link.download = props.dirOf(node) ? `${name}.zip` : name
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

onBeforeUnmount(() => {
  closeMenu()
})

defineExpose({
  reveal,
  reload,
  reloadDir,
  reloadSubtree,
  reloadExpanded,
  reloadDirs,
  refreshAll,
  scrollTo,
  toggle,
  collapseAll,
  expandedKeys,
  restoreExpanded,
})
</script>

<style scoped>
.file-tree {
  min-width: 0;
}
.hint {
  margin: 2px 0 2px 28px;
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.root-loading {
  display: flex;
  padding: 4px 0 4px 36px;
}
.hint.bad {
  color: rgb(var(--v-theme-error));
}
</style>
