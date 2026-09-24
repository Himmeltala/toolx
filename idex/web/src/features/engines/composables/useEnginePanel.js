/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:26:29
 * @FilePath: \idex\web\src\features\engines\composables\useEnginePanel.js
 * @Description: 引擎页签的公共取数：定位引擎工作区、启停扫描、启动、停止与重启。
 */

import { computed, ref } from 'vue'
import { runningCount } from '@toolx/web-shared'
import { toolsApi } from '../lib/toolApi'
import { useToolWorkspace } from './useToolWorkspace'
import { useEngineEnable } from './useEngineEnable'
import { toast } from '../../../utils/notice'

export function useEnginePanel({ ws, api, toolKey, timeoutText, watchRescan = false }) {
  // ws 可能是 getter 也可能是 ref；统一取值，工作区移除时拿空 id 让后续流程自己退。
  const currentWs = () => (typeof ws === 'function' ? ws() : ws ? ws.value : null)
  const workspaceId = () => {
    const current = currentWs()
    return (current && current.id) || ''
  }
  // 引擎工作区由 idex 探测结果里的 id 定位，状态走引擎自己的推送。
  const engineId = computed(() => {
    const current = currentWs()
    const tools = current ? current.tools : null
    const tool = tools && typeof tools === 'object' ? tools[toolKey] : null
    return (tool && tool.id) || ''
  })

  const { state: engineState, ws: engineWs, registered, loading, error, reload } = useToolWorkspace({
    api,
    engineId: () => engineId.value,
    localApi: toolsApi,
    localId: workspaceId,
  })

  const root = computed(() => {
    if (engineWs.value && engineWs.value.root) return engineWs.value.root
    // 工作区刷新或移除的瞬间异步面板可能还在渲染，这时没有 ws。
    const current = currentWs()
    if (!current) return ''
    const tool = current.tools && current.tools[toolKey]
    return (tool && tool.root) || current.root || ''
  })
  const services = computed(() => (engineWs.value && engineWs.value.services) || [])
  const running = computed(() => (engineWs.value ? runningCount(engineWs.value) : 0))

  // 引擎登记、扫描等待与重试走共享流程，只有超时文案是本页签自己的。
  const { enabling, waiting, enableError, enable, retry } = useEngineEnable({
    toolsApi,
    engineApi: api,
    wsId: workspaceId,
    registered,
    error,
    reload,
    // 扫描失败的具体原因在引擎那边，等得住的页签在等待期间轮询。
    rescanStatus: watchRescan ? (id) => api.rescanStatus(id) : undefined,
    timeoutText,
  })

  const scanning = ref(false)

  async function rescan() {
    const id = workspaceId()
    if (!id) return
    scanning.value = true
    try {
      await api.rescan(id)
      toast('已开始重新扫描', 'primary')
    } catch (err) {
      toast(`重新扫描失败：${err.message}`, 'error')
    } finally {
      scanning.value = false
    }
  }

  async function startService(payload) {
    try {
      await api.start(payload)
      toast('已发出启动', 'primary')
    } catch (err) {
      toast(`启动失败：${err.message}`, 'error')
    }
  }

  async function stopService(runId) {
    try {
      await api.stop(runId)
      toast('已发出停止', 'primary')
    } catch (err) {
      toast(`停止失败：${err.message}`, 'error')
    }
  }

  // 重启按钮的短暂忙碌态；真正的停止与重新启动在引擎里完成，状态由推送补上。
  const restarting = ref({})

  async function restart(row) {
    const id = row.svc.id
    restarting.value[id] = true
    try {
      await api.restart(row.run.id)
      toast('已发出重启', 'primary')
    } catch (err) {
      toast(`重启失败：${err.message}`, 'error')
    } finally {
      delete restarting.value[id]
    }
  }

  return {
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
  }
}
