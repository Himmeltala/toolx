/*
 * @Author: Himmeltala
 * @Date: 2026-12-18 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-18 00:00:00
 * @FilePath: \lib\exts\idex\svn-blame-ext\src\index.js
 * @Description: SVN blame 插件：行尾显示作者与日期，gutter 放版本号或作者。
 */

const API = '/__idex/api'
const CACHE_TTL = 15 * 1000
const cache = new Map()
// 卡片组件只声明一次加载器，宿主按它缓存异步组件。
const hoverLoader = () => import('./SvnBlameHover.vue')

function dateOf(seconds) {
  const time = Number(seconds)
  if (!Number.isFinite(time) || time <= 0) return ''
  const date = new Date(time * 1000)
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function stampOf(seconds) {
  const date = dateOf(seconds)
  if (!date) return ''
  const time = new Date(Number(seconds) * 1000)
  const pad = (value) => String(value).padStart(2, '0')
  return `${date} ${pad(time.getHours())}:${pad(time.getMinutes())}`
}

function authorOf(name) {
  const text = String(name || '').trim()
  if (!text) return ''
  return text.length > 16 ? `${text.slice(0, 16)}…` : text
}

function revisionOf(revision) {
  return revision ? `r${revision}` : '本地'
}

function isSvnWorkspace(ctx) {
  const current = ctx.services && ctx.services.workspace && ctx.services.workspace.current
  const ws = typeof current === 'function' ? current() : null
  return !ws || ws.vcs === 'svn'
}

async function blameLines(ctx) {
  const key = `${ctx.wsId}\u0000${ctx.path}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.lines
  const params = new URLSearchParams({ ws: ctx.wsId, path: ctx.path })
  const res = await fetch(`${API}/svn-blame/lines?${params.toString()}`)
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || `请求失败：HTTP ${res.status}`)
  if (data.error) throw new Error(data.error)
  const lines = Array.isArray(data.lines) ? data.lines : []
  cache.set(key, { at: Date.now(), lines })
  return lines
}

function settingOf(ctx, key, fallback) {
  const value = ctx.settings.get(key)
  return value === undefined ? fallback : value
}

export default {
  id: 'svn-blame',
  // 面向 idex 插件接口第 3 版。
  apiVersion: 3,
  name: 'SVN Blame',
  defaultEnabled: true,
  permissions: ['files', 'shell'],
  settings: {
    category: 'SVN Blame',
    icon: 'mdi-source-repository',
    schema: [
      {
        key: 'author',
        label: '行尾显示作者',
        description: '每行末尾追加提交作者；关掉后只留日期。',
        type: 'bool',
        default: true,
      },
      {
        key: 'date',
        label: '行尾显示日期',
        description: '日期取提交时间，按本机时区显示。',
        type: 'bool',
        default: true,
      },
      {
        key: 'gutter',
        label: '左侧 gutter',
        description: '左侧窄栏显示版本号、作者或什么都不显示。',
        type: 'enum',
        default: 'revision',
        choices: [
          { title: '版本号', value: 'revision' },
          { title: '作者', value: 'author' },
          { title: '不显示', value: 'none' },
        ],
      },
      {
        key: 'maxKB',
        label: '最大文件大小',
        description: '超过这个大小的文件跳过 blame，单位 KB。',
        type: 'int',
        default: 512,
        minimum: 16,
        maximum: 4096,
      },
    ],
  },
  contributes: {
    'editor.decorations': [
      async (ctx) => {
        if (!ctx.wsId || !ctx.path || !isSvnWorkspace(ctx)) return null
        const text = String(ctx.text || '')
        const maxKB = Number(settingOf(ctx, 'maxKB', 512))
        if (text.length > maxKB * 1024) return null
        let rows = []
        try {
          rows = await blameLines(ctx)
        } catch (err) {
          return null
        }
        if (!rows.length) return null
        const withAuthor = settingOf(ctx, 'author', true) === true
        const withDate = settingOf(ctx, 'date', true) === true
        const gutterMode = settingOf(ctx, 'gutter', 'revision')

        const hoverOf = (row) => ({
          load: hoverLoader,
          props: {
            revision: revisionOf(row.revision),
            author: String(row.author || ''),
            time: stampOf(row.time),
          },
        })

        // 行尾只标光标这一行；没有行号信息就只出 gutter。
        const wanted = Number(ctx.line) || 0
        const current = wanted ? rows.find((item) => Number(item.line) === wanted) : null
        const lines = []
        if (current) {
          const author = authorOf(current.author)
          const label = [withAuthor ? author : '', withDate ? dateOf(current.time) : '']
            .filter(Boolean)
            .join(' · ')
          if (label) {
            lines.push({
              line: Number(current.line),
              text: label,
              class: 'svn-blame-ext-label',
              hover: hoverOf(current),
            })
          }
        }

        // gutter 按设置整列显示版本号或作者。
        const gutter = []
        if (gutterMode !== 'none') {
          for (const row of rows) {
            const line = Number(row.line)
            if (!Number.isInteger(line) || line < 1) continue
            const text = gutterMode === 'author'
              ? authorOf(row.author) || (row.revision ? '' : '本地')
              : revisionOf(row.revision)
            if (text) gutter.push({ line, text, hover: hoverOf(row) })
          }
        }
        return { lines, gutter }
      },
    ],
  },
  activate(context) {
    // 标签贴到编辑区右缘，和代码拉开距离；sticky 让横向滚动时长行也不把它带走。
    const removeStyle = context.services.ui.injectStyle(
      '.cm-ext-widget.svn-blame-ext-label { float: right; position: sticky; right: 12px; margin-left: 0; }',
    )
    // 存盘后下一次取 blame 重新问 svn，别拿改动前的旧行号。
    const off = context.services.events.on('file.saved', () => cache.clear())
    return () => {
      off()
      removeStyle()
    }
  },
}
