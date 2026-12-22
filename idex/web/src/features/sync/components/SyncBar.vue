<!--
 * @Author: Himmeltala
 * @Date: 2026-11-24 22:08:05
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 21:16:09
 * @FilePath: \idex\web\src\features\sync\components\SyncBar.vue
 * @Description: 源代码管理顶部的分支、拉取、推送与提交条，操作输出放在弹窗里。
-->
<template>
  <div class="syncbar">
    <div class="row head">
      <div ref="branchGroupRef" class="branch-group">
        <button
          v-if="branchFull"
          type="button"
          class="branch-switch"
          :title="caps.branches ? '切换分支' : '查看 SVN 信息'"
          :disabled="caps.branches && (busy || !writable)"
          @click="openBranchOrInfo"
        >
          <v-icon size="16">mdi-source-branch</v-icon>
          <span class="mono branch" :title="branchFull">{{ branchLabel }}</span>
        </button>
        <span v-if="caps.branches && info.ahead" ref="aheadRef" class="ab" title="本地分支比远端多出的提交">
          <v-icon size="12">mdi-arrow-up-bold</v-icon>{{ info.ahead }}
        </span>
        <span v-if="caps.branches && info.behind" ref="behindRef" class="ab" title="远端比本地分支多出的提交">
          <v-icon size="12">mdi-arrow-down-bold</v-icon>{{ info.behind }}
        </span>
      </div>
      <v-menu location="bottom end">
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            icon
            size="small"
            variant="text"
            title="更多"
            aria-label="更多"
            :loading="busy"
          >
            <v-icon>mdi-dots-horizontal</v-icon>
          </v-btn>
        </template>
        <v-list density="compact" class="more-menu">
          <template v-if="caps.branches">
            <v-list-item
              :disabled="busy || !writable || !info.upstream"
              @click="ask('pull')"
            >
              <template #prepend>
                <v-icon size="18">mdi-cloud-download-outline</v-icon>
              </template>
              <v-list-item-title>拉取</v-list-item-title>
            </v-list-item>
            <v-list-item
              :disabled="busy || !writable || info.detached || (!info.upstream && !(info.remotes && info.remotes.length))"
              @click="ask('push')"
            >
              <template #prepend>
                <v-icon size="18">mdi-cloud-upload-outline</v-icon>
              </template>
              <v-list-item-title>推送</v-list-item-title>
            </v-list-item>
          </template>
          <v-list-item
            v-else
            :disabled="busy || !writable"
            @click="ask('update')"
          >
            <template #prepend>
              <v-icon size="18">mdi-cloud-download-outline</v-icon>
            </template>
            <v-list-item-title>更新</v-list-item-title>
          </v-list-item>
          <v-divider />
          <v-list-item @click="emit('update:mode', 'flat')">
            <template #prepend>
              <v-icon size="18">mdi-view-list-outline</v-icon>
            </template>
            <v-list-item-title>平铺列表</v-list-item-title>
            <template #append>
              <v-icon v-if="mode === 'flat'" size="16" color="primary">mdi-check</v-icon>
            </template>
          </v-list-item>
          <v-list-item @click="emit('update:mode', 'tree')">
            <template #prepend>
              <v-icon size="18">mdi-file-tree-outline</v-icon>
            </template>
            <v-list-item-title>目录树</v-list-item-title>
            <template #append>
              <v-icon v-if="mode === 'tree'" size="16" color="primary">mdi-check</v-icon>
            </template>
          </v-list-item>
        </v-list>
      </v-menu>
    </div>

    <p v-if="!writable" class="hint warn">
      当前页面不是从本机打开的，拉取、推送与提交已禁用；要放开给其他机器，用 --allow-write 启动。
    </p>

    <div class="row commit">
      <v-text-field
        v-model="message"
        label="提交说明"
        density="compact"
        variant="outlined"
        hide-details
        :maxlength="8000"
        class="msg"
        @keydown="onCommitKey"
      />
      <div class="commit-side">
        <v-btn
          color="primary"
          variant="flat"
          :loading="running === 'commit'"
          :disabled="commitDisabled"
          @click="ask('commit')"
        >
          提交
        </v-btn>
      </div>
    </div>
    <p v-if="conflicts.length" class="hint bad">有冲突：{{ conflicts.join('、') }}，先解决再提交。</p>

    <FloatingDialog
      v-model="confirm.on"
      :initial-width="520"
      :initial-height="280"
      :min-width="380"
      :min-height="200"
    >
      <template #title>{{ confirm.title }}</template>
      <p class="confirm-text">{{ confirm.text }}</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="confirm.on = false">取消</v-btn>
        <v-btn color="primary" variant="flat" @click="runPending">执行</v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="branch.on"
      :initial-width="520"
      :initial-height="300"
      :min-width="380"
      :min-height="220"
    >
      <template #title>切换分支</template>
      <v-select
        v-model="branch.pick"
        :items="branchItems"
        label="分支"
        density="compact"
        variant="outlined"
        hide-details
        class="mb-3"
      />
      <v-text-field
        v-model="branch.name"
        label="或新建分支"
        placeholder="从当前提交新建并切换"
        density="compact"
        variant="outlined"
        hide-details
      />
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="branch.on = false">取消</v-btn>
        <v-btn color="primary" variant="flat" :disabled="!branchReady" @click="runBranch">
          执行
        </v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="svnInfoOn"
      :initial-width="560"
      :initial-height="360"
      :min-width="400"
      :min-height="240"
    >
      <template #title>SVN 信息</template>
      <dl class="svninfo">
        <template v-for="row in svnInfoRows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd class="mono">{{ row.value || '-' }}</dd>
        </template>
      </dl>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="svnInfoOn = false">关闭</v-btn>
      </template>
    </FloatingDialog>
    <span ref="measureRef" class="branch-measure mono branch" aria-hidden="true">{{ branchFull }}</span>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { api } from '../../../utils/api'
