/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 00:12:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \idex\web\src\features\editor\composables\useDiagnostics.js
 * @Description: 当前文件的诊断：取数、防抖、行号圆点与问题列表的统计。
 */
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { api } from '../../../utils/api.js'
import { markersOf, statsOf } from '../core/diagnostics.js'

export function useDiagnostics({
  wsId,
  activePath,
  editorOf,
  onOpen,
  serverDisabled = () => false,
  // 插件诊断，与语言服务器结果一起展示。
  extraDiagnostics = null,
}) {
  const problems = ref([])
  const problemsAsk = reactive({ on: false })
  const problemsLoading = ref(false)
  let diagSeq = 0
  let diagTimer = 0
  let editTimer = 0
  let diagController = null

  const problemStats = computed(() => statsOf(problems.value))
  const markers = computed(() => markersOf(problems.value))

  function stopRequest() {
    if (!diagController) return
    diagController.abort()
    diagController = null
  }

  // 先取一次，服务器是异步推的；只有还没收到诊断时，1.6 秒后再取一次补上。
  function refreshDiagnostics(path = activePath.value) {
    const seq = ++diagSeq
    clearTimeout(diagTimer)
    diagTimer = 0
    stopRequest()
    // 换文件时先把转圈收掉，旧请求回来时序号已经对不上，不会再把它打开。
    problemsLoading.value = false
    if (!path) {
      problems.value = []
      return
    }
    let text = ''
    let extra = null
    let extraDone = false
    async function loadExtra() {
      if (extraDone) return extra
      extraDone = true
      if (!extraDiagnostics) {
        extra = []
        return extra
      }
      try {
        extra = (await extraDiagnostics({ path, text })) || []
      } catch (err) {
        extra = []
      }
      return extra
    }
    const run = async (retry) => {
      if (seq !== diagSeq || path !== activePath.value) return
      const editor = editorOf(path)
      if (!editor || !editor.path) return
      // 设置里关掉的语言服务器不拉进程，也就不问诊断。
      if (serverDisabled(path)) {
        problems.value = []
        problemsLoading.value = false
        return
      }
      if (!retry) text = editor.text
      else if (editor.text !== text) return
      problemsLoading.value = true
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      diagController = controller
      try {
        const extraPromise = loadExtra()
        const options = controller ? { signal: controller.signal } : {}
        const data = retry
          ? await api.diagnosticsSnapshot(wsId(), path, options)
          : await api.diagnostics(wsId(), path, text, options)
        const extraList = await extraPromise
        if (seq !== diagSeq || path !== activePath.value) return
        const serverList = (data && data.diagnostics) || []
        problems.value = [...serverList, ...extraList]
        // 服务器异步推诊断：首轮为空时再取一次，已有结果就不重复问。
        if (!retry && !serverList.length) {
          diagTimer = setTimeout(() => {
            diagTimer = 0
            run(true)
          }, 1600)
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return
        if (seq === diagSeq && path === activePath.value) problems.value = []
      } finally {
        if (diagController === controller) diagController = null
        if (seq === diagSeq && path === activePath.value) problemsLoading.value = false
      }
    }
    run(false)
  }

  // 编辑停下 900 毫秒再问一次，边打字边问会把服务器问烦。
  function onEdit({ path }) {
    if (path !== activePath.value) return
    clearTimeout(editTimer)
    editTimer = setTimeout(() => refreshDiagnostics(path), 900)
  }

  function onProblem(item) {
    problemsAsk.on = false
    onOpen({ path: activePath.value, line: item.line, character: item.character })
  }

  onBeforeUnmount(() => {
    clearTimeout(diagTimer)
    clearTimeout(editTimer)
    diagSeq += 1
    stopRequest()
  })

  return {
    problems,
    problemsAsk,
    problemsLoading,
    problemStats,
    markers,
    refreshDiagnostics,
    onEdit,
    onProblem,
  }
}
