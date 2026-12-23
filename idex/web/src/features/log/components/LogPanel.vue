<!--
 * @Author: Himmeltala
 * @Date: 2026-11-12 15:44:39
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 04:30:00
 * @FilePath: \idex\web\src\features\log\components\LogPanel.vue
 * @Description: 按时间线列出提交历史，查看提交说明与逐文件差异。
-->
<template>
  <div class="panel">
    <p v-if="remote && remote.error" class="hint warn">
      远端没同步上：{{ remote.error }}，下面是上次同步到的记录。
    </p>

    <div class="tools" :class="{ picking: pickMode }">
      <template v-if="pickMode">
        <span class="picked">已选 {{ picked.size }} 条</span>
        <v-btn size="small" variant="text" @click="pickAll">全选本页</v-btn>
        <v-btn size="small" variant="text" :disabled="!picked.size" @click="clearPicked">
          清空
        </v-btn>
        <v-spacer />
        <v-btn size="small" variant="text" @click="cancelPick">取消</v-btn>
        <v-btn
          size="small"
          variant="flat"
          color="primary"
          prepend-icon="mdi-image-outline"
          :loading="exporting"
          :disabled="!picked.size"
          @click="exportPicked"
        >
          导出图片
        </v-btn>
      </template>
      <template v-else>
        <div class="summary">
          <template v-if="remote && remote.branch">
            <v-icon size="14">mdi-source-branch</v-icon>
            <span class="branch mono" :title="remote.branch">{{ remote.branch }}</span>
            <template v-if="remote.upstream">
              <v-icon size="12" class="arrow">mdi-arrow-right-thin</v-icon>
              <span class="upstream mono" :title="remote.upstream">{{ remote.upstream }}</span>
            </template>
            <span v-if="remote.ahead" class="ab" title="领先上游的提交数">
              <v-icon size="12">mdi-arrow-up-bold</v-icon>{{ remote.ahead }}
            </span>
            <span v-if="remote.behind" class="ab behind" title="落后上游的提交数">
              <v-icon size="12">mdi-arrow-down-bold</v-icon>{{ remote.behind }}
            </span>
          </template>
          <template v-else-if="remote && remote.wc_revision">
            <v-icon size="14">mdi-source-repository</v-icon>
            <span class="branch mono">r{{ remote.wc_revision }}</span>
          </template>
          <span v-else class="summary-text">时间线 · {{ entries.length }} 条</span>
        </div>
        <v-spacer />
        <v-btn
          size="small"
          variant="text"
          prepend-icon="mdi-image-outline"
          :disabled="!entries.length"
          @click="startPick"
        >
          导出图片
        </v-btn>
      </template>
    </div>

    <div ref="splitRef" class="split" :class="{ resizing }">
      <CommitList
        :class="{ picking: pickMode }"
        :entries="entries"
        :current="current"
        :loading="loading"
        :exhausted="exhausted"
        :more-loading="moreLoading"
        :picked="picked"
        :caps="caps"
        :list-width="listWidth"
        :graph-width="graphWidth"
        :line-of="lineOf"
        :refs-of="refsOf"
        :state-of="stateOf"
        :rev-label="revLabel"
        @select="rowClick"
        @toggle-pick="togglePick"
        @more="more"
      />

      <SplitHandle axis="x" :active="resizing" @start="startSplit" @reset="resetSplit" />

      <section class="detail">
        <template v-if="current">
          <div class="commit">
            <div class="commit-head">
              <span class="rev mono">{{ revLabel(current.revision) }}</span>
              <span
                v-for="mark in refsOf(current)"
                :key="mark.text"
                class="ref"
                :class="mark.kind"
                :title="mark.title"
              >
                <v-icon size="11">{{ mark.icon }}</v-icon>{{ mark.text }}
              </span>
              <span
                v-if="stateOf(current)"
                class="ref"
                :class="stateOf(current).kind"
                :title="stateOf(current).title"
              >
                <v-icon size="11">{{ stateOf(current).icon }}</v-icon>{{ stateOf(current).text }}
              </span>
              <span class="author">{{ current.author || '（无作者）' }}</span>
              <span class="date">{{ formatDateTime(current.date) }}</span>
              <v-spacer />
            </div>
            <pre class="message">{{ currentMessage }}</pre>
            <div
              v-if="detail && (detail.parents.length || detail.refs.length)"
              class="extra"
            >
              <span v-for="mark in detail.refs" :key="mark" class="extra-tag mono">{{ mark }}</span>
              <span v-if="detail.parents.length" class="extra-parent mono">
                父提交 {{ detail.parents.map((sha) => sha.slice(0, 7)).join(' ') }}
              </span>
            </div>
          </div>

          <div
            ref="bodyRef"
            class="body"
            :class="{ dragging, 'diff-collapsed': diffCollapsed }"
          >
            <div class="pane files" :class="{ collapsed: filesCollapsed }" :style="filesStyle">
              <div class="pane-head">
                <div class="head-left">
                  <span class="pane-title">改动的文件</span>
                  <span class="pane-count">{{ current.paths.length }}</span>
                </div>
                <div class="head-right">
                  <v-btn-toggle
                    v-model="logFilesMode"
                    class="files-mode"
                    variant="text"
                    divided
                    mandatory
                  >
                    <v-btn
                      value="flat"
                      size="x-small"
                      icon="mdi-view-list-outline"
                      title="平铺列表"
                    />
                    <v-btn
                      value="tree"
                      size="x-small"
                      icon="mdi-file-tree-outline"
                      title="目录树"
                    />
                  </v-btn-toggle>
                  <v-btn
                    icon
                    size="x-small"
                    variant="text"
                    :title="filesCollapsed ? '展开文件列表' : '收起文件列表'"
                    @click="toggleFiles"
                  >
                    <v-icon size="18">
                      {{ filesCollapsed ? 'mdi-chevron-down' : 'mdi-chevron-up' }}
                    </v-icon>
                  </v-btn>
                </div>
              </div>
              <div v-show="!filesCollapsed" class="paths">
                <template v-for="row in pathRows" :key="row.kind + ':' + row.path">
                  <div
                    v-if="row.kind === 'dir'"
                    class="path dir"
                    :style="{ paddingLeft: 6 + row.depth * 14 + 'px' }"
                    :title="row.path"
                    @click="toggleDir(row.path)"
                  >
                    <v-icon size="14" class="chev">
                      {{ collapsedDirs[row.path] ? 'mdi-chevron-right' : 'mdi-chevron-down' }}
                    </v-icon>
                    <v-icon size="14" class="dir-icon">mdi-folder-outline</v-icon>
                    <span class="mono name">{{ row.name }}</span>
                    <span class="dir-count">{{ row.count }}</span>
                  </div>
                  <div
                    v-else
                    class="path"
                    :class="{ active: activePath === row.path }"
                    :style="{ paddingLeft: 6 + row.depth * 14 + 'px' }"
                    :title="row.path"
                    @click="openPath(row.path)"
                  >
                    <span class="letter" :style="{ color: tone(row.item.action) }">
                      {{ row.item.action }}
                    </span>
                    <span class="mono name">{{ row.label }}</span>
                    <v-icon
                      v-if="marked(row.path)"
                      size="14"
                      class="held"
                      title="默认不渲染，点开才加载差异"
                    >
                      mdi-eye-off-outline
                    </v-icon>
                  </div>
                </template>
                <EmptyState
                  v-if="!current.paths.length"
                  icon="mdi-file-outline"
                  :icon-size="28"
                  title="这次提交没有列出变更路径"
                />
              </div>
            </div>

            <SplitHandle
              axis="y"
              :active="dragging"
              :disabled="filesCollapsed || diffCollapsed"
              title="拖动调整两块区域的高度，双击还原"
              @start="startDrag"
              @reset="resetFiles"
            />

            <div class="pane diffpane" :class="{ collapsed: diffCollapsed }">
              <EmptyState
                v-if="!diffCollapsed && awaitingLoad"
                icon="mdi-file-hidden"
                :icon-size="28"
                :path="activePath"
                :hint="`这是锁文件、构建产物，或单行超过 ${viewSettings.wideLine} 字符的文件，默认不加载差异。`"
                action="加载差异"
                action-icon="mdi-eye-outline"
                @action="showDeferred"
              />
              <template v-else-if="!diffCollapsed">
                <div class="rich-actions">
                  <v-spacer />
                  <v-btn-toggle
                    v-model="logDiffScope"
                    class="diff-modes"
                    variant="text"
                    divided
                    mandatory
                  >
                    <v-btn value="hunks" size="x-small" icon title="只显示改动的片段">
                      <v-icon>mdi-arrow-collapse-vertical</v-icon>
                    </v-btn>
                    <v-btn value="file" size="x-small" icon title="显示整份文件，改动的行照样标出来">
                      <v-icon>mdi-arrow-expand-vertical</v-icon>
                    </v-btn>
                  </v-btn-toggle>
                  <v-btn-toggle
                    v-model="mergeInline"
                    class="layout-modes"
                    variant="text"
                    divided
                    mandatory
                  >
                    <v-btn :value="false" size="x-small" icon title="左右对照">
                      <v-icon>mdi-view-column-outline</v-icon>
                    </v-btn>
                    <v-btn :value="true" size="x-small" icon title="单栏内联差异">
                      <v-icon>mdi-view-day-outline</v-icon>
                    </v-btn>
                  </v-btn-toggle>
                  <v-btn icon size="x-small" variant="text" title="收起差异" @click="toggleDiff">
                    <v-icon size="18">mdi-chevron-down</v-icon>
                  </v-btn>
                </div>
                <MergeDiffEditor
                  :original="texts.original"
                  :model-value="texts.current"
                  :path="activePath"
                  :inline="mergeInline"
                  :collapse="logDiffScope === 'hunks'"
                  :minimap="editorSettings.minimap"
                  :minimap-width="editorSettings.minimapWidth"
                  :minimap-text-opacity="editorSettings.minimapTextOpacity"
                  :minimap-row="editorSettings.minimapRow"
                  :minimap-syntax="editorSettings.minimapSyntax"
                  :lsp="false"
                />
              </template>
              <div v-else class="pane-head">
                <div class="head-left">
                  <span class="pane-title mono folded-title" :title="diffTitle">{{ diffTitle }}</span>
                </div>
                <div class="head-right">
                  <v-btn icon size="x-small" variant="text" title="展开差异" @click="toggleDiff">
                    <v-icon size="18">mdi-chevron-up</v-icon>
                  </v-btn>
                </div>
              </div>
            </div>
          </div>
        </template>
        <EmptyState
          v-else
          icon="mdi-file-document-outline"
          :icon-size="32"
          title="选一次提交看详情"
        />
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import { useTheme } from 'vuetify'
import { EmptyState } from '@toolx/web-shared/layouts'
import { buildGraph } from '../lib/gitGraph'
import { SplitHandle } from '@toolx/web-shared/layouts'
import { formatTime, formatDateTime } from '@toolx/web-shared/format'
import { shortenPath, shortPath } from '../../../utils/format'
import { capabilitiesOf } from '../../../utils/vcs'
import {
  LANE_COLORS,
  refsOf as marksOfEntry,
  revLabel as revTextOf,
  stateOf as stateOfEntry,
  tone,
} from '../lib/logView'
import { useCommitLog } from '../composables/useCommitLog'
import { downloadCanvas, renderCommitSheet } from '../lib/commitImage'
import MergeDiffEditor from '../../editor/components/MergeDiffEditor.vue'
import CommitList from './CommitList.vue'
import { toast } from '../../../utils/notice'
import { useEditorSettings, useLogSettings, useViewSettings } from '../../settings/composables/useSettings'
import { usePreferencesStore } from '../../../stores/preferences'
import { treeRows as flattenTree, useFileTree } from '@toolx/web-shared'
import { useSplitPane } from '@toolx/web-shared/split'

