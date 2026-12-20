/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 10:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 10:10:00
 * @FilePath: \lib\exts\idex\eslint-ext\src\index.js
 * @Description: ESLint 诊断插件：浏览器内按推荐规则查 JS，结果并入编辑器的波浪线与问题列表。
 */

const EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx']

// 诊断在工作线程里跑，不卡主线程；结果按文本哈希缓存，重复请求直接复用。
const CACHE_LIMIT = 4
const cache = new Map()
const jobs = new Map()
let worker = null
let workerFailed = false
let seq = 0

function hashText(text) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `${text.length}:${(hash >>> 0).toString(36)}`
}

function cacheKeyOf(options) {
  return `${options.path}\u0000${options.sourceType}\u0000${options.jsx ? 1 : 0}`
}

function workerOf() {
  if (worker) return worker
  if (workerFailed || typeof Worker !== 'function') return null
  try {
    worker = new Worker(new URL('./lint.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (event) => {
      const data = event.data || {}
      const job = jobs.get(data.id)
      if (!job) return
      jobs.delete(data.id)
      if (data.error) job.reject(new Error(data.error))
      else job.resolve(data.result)
    }
    worker.onerror = () => {
      workerFailed = true
      for (const job of jobs.values()) job.reject(new Error('ESLint 工作线程出错'))
      jobs.clear()
      worker?.terminate?.()
      worker = null
    }
  } catch (err) {
    worker = null
    workerFailed = true
    return null
  }
  return worker
}

function runInWorker(mode, text, options) {
  const target = workerOf()
  if (!target) return null
  const id = ++seq
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject })
    target.postMessage({ id, mode, text, options })
  })
}

async function lintWithCache(text, options) {
  const key = cacheKeyOf(options)
  const hash = hashText(text)
  let bucket = cache.get(key)
  if (!bucket) {
    bucket = new Map()
    cache.set(key, bucket)
  }
  const hit = bucket.get(hash)
  if (hit && hit.text === text) return hit.result
  const running = runInWorker('lint', text, options)
  const result = running
    ? await running
    : (await import('./lint.js')).lintText(text, options)
  if (bucket.size >= CACHE_LIMIT) bucket.delete(bucket.keys().next().value)
  bucket.set(hash, { text, result })
  return result
}

async function fixWithWorker(text, options) {
  const running = runInWorker('fix', text, options)
  if (running) return running
  return (await import('./lint.js')).fixText(text, options)
}

function supported(path) {
  const name = String(path || '')
  const dot = name.lastIndexOf('.')
  return dot >= 0 && EXTENSIONS.includes(name.slice(dot).toLowerCase())
}

// 设置仓库按 schema 给默认值，这里不再兜底。
function settingOf(settings, key) {
  return settings.get(key)
}

export default {
  id: 'eslint',
  apiVersion: 3,
  name: 'ESLint 诊断',
  defaultEnabled: true,
  permissions: ['files'],
  settings: {
    category: 'ESLint',
    icon: 'mdi-shield-search',
    schema: [
      {
        key: 'maxKB',
        label: '最大文件大小',
        description: '超过这个大小的文件跳过检查，单位 KB。',
        type: 'int',
        default: 256,
        minimum: 16,
        maximum: 1024,
      },
      {
        key: 'sourceType',
        label: '解析模式',
        description: 'ES 模块还是传统脚本；.cjs 文件固定按 CommonJS 解析。',
        type: 'enum',
        default: 'module',
        choices: [
          { title: 'ES 模块', value: 'module' },
          { title: '脚本', value: 'script' },
        ],
      },
      {
        key: 'jsx',
        label: '允许 JSX',
        description: '不用 JSX 可以关掉，少一种解析分支。',
        type: 'bool',
        default: true,
      },
      {
        key: 'fixOnSave',
        label: '保存时自动修',
        description: '保存前跑一次 ESLint 能自动修的规则；改不了的仍留在诊断里。',
        type: 'bool',
        default: false,
      },
    ],
  },
  contributes: {
    'editor.diagnostics': [
      {
        id: 'eslint',
        async provide(ctx) {
          const path = String(ctx.path || '')
          if (!supported(path)) return []
          const text = String(ctx.text || '')
          const maxKB = Number(settingOf(ctx.settings, 'maxKB'))
          if (text.length > maxKB * 1024) return []
          try {
            // 工作线程按需创建；同文本命中缓存时不再跑 ESLint。
            return await lintWithCache(text, {
              path,
              sourceType: settingOf(ctx.settings, 'sourceType') === 'script' ? 'script' : 'module',
              jsx: settingOf(ctx.settings, 'jsx') === true,
            })
          } catch (err) {
            console.warn('[idex] ESLint 检查出错', err)
            return []
          }
        },
      },
    ],
    // 保存前只跑能自动修的规则；没改动就返回 null，保留原文。
    'editor.saveHooks': [
      {
        id: 'eslint',
        extensions: EXTENSIONS.map((suffix) => suffix.slice(1)),
        async beforeSave(ctx) {
          const path = String(ctx.path || '')
          if (!supported(path)) return null
          if (settingOf(ctx.settings, 'fixOnSave') !== true) return null
          const text = String(ctx.text || '')
          const maxKB = Number(settingOf(ctx.settings, 'maxKB'))
          if (text.length > maxKB * 1024) return null
          try {
            return await fixWithWorker(text, {
              path,
              sourceType: settingOf(ctx.settings, 'sourceType') === 'script' ? 'script' : 'module',
              jsx: settingOf(ctx.settings, 'jsx') === true,
            })
          } catch (err) {
            console.warn('[idex] ESLint 自动修出错', err)
            return null
          }
        },
      },
    ],
  },
}