import { capabilitiesOf } from '../../../utils/vcs'
import { toast } from '../../../utils/notice'
import { useSyncJob } from '../composables/useSyncJob'
import { useShortcutBindings } from '../../settings/composables/useSettings'
import { matchesBinding } from '../../settings/lib/shortcuts'
import {
  clipBranchLabel,
  commitDisabledOf,
  committableOf,
  confirmTextOf,
  confirmTitleOf,
} from '../lib/syncView'
import { GIT_PULL_MODES, gitBranchItemsOf, gitCheckoutBodyOf } from '../lib/gitSync'

const shortcuts = useShortcutBindings()

function onCommitKey(event) {
  if (!matchesBinding(shortcuts.value.commit, event)) return
  event.preventDefault()
  ask('commit')
}

const props = defineProps({
  ws: { type: Object, required: true },
  files: { type: Array, default: () => [] },
  staged: { type: Array, default: () => [] },
  refresh: { type: Number, default: 0 },
  mode: { type: String, default: 'flat' },
})
const emit = defineEmits(['update:mode', 'done'])

const caps = computed(() => capabilitiesOf(props.ws.vcs))

const info = ref({})
const message = ref('')
const pullMode = ref('ff')
const checkoutBody = ref(null)
const picked = ref([])
const confirm = reactive({ on: false, title: '', text: '', action: '' })
const branch = reactive({ on: false, pick: '', name: '' })
const svnInfoOn = ref(false)

const writable = computed(() => info.value.writable !== false)
const busy = computed(() => !!running.value)
const conflicts = computed(() =>
  props.files.filter((item) => item.item === 'conflicted').map((item) => item.path),
)
const pullModes = GIT_PULL_MODES
const branchItems = computed(() => gitBranchItemsOf(info.value.branches))
const branchText = computed(() => {
  if (info.value.detached) return info.value.has_head ? '（游离 HEAD）' : '（还没有提交）'
  return info.value.branch || '—'
})
const branchFull = computed(() =>
  caps.value.branches
    ? info.value.upstream || branchText.value
    : info.value.revision
      ? `r${info.value.revision}`
      : '',
)
const branchTruncated = ref(false)
const branchLabel = computed(() =>
  branchTruncated.value ? clipBranchLabel(branchFull.value) : branchFull.value,
)
const branchGroupRef = ref(null)
const aheadRef = ref(null)
const behindRef = ref(null)
const measureRef = ref(null)
const BRANCH_CHROME = 32
const BRANCH_GAP = 8
let branchObserver = null

function measureBranch() {
  const group = branchGroupRef.value
  const full = branchFull.value
  if (!group || !full) {
    branchTruncated.value = false
    return
  }
  const fullWidth = measureRef.value ? measureRef.value.getBoundingClientRect().width : 0
  const indicators = [aheadRef.value, behindRef.value].filter(Boolean)
  const used =
    indicators.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0) +
    indicators.length * BRANCH_GAP
  branchTruncated.value = fullWidth > group.clientWidth - used - BRANCH_CHROME
}
const branchReady = computed(() => !!(branch.name.trim() || branch.pick))
const svnInfoRows = computed(() => [
  { label: '版本号', value: info.value.revision ? `r${info.value.revision}` : '' },
  { label: '地址', value: info.value.url },
  { label: '仓库根', value: info.value.repo_root },
  { label: '最后修改版本', value: info.value.last_changed_rev ? `r${info.value.last_changed_rev}` : '' },
  { label: '最后修改作者', value: info.value.last_changed_author },
  { label: '工作副本', value: info.value.root },
])

const committable = computed(() => committableOf(props.files, caps.value))
const commitDisabled = computed(() =>
  commitDisabledOf({
    caps: caps.value,
    busy: busy.value,
    writable: writable.value,
    message: message.value,
    conflicts: conflicts.value,
    staged: props.staged,
    unstaged: props.files,
    picked: picked.value,
  }),
)

