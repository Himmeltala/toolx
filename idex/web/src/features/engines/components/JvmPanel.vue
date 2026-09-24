<!--
 * @Author: Himmeltala
 * @Date: 2026-11-23 23:09:19
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\engines\components\JvmPanel.vue
 * @Description: JVM 页签：扫描 Maven 或 Gradle 工作区的模块与目标，在同一张表里启动、停止、重启、打包与安装。
-->

<template>
  <EnginePanelShell
    :root="root"
    :registered="registered"
    :loading="loading"
    :error="error"
    :waiting="waiting"
    :enabling="enabling"
    :enable-error="enableError"
    :labels="ENGINE_LABELS"
    :rows="rows"
    name-title="模块"
    :focus="focus"
    focus-kind="jvm"
    empty-icon="mdi-language-java"
    empty-title="没扫到可执行的模块"
    empty-hint="可以点「重新扫描」再试。"
    @enable="enable"
    @retry="retry"
    @start="start"
    @stop="stop"
    @restart="restart"
    @settings="openSettings"
    @log="openLog"
  >
    <template #actions>
      <v-chip size="small" variant="tonal" :prepend-icon="kind === 'gradle' ? 'mdi-elephant' : 'mdi-language-java'">
        {{ jvmKindLabel(kind) || kind }}
      </v-chip>
      <v-select
        v-if="kind !== 'gradle'"
        :model-value="engineWs.jdk || ''"
        :items="jdkItems"
        item-title="label"
        item-value="path"
        label="JDK"
        density="compact"
        variant="outlined"
        hide-details
        class="jdk"
        :prepend-inner-icon="engineWs.jdk_missing ? 'mdi-alert' : 'mdi-language-java'"
        :title="jdkTitle"
        @update:model-value="pickJdk"
      />
      <v-chip v-if="kind === 'mvn'" size="small" variant="tonal">{{ poms.length }} 个模块</v-chip>
      <v-chip v-else size="small" variant="tonal">{{ services.length }} 个目标</v-chip>
      <v-chip v-if="running" size="small" color="ready" variant="tonal">{{ running }} 个在跑</v-chip>
      <v-btn size="small" variant="text" prepend-icon="mdi-refresh" :loading="scanning" @click="rescan">
        重新扫描
      </v-btn>
    </template>

    <template #row-extra="{ row }">
      <v-btn
        v-if="row.run && row.run.artifact"
        size="small"
        variant="text"
        prepend-icon="mdi-download"
        :href="jvmApi.downloadUrl(row.run.id)"
        :title="`${row.run.artifact.name} · ${formatBytes(row.run.artifact.size)}`"
      >
        下载
      </v-btn>
    </template>
  </EnginePanelShell>

  <JvmSettingsDialog
    v-model="settings.on"
    :svc="settings.svc"
    :kind="kind"
    :log-text="logText"
    :log-more="logMore"
    :log-status="logStatus"
    :dark="dark"
    @save="onSave"
    @load-more="loadMoreLog"
  />

  <FloatingDialog
    v-model="custom.on"
    :initial-width="640"
    :initial-height="560"
    :min-width="480"
    :min-height="380"
  >
    <template #title>自定义 JDK</template>
    <!-- 目录树从家目录往下点；家目录之外的 JDK（如 /usr/lib/jvm）直接填在输入框里。 -->
    <DirectoryPicker
      v-model="custom.path"
      tip="点目录树选，或直接填 JDK 根目录；目录下要有 bin/java 与 bin/javac。"
      label="JAVA_HOME"
      placeholder="/opt/jdk-17"
      :loader="jvmApi.dirs"
      :validate="() => true"
    />
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="custom.on = false">取消</v-btn>
      <v-btn color="primary" variant="flat" @click="saveCustom">保存</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { computed, reactive, watch } from 'vue'
import EnginePanelShell from './EnginePanelShell.vue'
import JvmSettingsDialog from './JvmSettingsDialog.vue'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { DirectoryPicker } from '@toolx/web-shared'
import { LIVE_STATUSES, serviceIcon, useServiceActions } from '@toolx/web-shared'
import { formatAgo as ago, formatBytes } from '@toolx/web-shared/format'
import { TYPE_COLOR, TYPE_TEXT } from '../lib/jvmFormat'
import { STATUS_COLOR, STATUS_TEXT } from '../lib/serviceStatus'
import { jvmKindLabel } from '../../workspaces/lib/workspaceTabs'
import { jvmApi } from '../lib/toolApi'
import { useEnginePanel } from '../composables/useEnginePanel'
import { toast } from '../../../utils/notice'

const props = defineProps({
  ws: { type: Object, required: true },
  dark: { type: Boolean, default: false },
  // 顶栏点「正在启动」跳过来时，定位到具体一行。
  focus: { type: Object, default: null },
})

// 停止中也要按「有进程」显示：按钮留在停止一侧，别跳出个启动按钮。
const BUSY = [...LIVE_STATUSES, 'stopping']

const ENGINE_LABELS = {
  engine: 'JVM',
  listHint: '取到引擎状态后就会列出这个工作区的模块与目标。',
  project: 'Maven 或 Gradle 工程',
  scanHint: '启用后会登记并扫描模块。',
  waitHint: '已发出启用，扫描完成后这里会自动列出模块。',
}