const props = defineProps({
  ws: { type: Object, required: true },
  refresh: { type: Number, default: 0 },
})

// 差异口径与文件列表的查看方式记在全局偏好里，换工作副本也保持。
const preferences = usePreferencesStore()
const editorSettings = useEditorSettings()
const logSettings = useLogSettings()
const viewSettings = useViewSettings()
const { logDiffScope, logFilesMode, logDiffInline: mergeInline } = storeToRefs(preferences)

const theme = useTheme()
const dark = computed(() => theme.global.current.value.dark)
// 时间线只看当前分支与它的上游。

const caps = computed(() => capabilitiesOf(props.ws.vcs))

// 取数与选中状态交给组合式函数，这边只管布局与画时间线。
const {
  entries,
  current,
  detail,
  remote,
  activePath,
  content,
  texts,
  marked,
  awaitingLoad,
  loading,
  moreLoading,
  exhausted,
  diffLoading,
  error,
  diffError,
  load,
  more,
  select,
  detailOf,
  openPath,
  showDeferred,
} = useCommitLog({
  wsId: () => props.ws.id,
  refresh: () => props.refresh,
  allBranches: ref(false),
  diffScope: logDiffScope,
  caps: () => caps.value,
})

watch(error, (text) => {
  if (text) toast(text, 'error')
})

