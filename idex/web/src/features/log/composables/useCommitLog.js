/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 00:47:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-18 00:00:00
 * @FilePath: \idex\web\src\features\log\composables\useCommitLog.js
 * @Description: 提交日志的取数：首屏、远端同步、加载更多、选中提交与差异。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { api } from '../../../utils/api.js'
import { isDeferred } from '../../../utils/deferred.js'

// 半分钟内同步过就不再连远端；记在模块级，切走页签重建组件也沿用。
const FETCH_MIN_INTERVAL = 30_000
const FETCHED_MAX = 64
const fetchedAt = new Map()

export function useCommitLog({ wsId, refresh, allBranches, diffScope, caps, page = 50, client = api, autoStart = true }) {
  const entries = ref([])
  const current = ref(null)
  const detail = ref(null)
  const remote = ref(null)
  const activePath = ref('')
  const content = ref({ text: '', truncated: false })
  // 提交里的整份文件文本：原版本与本版本，供差异编辑器并排/内联使用。
  const texts = ref({ original: '', current: '', ready: false })
  // 只留最近看过的几条：两份整文件原文不小，翻得越久越占内存。
  const textCache = new Map()
  const TEXT_CACHE_MAX = 30
  // 说明只在选中时取；导出多选要逐条取，看过的按提交号留着，免得来回重复请求。
  const detailCache = new Map()
  const DETAIL_CACHE_MAX = 60
  // 锁文件与构建产物不自动取差异。同一提交里点过“加载差异”的路径记下来，换回来不再拦；
  // 换提交要重新拦一次，同一个路径在不同提交里的差异是另一份。
  const revealed = ref(new Set())
  // 单行过长要等第一次取到差异才知道，按“提交 + 路径”记住，换回来不必再请求。
  const widePaths = ref(new Set())
  const loading = ref(false)
  const syncing = ref(false)
  const moreLoading = ref(false)
  const exhausted = ref(false)
  const diffLoading = ref(false)
  const error = ref('')
  const diffError = ref('')
  let diffSeq = 0
  // 连续切工作副本或连点刷新时，晚到的旧结果不能盖住新的一次加载。
  let loadSeq = 0

  const deferredKey = (path) => `${current.value ? current.value.revision : ''}\n${path}`
  const marked = (path) => isDeferred(path) || widePaths.value.has(deferredKey(path))
  const held = (path) => !!path && marked(path) && !revealed.value.has(deferredKey(path))
  const awaitingLoad = computed(() => held(activePath.value))

  // 先用本地已有的记录把列表画出来，再让后端连远端同步一次。同步慢的是网络，不该挡着看日志。
  async function load() {
    const mine = ++loadSeq
    loading.value = true
    error.value = ''
    try {
      const data = await client.log(wsId(), page, 0, false, allBranches.value)
      if (mine !== loadSeq) return
      await applyEntries(data.entries || [])
      remote.value = data.remote || null
    } catch (err) {
      if (mine === loadSeq) error.value = err.message
    } finally {
      if (mine === loadSeq) loading.value = false
    }
    // 日志每次都从仓库现取的实现没有“先本地后远端”这一说，不用再同步一次。
    if (caps().remoteLog) syncRemote(mine)
  }

  async function syncRemote(mine) {
    // 事件触发的重载很密：半分钟内已经 fetch 过就只读本地已有的远端跟踪分支。
    const ws = wsId()
    if (Date.now() - (fetchedAt.get(ws) || 0) < FETCH_MIN_INTERVAL) return
    fetchedAt.delete(ws)
    fetchedAt.set(ws, Date.now())
    while (fetchedAt.size > FETCHED_MAX) fetchedAt.delete(fetchedAt.keys().next().value)
    syncing.value = true
    try {
      const data = await client.log(wsId(), page, 0, true, allBranches.value)
      if (mine !== loadSeq) return
      remote.value = data.remote || null
      // 已经翻过几页时不再替换首屏，免得把“加载更多”的结果截掉。
      if (entries.value.length > page) return
      await applyEntries(data.entries || [])
    } catch (err) {
      if (mine === loadSeq) error.value = err.message
    } finally {
      if (mine === loadSeq) syncing.value = false
    }
  }

  // 换一批提交：路径只取过一次，刷新后按提交号接着用，免得重复请求。
  async function applyEntries(list) {
    const cached = new Map(entries.value.map((entry) => [entry.revision, entry.paths]))
    for (const entry of list) {
      if (!entry.paths.length && cached.has(entry.revision)) entry.paths = cached.get(entry.revision)
    }
    entries.value = list
    exhausted.value = list.length < page
    const revision = current.value && current.value.revision
    const hit = revision ? entries.value.find((entry) => entry.revision === revision) : null
    if (hit) {
      // 同一条提交还在，选中项换成新对象即可，详情与差异不动。
      current.value = hit
      return
    }
    await select(entries.value[0] || null)
  }

  async function more() {
    if (moreLoading.value || exhausted.value) return
    moreLoading.value = true
    try {
      const data = await client.log(wsId(), page, entries.value.length, false, allBranches.value)
      const seen = new Set(entries.value.map((entry) => entry.revision))
      const fresh = (data.entries || []).filter((entry) => !seen.has(entry.revision))
      entries.value = entries.value.concat(fresh)
      exhausted.value = fresh.length < page
    } catch (err) {
      error.value = err.message
    } finally {
      moreLoading.value = false
    }
  }

  async function select(entry) {
    current.value = entry
    detail.value = null
    activePath.value = ''
    content.value = { text: '', truncated: false }
    texts.value = { original: '', current: '', ready: false }
    diffError.value = ''
    if (!entry) return
    // 日志列表已经带完整说明与路径的实现不用再取详情。
    if (!caps().logComplete) {
      if (!entry.paths.length) {
        // git 的列表不带路径，选中这一条时从提交详情里取一次，取到就记在这条提交上。
        const data = await loadDetail(entry)
        if (!current.value || current.value.revision !== entry.revision) return
        if (data && data.paths) entry.paths = data.paths
      } else {
        // 日志本身带路径的实现，说明照样后台取，差异不用等它。
        loadDetail(entry)
      }
    }
    // 提交里的文件常常好几个，默认打开第一个，省一次点击。
    if (entry.paths.length) await openPath(entry.paths[0].path)
  }

  function rememberDetail(revision, data) {
    if (!data) return
    detailCache.delete(revision)
    detailCache.set(revision, data)
    while (detailCache.size > DETAIL_CACHE_MAX) detailCache.delete(detailCache.keys().next().value)
  }

  async function loadDetail(entry) {
    if (detailCache.has(entry.revision)) {
      const data = detailCache.get(entry.revision)
      rememberDetail(entry.revision, data)
      if (current.value && current.value.revision === entry.revision) detail.value = data
      return data
    }
    try {
      const data = await client.commit(wsId(), entry.revision)
      rememberDetail(entry.revision, data)
      // 连点不同提交时，晚到的旧结果不能盖住当前选中的说明。
      if (current.value && current.value.revision === entry.revision) detail.value = data
      return data
    } catch (err) {
      // 取不到就继续用列表里的第一行，不影响看差异。
      return null
    }
  }

  // 导出图片按提交号取说明，不动当前选中；取到的路径也回填到列表条目。
  async function detailOf(entry) {
    if (!entry || caps().logComplete) return null
    const revision = entry.revision
    if (current.value && current.value.revision === revision && detail.value) {
      rememberDetail(revision, detail.value)
      return detail.value
    }
    if (detailCache.has(revision)) return detailCache.get(revision)
    let data = null
    try {
      data = await client.commit(wsId(), revision)
    } catch (err) {
      return null
    }
    rememberDetail(revision, data)
    if (data && data.paths && data.paths.length && !(entry.paths || []).length) {
      entry.paths = data.paths
    }
    return data
  }

  // 导出多条提交时，未缓存的 git 详情合成一次请求；接口不可用时退回逐条取。
  async function loadDetails(list) {
    const out = new Map()
    const pending = []
    for (const entry of list || []) {
      if (!entry || !entry.revision || out.has(entry.revision)) continue
      const revision = entry.revision
      if (caps().logComplete) {
        out.set(revision, null)
      } else if (current.value && current.value.revision === revision && detail.value) {
        rememberDetail(revision, detail.value)
        out.set(revision, detail.value)
      } else if (detailCache.has(revision)) {
        const data = detailCache.get(revision)
        rememberDetail(revision, data)
        out.set(revision, data)
      } else {
        pending.push(entry)
      }
    }
    if (!pending.length) return out
    const remember = (entry, data) => {
      rememberDetail(entry.revision, data)
      if (data && data.paths && data.paths.length && !(entry.paths || []).length) {
        entry.paths = data.paths
      }
      out.set(entry.revision, data || null)
    }
    if (typeof client.commits === 'function') {
      try {
        const data = await client.commits(wsId(), pending.map((entry) => entry.revision))
        const map = (data && data.commits) || {}
        for (const entry of pending) remember(entry, map[entry.revision])
        return out
      } catch (err) {
        // 批量接口失败时逐条取，单条读不了就按没有详情处理。
      }
    }
    let index = 0
    const workers = Math.min(4, pending.length)
    await Promise.all(
      Array.from({ length: workers }, async () => {
        while (index < pending.length) {
          const at = index
          index += 1
          const entry = pending[at]
          const data = await detailOf(entry)
          out.set(entry.revision, data || null)
        }
      }),
    )
    return out
  }

  async function openPath(path) {
    if (!current.value) return
    activePath.value = path
    await loadDiff(path)
  }

  // 用户在右侧点了“加载差异”：记住这一份，再走正常的取差异流程。
  function showDeferred() {
    if (!activePath.value) return
    revealed.value.add(deferredKey(activePath.value))
    loadDiff(activePath.value)
  }

  // 差异编辑器的两栏内容：父提交里的旧路径与本提交里的新路径。
  // 改名取 copyfrom，根提交没有父版本，只取得到一侧时按新增或删除处理。
  async function loadTexts(path, seq) {
    const entry = current.value
    texts.value = { original: '', current: '', ready: false }
    if (!entry || !path || !client.original) return
    const key = `${entry.revision}\n${path}`
    const hit = textCache.get(key)
    if (hit) {
      texts.value = hit
      return
    }
    const info = (entry.paths || []).find((item) => item.path === path)
    const oldPath = (info && info.copyfrom) || path
    let parentRev = ''
    if (caps().numericParent) {
      if (Number(entry.revision) > 1) parentRev = String(Number(entry.revision) - 1)
    } else {
      parentRev = (detail.value && detail.value.parents && detail.value.parents[0]) || ''
    }
    const at = (rel, rev, repo) =>
      client.original(wsId(), rel, 'head', rev, repo).catch(() => null)
    // 远程提交可能还没更新到本地时，另给仓库根相对路径。
    const scoped = caps().repoScopedPaths
    const currentRepo = scoped ? (info && info.repoPath) || '' : ''
    const oldRepo = scoped ? (info && (info.copyfromRepo || info.repoPath)) || '' : ''
    const [now, before] = await Promise.all([
      at(path, entry.revision, currentRepo),
      parentRev ? at(oldPath, parentRev, oldRepo) : Promise.resolve({ text: '', truncated: false }),
    ])
    if (seq !== diffSeq || !now && !before) return
    const value = {
      original: before ? before.text : '',
      current: now ? now.text : '',
      // 内容被截断就不拿它画差异，退回普通差异文本。
      ready: !(before && before.truncated) && !(now && now.truncated),
    }
    if (value.ready) {
      textCache.set(key, value)
      while (textCache.size > TEXT_CACHE_MAX) textCache.delete(textCache.keys().next().value)
    }
    texts.value = value
  }

  async function loadDiff(path) {
    if (path && held(path)) {
      // 大文件连差异接口都不请求：记下序号让在途的旧结果作废，页面只显示占位。
      diffSeq += 1
      diffLoading.value = false
      diffError.value = ''
      content.value = { text: '', truncated: false }
      texts.value = { original: '', current: '', ready: false }
      return
    }
    const mine = ++diffSeq
    diffLoading.value = true
    diffError.value = ''
    loadTexts(path, mine)
    try {
      const info = ((current.value && current.value.paths) || []).find(
        (item) => item.path === path,
      )
      const data = await client.revision(
        wsId(),
        current.value.revision,
        // 远程提交可能没更新到本地的实现要仓库根相对路径，页面展示仍用工作区相对路径。
        (info && info.repoPath) || path,
        diffScope.value === 'file'
      )
      // 连点提交或来回切口径时，晚到的旧结果不能盖住当前这一份。
      if (mine !== diffSeq) return
      if (path && data.wide && !revealed.value.has(deferredKey(path))) {
        // 单行太长：差异取到也不渲染，记下这一份，换回来直接走占位。
        widePaths.value.add(deferredKey(path))
        content.value = { text: '', truncated: false }
        return
      }
      content.value = data
    } catch (err) {
      if (mine !== diffSeq) return
      content.value = { text: '', truncated: false }
      diffError.value = err.message
    } finally {
      if (mine === diffSeq) diffLoading.value = false
    }
  }

  // 切换差异口径时按当前看的内容重新取一遍。
  if (autoStart) {
    watch(diffScope, () => {
      if (current.value) loadDiff(activePath.value)
    })
    watch(wsId, load)
    watch(refresh, load)
    watch(allBranches, load)
    onMounted(load)
  }

  return {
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
    syncing,
    moreLoading,
    exhausted,
    diffLoading,
    error,
    diffError,
    load,
    more,
    select,
    detailOf,
    loadDetails,
    openPath,
    showDeferred,
  }
}