function bodyFor(action) {
  if (action === 'checkout') return checkoutBody.value || {}
  if (action === 'pull') return { mode: pullMode.value }
  if (action === 'push') return { set_upstream: !info.value.upstream }
  if (action === 'commit') {
    return caps.value.stagingArea
      ? { message: message.value, stage_all: !props.staged.length }
      : { message: message.value, paths: picked.value }
  }
  return {}
}

const ACTION_LABEL = {
  pull: '拉取',
  push: '推送',
  update: '更新',
  commit: '提交',
  checkout: '切换分支',
}

const { running, output: outputText, lastError, start, dispose } = useSyncJob({
  wsId: () => props.ws.id,
  bodyFor,
  onFinish: (action, data) => {
    const name = ACTION_LABEL[action] || '操作'
    if (data && data.ok === false) {
      toast(`${name}失败：${data.error || '看服务端输出'}`, 'error', outputText.value)
    } else {
      if (action === 'commit') message.value = ''
      toast(`${name}完成`, 'primary')
    }
    loadInfo()
    emit('done')
  },
})

async function loadInfo() {
  try {
    info.value = await api.syncInfo(props.ws.id)
    if (!caps.value.stagingArea) {
      picked.value = committable.value.map((item) => item.path)
    }
  } catch (err) {
    // 读不到就不显示分支与同步按钮，变更列表照常可用。
  }
}

async function runAction(action) {
  const ok = await start(action)
  if (!ok && lastError.value) toast(lastError.value, 'error')
}

function ask(action) {
  if (action !== 'commit') {
    runAction(action)
    return
  }
  confirm.action = action
  confirm.title = confirmTitleOf(action, null, caps.value)
  confirm.text = confirmTextOf({
    pending: action,
    checkout: null,
    caps: caps.value,
    info: info.value,
    pullLabel: (pullModes.find((item) => item.value === pullMode.value) || {}).title || '',
    stageAllCommit: caps.value.stagingArea && !props.staged.length,
    staged: props.staged,
    picked: picked.value,
    message: message.value,
  })
  confirm.on = true
}

async function runPending() {
  const action = confirm.action
  confirm.on = false
  await runAction(action)
}

function openBranchOrInfo() {
  if (caps.value.branches) openBranch()
  else svnInfoOn.value = true
}

function openBranch() {
  // 默认选中当前分支，免得每次都要重新挑。
  const current = (info.value.branches || []).find(
    (item) => !item.remote && (item.current || item.name === info.value.branch),
  )
  branch.pick = current ? `local:${current.name}` : ''
  branch.name = ''
  branch.on = true
}

async function runBranch() {
  const checkout = gitCheckoutBodyOf(info.value.branches, branch.pick, branch.name)
  if (!checkout) return
  branch.on = false
  checkoutBody.value = checkout
  await runAction('checkout')
}

watch(
  () => props.refresh,
  () => loadInfo(),
)

// 没有暂存区时，提交路径默认跟着当前可提交的文件走。
watch(committable, (list) => {
  if (!caps.value.stagingArea) picked.value = list.map((item) => item.path)
})

watch(
  [branchFull, () => info.value.ahead, () => info.value.behind],
  () => nextTick(measureBranch),
  { flush: 'post' },
)

onMounted(() => {
  loadInfo()
  nextTick(() => {
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measureBranch)
      return
    }
    branchObserver = new ResizeObserver(measureBranch)
    if (branchGroupRef.value) branchObserver.observe(branchGroupRef.value)
  })
})
onBeforeUnmount(() => {
  dispose()
  if (branchObserver) branchObserver.disconnect()
  else window.removeEventListener('resize', measureBranch)
})
</script>

<style scoped>
.syncbar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.msg :deep(.v-field) {
  --v-input-control-height: 36px;
  min-height: 36px;
}
.msg :deep(.v-field__input) {
  min-height: 36px;
  padding-top: 0;
  padding-bottom: 0;
}
.head {
  flex-wrap: nowrap;
}
.branch-group {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.branch {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.branch-measure {
  position: fixed;
  left: -9999px;
  top: -9999px;
  visibility: hidden;
  white-space: nowrap;
  pointer-events: none;
}
.branch-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  padding: 2px 4px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.branch-switch:hover:not(:disabled) {
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.branch-switch:disabled {
  cursor: default;
  opacity: 0.6;
}
.ab,
.hint {
  font-size: 0.78rem;
}
.ab {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  color: rgb(var(--v-theme-primary));
}
.bad {
  color: rgb(var(--v-theme-failed));
}
.warn {
  color: rgb(var(--v-theme-warning));
}
.commit {
  align-items: flex-start;
}
.msg {
  flex: 1 1 auto;
}
.commit-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex: 0 0 auto;
}
.confirm-text {
  white-space: pre-wrap;
}
.svninfo {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 8px 16px;
  margin: 0;
  font-size: 0.86rem;
}
.svninfo dt {
  color: rgb(var(--v-theme-on-surface-variant));
}
.svninfo dd {
  margin: 0;
  word-break: break-all;
}
.more-menu {
  min-width: 156px;
}
</style>