const bodyRef = ref(null)
const filesCollapsed = ref(false)
const diffCollapsed = ref(false)
// 提交里的差异默认左右对照，也可以收成单栏内联。
// 文件列表占详情区的高度比例，拖动中间的分隔条改它。
const { size: filePct, resizing: dragging, start: startDrag, reset: resetFiles } = useSplitPane({
  area: bodyRef,
  initial: 35,
  min: 15,
  max: 82,
  axis: 'y',
  unit: 'pct',
  persist: 'idex.log.files-pct',
})
// 左侧提交列表的宽度随分隔条拖动改变，双击分隔条还原。
const splitRef = ref(null)
const { size: listWidth, resizing, start: startSplit, reset: resetSplit } = useSplitPane({
  area: splitRef,
  initial: 320,
  min: 200,
  rightMin: 320,
  persist: 'idex.log.list-width',
})

// 树形视图的收起状态与摊平交给公共的文件树，平铺视图自己拼。
const { rows: treeRows, collapsed: collapsedDirs, toggle: toggleDir } = useFileTree(
  () => (current.value ? current.value.paths : []),
  (file) => ({ item: file, label: shortenPath(file.name, 40) }),
)

const pathRows = computed(() => {
  const list = current.value ? current.value.paths : []
  if (logFilesMode.value !== 'tree') {
    return list.map((item) => ({
      kind: 'file',
      path: item.path,
      label: shortenPath(shortPath(item.path), 60),
      depth: 0,
      item,
    }))
  }
  return treeRows.value
})