// 引擎工作区定位、启停扫描与重启走共享流程，本页签只补 JDK 与工程类型。
const {
  engineState,
  engineWs,
  registered,
  loading,
  error,
  root,
  services,
  running,
  enabling,
  waiting,
  enableError,
  enable,
  retry,
  scanning,
  rescan,
  restarting,
  startService,
  stopService,
  restart,
} = useEnginePanel({
  ws: () => props.ws,
  api: jvmApi,
  toolKey: 'jvm',
  timeoutText: '扫描超过两分钟还没回来；检查 JVM 引擎后重试。',
  // 扫描失败的具体原因在引擎那边，等待期间轮询，拿到就提前放开。
  watchRescan: true,
})

const kind = computed(() => {
  if (engineWs.value && engineWs.value.kind) return engineWs.value.kind
  const jvm = props.ws.tools && props.ws.tools.jvm
  return (jvm && jvm.kind) || ''
})
const poms = computed(() => (engineWs.value && engineWs.value.poms) || [])

const custom = reactive({ on: false, path: '' })

// JDK 候选随引擎状态推送过来，不再单独请求 jdks：离本机打开页面时那个接口是 403。
const jdks = computed(() => engineState.value.jdks || [])
const currentJdk = computed(() => engineState.value.currentJdk || '')

// 启动、停止与设置弹窗走共享流程，启动载荷带本应用的启动方式与刷新选项。
const {
  starting,
  stopping,
  settings,
  logText,
  logMore,
  logStatus,
  loadMoreLog,
  start,
  stop,
  openSettings,
  openLog,
} = useServiceActions({
  ws: () => engineWs.value,
  api: jvmApi,
  statusText: STATUS_TEXT,
  startPayload: (row) => ({
    svc: row.svc.id,
    mode: row.svc.mode || 'auto',
    refresh: !!row.svc.refresh,
  }),
  onStart: (payload) => startService(payload),
  onStop: (runId) => stopService(runId),
})

const CUSTOM = '__idex_jvm_custom__'

const jdkItems = computed(() => {
  const items = [{ label: '跟随当前环境', path: '' }]
  for (const item of jdks.value) items.push({ label: item.label, path: item.path })
  // 存着但没扫到的路径也要列出来，否则下拉里看不到当前值。
  const cur = (engineWs.value && engineWs.value.jdk) || ''
  if (cur && !jdks.value.some((item) => item.path === cur)) items.push({ label: cur, path: cur })
  items.push({ label: '自定义路径…', path: CUSTOM })
  return items
})

const jdkTitle = computed(() => {
  const cur = engineWs.value ? engineWs.value.jdk : ''
  if (engineWs.value && engineWs.value.jdk_missing) {
    return `选中的 JDK 已不存在，启动时回退到当前环境：${cur}`
  }
  if (cur) return cur
  return currentJdk.value ? `跟随当前环境：${currentJdk.value}` : '跟随启动服务时的环境'
})

async function pickJdk(value) {
  if (value === CUSTOM) {
    custom.path = (engineWs.value && engineWs.value.jdk) || ''
    custom.on = true
    return
  }
  await setJdk(value)
}

async function setJdk(jdk) {
  try {
    await jvmApi.setJdk(props.ws.id, jdk)
    toast(jdk ? 'JDK 已设置，下次启动生效' : '已改为跟随当前环境', 'primary')
    return true
  } catch (err) {
    toast(`设置 JDK 失败：${err.message}`, 'error')
    return false
  }
}

// 保存失败时留着弹窗，用户填的路径不丢。
async function saveCustom() {
  if (await setJdk(custom.path.trim())) custom.on = false
}

// 引擎扫描失败的原因放在工作区行上，扫不到目标时也至少说明为什么。
watch(
  () => engineWs.value && engineWs.value.scan_error,
  (text) => {
    if (text) toast(text, 'warning')
  },
)

// 一张表列出所有动作：启动、打包、安装混在一起，靠类型标签区分。
const rows = computed(() => {
  return services.value
    .map((svc) => {
      const run = svc.run
      const live = !!run && BUSY.includes(run.status)
      // 同一模块上的另一个动作在跑（含正在停止）时不能起：打包与启动抢同一个 target。
      const blocked = services.value.some(
        (o) => o !== svc && o.run && BUSY.includes(o.run.status) && o.tag === svc.tag,
      )
      return {
        key: svc.id,
        svc,
        run,
        title: svc.tag,
        path: svc.display,
        cmd: svc.cmd,
        typeText: TYPE_TEXT[svc.type] || '',
        typeColor: TYPE_COLOR[svc.type] || 'grey',
        action: TYPE_TEXT[svc.type] || '执行',
        live,
        blocked,
        statusText: run ? STATUS_TEXT[run.status] || run.status : '',
        color: run ? STATUS_COLOR[run.status] || 'grey' : 'grey',
        icon: run ? serviceIcon(run.status) : 'mdi-circle-outline',
        err: run && run.err,
        port: run && run.port,
        started: run && run.started,
        ago: run ? ago(run.started) : '',
        stopping: !!stopping.value[svc.id] || (run && run.status === 'stopping'),
        starting: !!starting.value[svc.id],
        restarting: !!restarting.value[svc.id],
      }
    })
})

// 弹窗给的是整份参数，模块与启动方式一起存回这一行。
async function onSave({ args, mode, refresh: refreshDeps }) {
  if (!settings.svc) return
  try {
    await jvmApi.update({
      svc: settings.svc.id,
      args,
      mode,
      refresh: refreshDeps,
    })
    toast('参数已保存', 'primary')
  } catch (err) {
    toast(`保存参数失败：${err.message}`, 'error')
  }
}

// 换工作区时收起自定义 JDK 弹窗；启用请求与等待由共享流程按工作区作废。
watch(
  () => props.ws.id,
  () => {
    custom.on = false
  },
)
</script>

<style scoped>
.jdk {
  max-width: 240px;
  min-width: 170px;
}
</style>
