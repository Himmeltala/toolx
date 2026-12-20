/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 00:22:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \idex\web\src\features\editor\composables\useCodeIndex.js
 * @Description: 代码索引：定义、引用、重命名、悬停、符号大纲与语言服务器状态。
 */
import { computed, reactive, ref } from 'vue'
import { symbolAt } from '@toolx/web-shared/text'
import { api } from '../../../utils/api.js'
import { handlerOf } from '../core/handlers/registry.js'
import { SYMBOL_ICONS, SYMBOL_TITLES } from '../core/symbols.js'
import { offsetOf } from '../core/textPositions.js'

export function useCodeIndex({
  wsId,
  activePath,
  activeTab,
  editorOf,
  caret,
  openLocation,
  reloadDir,
  flash,
  client = api,
  disabledServers = () => new Set(),
  // 插件的悬停文本提供者：有内容就不问语言服务器。
  hoverProvider = null,
}) {
  // 查定义时的转圈，以及多个候选时的那张列表。
  const defining = ref(false)
  const defAsk = reactive({ on: false, word: '', title: '定义', list: [], origin: null })
  // 重命名：先填新名字、看预览，确认后才动磁盘。
  const renameAsk = reactive({
    on: false,
    path: '',
    line: 0,
    character: 0,
    word: '',
    value: '',
    step: 'input',
    files: [],
    total: 0,
    error: '',
    busy: false,
  })
  // 状态栏用的语言服务器清单，第一次打开大纲或状态栏时取一次。
  const servers = ref([])
  const serversLoaded = ref(false)
  const outlineAsk = reactive({ on: false, loading: false, error: '', items: [], filter: '', path: '' })
  const hoverAsk = reactive({ on: false, word: '', text: '' })
  // 鼠标悬停的浮层与缓存：同一个位置只问一次。
  const hoverTip = reactive({ on: false, x: 0, y: 0, text: '' })
  const hoverCache = new Map()
  let hoverSeq = 0
  let hoverController = null

  const languageLabel = computed(() => {
    const path = activePath.value
    return path ? handlerOf(path).label(path) : '文本'
  })
  const serverInfo = computed(() => {
    const path = activePath.value
    const id = path ? handlerOf(path).server : null
    return id ? servers.value.find((item) => item.id === id) || null : null
  })
  const closedServers = computed(() => disabledServers())
  const serverClosed = computed(
    () => !!(serverInfo.value && closedServers.value.has(serverInfo.value.id)),
  )
  const serverReady = computed(
    () => !!(serverInfo.value && serverInfo.value.available && !serverClosed.value),
  )
  const serverLabel = computed(() => {
    if (!activePath.value) return ''
    const info = serverInfo.value
    if (!info) return '无代码索引'
    if (serverClosed.value) return `${info.title} 已关闭`
    return info.available ? `${info.title} 索引就绪` : `${info.title} 未装`
  })
  const serverTitle = computed(() => {
    const info = serverInfo.value
    if (!info) return '这种文件没有语言服务器'
    if (serverClosed.value) return '已在设置里关闭，切到对应文件时不会启动'
    return info.available ? info.command : info.hint
  })

  function lspClosed(path) {
    const id = path ? handlerOf(path).server : null
    return !!(id && closedServers.value.has(id))
  }
  const outlineRows = computed(() => {
    const q = outlineAsk.filter.trim().toLowerCase()
    if (!q) return outlineAsk.items
    return outlineAsk.items.filter((item) => String(item.name).toLowerCase().includes(q))
  })

  async function loadServers() {
    if (serversLoaded.value) return
    try {
      const data = await client.lspStatus()
      servers.value = data.servers || []
      serversLoaded.value = true
    } catch (err) {
      servers.value = []
    }
  }

  // 发起跳转的符号位置（1 起），回退历史按它记，回到点击的那一处。
  function originOf(path, line, character) {
    return { path, line: line + 1, column: character + 1 }
  }

  function defineKey(path, editor, line, character) {
    return `${path}\u0000${editor.session ?? 0}\u0000${editor.revision ?? 0}\u0000${line}\u0000${character}`
  }

  // 按住 Ctrl 悬浮问过的结果按位置缓存，随后的点击直接复用，不再问第二遍。
  const defineCache = new Map()
  async function canDefine({ path, line, character }) {
    if (!path || !handlerOf(path).server || lspClosed(path)) return false
    const editor = editorOf(path)
    if (!editor) return false
    const key = defineKey(path, editor, line, character)
    let pending = defineCache.get(key)
    if (!pending) {
      pending = client.definition(wsId(), path, editor.text, line, character)
      defineCache.set(key, pending)
      // 记多了先丢最早的一条，够平时浏览用。
      if (defineCache.size > 300) defineCache.delete(defineCache.keys().next().value)
    }
    try {
      const data = await pending
      return !!((data && data.locations) || []).length
    } catch (err) {
      return false
    }
  }

  function definitionOf(path, editor, line, character) {
    const hit = defineCache.get(defineKey(path, editor, line, character))
    if (hit) return hit
    return client.definition(wsId(), path, editor.text, line, character)
  }

  // Ctrl+点击取到的词去问语言服务器：一条直接跳，多条列出来选，零条或出错在顶栏说明。
  async function onDefinition({ path, line, character, word }) {
    if (!path) return
    const editor = editorOf(path)
    if (!editor) return
    if (lspClosed(path)) {
      flash('该语言服务器已在设置里关闭')
      return
    }
    defining.value = true
    try {
      const data = await definitionOf(path, editor, line, character)
      const list = (data && data.locations) || []
      if (!list.length) {
        flash(`没找到「${word}」的定义`)
        return
      }
      if (list.length === 1) {
        await openLocation(list[0], originOf(path, line, character))
        return
      }
      defAsk.word = word
      defAsk.title = '定义'
      defAsk.list = list
      defAsk.origin = originOf(path, line, character)
      defAsk.on = true
    } catch (err) {
      flash(err.message)
    } finally {
      defining.value = false
    }
  }

  // 代码菜单里的服务端动作：结果一条直接跳，多条列进候选框。
  async function askLocations(action, item) {
    const editor = editorOf(item.path)
    if (!editor) return
    if (lspClosed(item.path)) {
      flash('该语言服务器已在设置里关闭')
      return
    }
    const title = SYMBOL_TITLES[action] || '定义'
    defining.value = true
    try {
      const data = await client.query(
        wsId(), item.path, editor.text, item.line, item.character, action
      )
      const list = (data && data.locations) || []
      if (!list.length) {
        flash(`没有找到「${item.word}」的${title}`)
        return
      }
      if (list.length === 1) {
        await openLocation(list[0], originOf(item.path, item.line, item.character))
        return
      }
      defAsk.word = item.word
      defAsk.title = title
      defAsk.list = list
      defAsk.origin = originOf(item.path, item.line, item.character)
      defAsk.on = true
    } catch (err) {
      flash(err.message)
    } finally {
      defining.value = false
    }
  }

  // 重命名：先填新名字、看要改哪些文件，确认后才落盘；F2 与右键菜单都走这里。
  function openRename(payload) {
    Object.assign(renameAsk, {
      on: true,
      path: payload.path,
      line: payload.line,
      character: payload.character,
      word: payload.word,
      value: payload.word,
      step: 'input',
      files: [],
      total: 0,
      error: '',
      busy: false,
    })
  }

  async function previewRename() {
    const editor = editorOf(renameAsk.path)
    if (!editor) return
    if (lspClosed(renameAsk.path)) {
      renameAsk.error = '该语言服务器已在设置里关闭'
      return
    }
    const name = renameAsk.value.trim()
    if (!name) {
      renameAsk.error = '新名字不能为空'
      return
    }
    renameAsk.busy = true
    renameAsk.error = ''
    try {
      const data = await client.renamePreview(
        wsId(), renameAsk.path, editor.text, renameAsk.line, renameAsk.character, name
      )
      renameAsk.files = data.files || []
      renameAsk.total = data.total || 0
      renameAsk.step = 'preview'
      if (!renameAsk.total) renameAsk.error = '没有找到要改的位置'
    } catch (err) {
      renameAsk.error = err.message
    } finally {
      renameAsk.busy = false
    }
  }

  async function applyRename() {
    const editor = editorOf(renameAsk.path)
    if (!editor) return
    if (lspClosed(renameAsk.path)) {
      renameAsk.error = '该语言服务器已在设置里关闭'
      return
    }
    // 有草稿的文件不能直接改盘，先让用户保存。
    const dirty = renameAsk.files
      .map((item) => item.path)
      .filter((path) => {
        const other = editorOf(path)
        return other && other.dirty
      })
    if (dirty.length) {
      renameAsk.error = `先保存这些文件的改动：${dirty.join('、')}`
      return
    }
    renameAsk.busy = true
    renameAsk.error = ''
    try {
      const data = await client.renameApply(
        wsId(),
        renameAsk.path,
        editor.text,
        renameAsk.line,
        renameAsk.character,
        renameAsk.value.trim()
      )
      // 改到开着的文件就重新读一遍，目录树刷一下所在目录。
      for (const item of data.files || []) {
        const other = editorOf(item.path)
        if (other && other.path) await other.reload()
        reloadDir(item.path)
      }
      renameAsk.on = false
      flash(`已重命名「${renameAsk.word}」，改了 ${data.total || 0} 处`)
    } catch (err) {
      renameAsk.error = err.message
    } finally {
      renameAsk.busy = false
    }
  }

  async function openOutline() {
    const tab = activeTab.value
    const editor = tab ? editorOf(tab.path) : null
    if (!tab || !editor || !editor.path) {
      flash('先打开一个文件再看大纲')
      return
    }
    if (lspClosed(tab.path)) {
      flash('该语言服务器已在设置里关闭')
      return
    }
    Object.assign(outlineAsk, {
      on: true,
      loading: true,
      error: '',
      items: [],
      filter: '',
      path: tab.path,
    })
    try {
      const data = await client.symbols(wsId(), tab.path, editor.text)
      outlineAsk.items = data.symbols || []
      if (!outlineAsk.items.length) outlineAsk.error = '这个文件没有符号'
    } catch (err) {
      outlineAsk.error = err.message
    } finally {
      outlineAsk.loading = false
    }
  }

  function symbolIcon(item) {
    return SYMBOL_ICONS[item.kind] || 'mdi-symbol'
  }

  async function pickSymbol(item) {
    outlineAsk.on = false
    const path = outlineAsk.path
    await openLocation(
      { path, line: item.line, character: item.character },
      originOf(path, item.line, item.character),
    )
  }

  function abortHover() {
    if (!hoverController) return
    hoverController.abort()
    hoverController = null
  }

  // 悬停先问插件，再问语言服务器；换位置或移出时中止上一份请求。
  function onHover({ path, line, character, x, y }) {
    if (path !== activePath.value) return
    if (!serverReady.value && !hoverProvider) return
    const editor = editorOf(path)
    if (!editor || !editor.path) return
    const key = `${path}:${editor.session ?? 0}:${editor.revision ?? 0}:${line}:${character}`
    const left = Math.max(8, Math.min(x + 14, window.innerWidth - 448))
    const top = Math.max(8, Math.min(y + 14, window.innerHeight - 228))
    const cached = hoverCache.get(key)
    if (cached !== undefined) {
      abortHover()
      if (!cached) {
        hoverTip.on = false
        return
      }
      Object.assign(hoverTip, { on: true, x: left, y: top, text: cached })
      return
    }
    abortHover()
    const seq = ++hoverSeq
    const snapshot = editor.text
    Object.assign(hoverTip, { on: true, x: left, y: top, text: '读取悬停…' })
    const run = async () => {
      let text = ''
      if (hoverProvider) {
        try {
          text = await hoverProvider({ path, text: snapshot, line, character })
        } catch (err) {
          text = ''
        }
      }
      if (seq !== hoverSeq) return
      if (!text && serverReady.value) {
        const controller = typeof AbortController === 'function' ? new AbortController() : null
        hoverController = controller
        try {
          const data = await client.hover(
            wsId(),
            path,
            snapshot,
            line,
            character,
            controller ? { signal: controller.signal } : {},
          )
          text = (data && data.hover && data.hover.text) || ''
        } finally {
          if (hoverController === controller) hoverController = null
        }
      }
      if (seq !== hoverSeq) return
      hoverCache.set(key, text)
      if (hoverCache.size > 200) hoverCache.delete(hoverCache.keys().next().value)
      if (!text) {
        hoverTip.on = false
        return
      }
      hoverTip.text = text
    }
    run().catch((err) => {
      if (err && err.name === 'AbortError') return
      if (seq === hoverSeq) {
        hoverTip.on = false
        flash(err.message)
      }
    })
  }

  function onHoverEnd({ path } = {}) {
    if (path && path !== activePath.value) return
    abortHover()
    hoverSeq += 1
    hoverTip.on = false
  }

  // 悬停：Ctrl+I 看光标处的词，右键菜单里也能看。
  async function showHoverAtCaret() {
    const tab = activeTab.value
    const editor = tab ? editorOf(tab.path) : null
    if (!tab || !editor || !editor.path) {
      flash('先打开一个文件')
      return
    }
    const text = editor.text
    const symbol = symbolAt(text, offsetOf(text, caret.line, caret.column))
    if (!symbol) {
      flash('光标不在标识符上')
      return
    }
    await openHover(tab.path, symbol.line, symbol.character, symbol.word)
  }

  async function openHover(path, line, character, word) {
    const editor = editorOf(path)
    if (!editor) return
    if (lspClosed(path)) {
      flash('该语言服务器已在设置里关闭')
      return
    }
    defining.value = true
    try {
      const data = await client.hover(wsId(), path, editor.text, line, character)
      const text = (data && data.hover && data.hover.text) || ''
      if (!text) {
        flash(`「${word}」没有悬停信息`)
        return
      }
      Object.assign(hoverAsk, { on: true, word, text })
    } catch (err) {
      flash(err.message)
    } finally {
      defining.value = false
    }
  }

  function dispose() {
    abortHover()
    hoverSeq += 1
    hoverCache.clear()
  }

  return {
    defining,
    defAsk,
    renameAsk,
    servers,
    serversLoaded,
    outlineAsk,
    outlineRows,
    hoverAsk,
    hoverTip,
    languageLabel,
    serverReady,
    serverLabel,
    serverTitle,
    loadServers,
    onDefinition,
    canDefine,
    askLocations,
    openRename,
    previewRename,
    applyRename,
    openOutline,
    symbolIcon,
    pickSymbol,
    onHover,
    onHoverEnd,
    showHoverAtCaret,
    openHover,
    dispose,
  }
}