// 没有推送关系时，只统计服务器上还没更新到工作副本的版本。
// 列表里只放提交说明的第一行，详情取整段；取不到就退回第一行。
const currentMessage = computed(
  () =>
    (detail.value && detail.value.message) ||
    (current.value && current.value.message) ||
    '（没有写提交说明）',
)

// 提交上的分支标签、推送状态、版本号都是纯函数，参数在这里补齐。
function refsOf(entry) {
  return marksOfEntry(entry, caps.value, remote.value)
}

function stateOf(entry) {
  return stateOfEntry(entry, caps.value)
}

function revLabel(rev) {
  return revTextOf(rev, caps.value)
}

const graphRows = computed(() =>
  buildGraph(
    entries.value,
    dark.value ? LANE_COLORS.dark : LANE_COLORS.light,
    logSettings.value.lineStyle,
    logSettings.value.lineCurve,
  ),
)

const graphWidth = computed(() => (caps.value.commitGraph ? graphRows.value.width : 0))

function lineOf(entry) {
  return caps.value.commitGraph ? graphRows.value.rows.get(entry.revision) || null : null
}

const filesStyle = computed(() =>
  filesCollapsed.value || diffCollapsed.value ? null : { flex: `0 0 ${filePct.value}%` },
)

// 两块都收起就什么都不剩了，所以收起一块时另一块自动展开。
function toggleFiles() {
  if (filesCollapsed.value) {
    filesCollapsed.value = false
    return
  }
  if (diffCollapsed.value) diffCollapsed.value = false
  filesCollapsed.value = true
}

function toggleDiff() {
  if (diffCollapsed.value) {
    diffCollapsed.value = false
    return
  }
  if (filesCollapsed.value) filesCollapsed.value = false
  diffCollapsed.value = true
}

// 导出图片：进选择模式后勾多条提交，按列表顺序合成一张长图。
const pickMode = ref(false)
const picked = ref(new Set())
const exporting = ref(false)

function rowClick(entry) {
  if (pickMode.value) togglePick(entry)
  else select(entry)
}

function togglePick(entry) {
  const next = new Set(picked.value)
  if (next.has(entry.revision)) next.delete(entry.revision)
  else next.add(entry.revision)
  picked.value = next
}

function startPick() {
  picked.value = new Set()
  pickMode.value = true
}

function pickAll() {
  picked.value = new Set(entries.value.map((entry) => entry.revision))
}

function clearPicked() {
  picked.value = new Set()
}

function cancelPick() {
  pickMode.value = false
}

// 图片里的文件清单跟列表当前的摊平方式走，但目录一律展开，免得导出缺文件。
function imageRows(paths) {
  if (logFilesMode.value === 'tree') {
    return flattenTree(paths, {}, (file) => ({ label: shortenPath(file.name, 40) })).map((row) =>
      row.kind === 'dir'
        ? { kind: 'dir', label: row.name, depth: row.depth, count: row.count }
        : { kind: 'file', label: row.label, depth: row.depth, action: row.file.action },
    )
  }
  return paths.map((item) => ({
    kind: 'file',
    label: shortenPath(shortPath(item.path), 60),
    depth: 0,
    action: item.action,
  }))
}

function imageCard(entry, info) {
  const paths = ((info && info.paths && info.paths.length ? info.paths : entry.paths) || []).slice()
  const state = stateOf(entry)
  return {
    revision: revLabel(entry.revision),
    labels: refsOf(entry).map((mark) => ({ text: mark.text, kind: mark.kind })),
    state: state ? { text: state.text, kind: state.kind } : null,
    author: (info && info.author) || entry.author || '（无作者）',
    date: formatDateTime((info && info.date) || entry.date),
    message: (info && info.message) || entry.message || '（没有写提交说明）',
    parents: (info && info.parents) || [],
    detailRefs: (info && info.refs) || [],
    files: imageRows(paths),
  }
}

function imageName() {
  return `${formatTime(new Date(), 'YYYY-MM-DD_HHmmss')}.png`
}

async function loadCards(list) {
  const cards = new Array(list.length)
  let index = 0
  const workers = Math.min(4, list.length)
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (index < list.length) {
        const at = index
        index += 1
        const entry = list[at]
        cards[at] = imageCard(entry, await detailOf(entry))
      }
    }),
  )
  return cards
}

async function exportPicked() {
  const list = entries.value.filter((entry) => picked.value.has(entry.revision))
  if (!list.length || exporting.value) return
  exporting.value = true
  try {
    const cards = await loadCards(list)
    const canvas = await renderCommitSheet({
      commits: cards,
      colors: theme.current.value.colors,
      scale: 2,
    })
    downloadCanvas(canvas, imageName())
    toast(`已导出 ${list.length} 条提交`, 'success')
  } catch (err) {
    toast(`导出图片失败：${err.message}`, 'error')
  } finally {
    exporting.value = false
  }
}

const diffTitle = computed(() => {
  if (!current.value) return ''
  const rev = revLabel(current.value.revision)
  return activePath.value ? `${rev}  ${activePath.value}` : rev
})

defineExpose({ load })
</script>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}
.tools {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 34px;
  padding: 2px 10px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.tools.picking {
  background: rgba(var(--v-theme-primary), 0.06);
}
.summary {
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.branch {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}
.upstream {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.arrow {
  flex: 0 0 auto;
  opacity: 0.7;
}
.ab {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  font-size: 0.74rem;
  color: rgb(var(--v-theme-primary));
}
.ab.behind {
  color: rgb(var(--v-theme-warning));
}
.summary-text {
  white-space: nowrap;
}
.picked {
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.split {
  flex: 1 1 auto;
  display: flex;
  min-height: 0;
}
.split.resizing {
  cursor: col-resize;
  user-select: none;
}
.detail {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.commit {
  flex: 0 0 auto;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  max-height: 32%;
  overflow: auto;
}
.commit-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.message {
  margin: 8px 0;
  font-size: 0.84rem;
  white-space: pre-wrap;
  word-break: break-word;
}
.extra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
}
.extra-tag {
  padding: 0 4px;
  border-radius: 6px;
  font-size: 0.68rem;
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.12);
}
.extra-parent {
  font-size: 0.7rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.body.dragging {
  cursor: row-resize;
  user-select: none;
}
.pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.files {
  flex: 0 0 35%;
}
.files.collapsed {
  flex: 0 0 auto;
}
.body.diff-collapsed .files {
  flex: 1 1 auto;
}
.pane-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 8px;
  min-width: 0;
  min-height: 32px;
  padding: 0 4px 0 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.head-left {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.head-right {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
}
.files-mode :deep(.v-btn) {
  flex: 0 0 auto;
  height: 24px !important;
  min-height: 24px;
}
.files-mode.v-btn-toggle {
  height: 24px !important;
  min-height: 24px;
}
.pane-title {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant));
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pane-count {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: 8px;
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.folded-title {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.paths {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 4px 4px;
}
.diffpane {
  flex: 1 1 auto;
  min-height: 0;
}
.diffpane.collapsed {
  flex: 0 0 auto;
}
.rich-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.rich-actions :deep(.v-btn-toggle) {
  height: 24px;
}
.rich-actions :deep(.v-btn-toggle .v-btn) {
  height: 24px !important;
  min-height: 24px;
}
.path {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 4px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.78rem;
}
.path:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.path.active {
  background: rgba(var(--v-theme-primary), 0.14);
}
.letter {
  flex: 0 0 14px;
  text-align: center;
  font-weight: 600;
}
.name {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chev {
  flex: 0 0 14px;
  color: rgb(var(--v-theme-on-surface-variant));
}
.dir-icon {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-primary));
}
.dir-count {
  flex: 0 0 auto;
  min-width: 18px;
  padding: 0 4px;
  border-radius: 9px;
  text-align: center;
  font-size: 0.66rem;
  color: rgb(var(--v-theme-on-surface-variant));
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.held {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-on-surface-variant));
}
.hint {
  margin: 8px 12px;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.hint.warn {
  color: rgb(var(--v-theme-warning));
}
</style>
