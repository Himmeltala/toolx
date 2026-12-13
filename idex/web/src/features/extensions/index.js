/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 15:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\extensions\index.js
 * @Description: idex 插件的接入点：自动收编 lib/exts/idex/*-ext 下的插件。
 */
import { reactive } from 'vue'
import { EXTENSION_API, createExtensionHost } from './lib/host.js'
import { createEditorApi } from './lib/editor.js'
import { createCommandApi } from './lib/commands.js'
import { createWorkspaceApi } from './lib/workspace.js'
import { sanitizeExtension } from './lib/validate.js'
import { registerHandlers } from '../editor/core/handlers/registry.js'
import { registerThemes } from '../editor/core/themeRegistry.js'
import { api } from '../../utils/api'

// 插件放在 lib/exts/idex/<名称>-ext/src/index.js，构建期自动收编；贡献点见 extension-api.d.ts。
// 插件异步逐个加载，一个失败只记错误，不影响页面与其余插件。

const loaders = import.meta.glob('../../../../../lib/exts/idex/*-ext/src/index.js')
// 名称之外的元数据只认 package.json。
const manifests = import.meta.glob('../../../../../lib/exts/idex/*-ext/package.json', { eager: true })
// 每个插件的 README.md 是它的说明文档，插件面板里直接展示。
const readmes = import.meta.glob('../../../../../lib/exts/idex/*-ext/README.md', {
  eager: true,
  query: '?raw',
  import: 'default',
})

function dirOf(file) {
  return String(file).replace(/\/src\/index\.js$/, '')
}

function manifestOf(file) {
  const mod = manifests[`${dirOf(file)}/package.json`]
  return (mod && mod.default) || null
}

function readmeOf(file) {
  return readmes[`${dirOf(file)}/README.md`] || ''
}

// 面板与设置弹窗读这份状态。
export const extensionState = reactive({ loaded: false, catalog: [], errors: [] })

const host = createExtensionHost([])
export const extensionHost = host
export const editorHost = createEditorApi(host)
export const extensionCommands = createCommandApi(host)
export const workspaceHost = createWorkspaceApi(host)

function fail(errors, file, message) {
  errors.push({ file, message })
  console.warn(`[idex] 插件 ${file}：${message}`)
}

async function loadExtensions() {
  const files = Object.entries(loaders)
  const results = await Promise.allSettled(files.map(async ([file, load]) => ({ file, mod: await load() })))
  const registry = []
  const errors = []
  const seen = new Set()

  results.forEach((result, index) => {
    const file = files[index][0]
    if (result.status === 'rejected') {
      fail(errors, file, result.reason && result.reason.message ? result.reason.message : '加载失败')
      return
    }
    const extension = result.value.mod && result.value.mod.default
    if (!extension || typeof extension !== 'object' || typeof extension.id !== 'string' || !extension.id) {
      fail(errors, file, '没有默认导出插件对象')
      return
    }
    if (seen.has(extension.id)) {
      fail(errors, file, `插件 id 重复：${extension.id}`)
      return
    }
    if (extension.apiVersion !== EXTENSION_API) {
      fail(errors, file, `apiVersion 必须是 ${EXTENSION_API}，已跳过`)
      return
    }
    seen.add(extension.id)
    const { extension: clean, warnings } = sanitizeExtension(extension)
    for (const warning of warnings) fail(errors, file, warning)
    const manifest = manifestOf(file)
    if (!manifest || typeof manifest.version !== 'string' || !manifest.version.trim()) {
      fail(errors, file, 'package.json 缺少 version，已跳过')
      return
    }
    const readme = readmeOf(file)
    if (!readme.trim()) fail(errors, file, '缺少 README.md')
    registry.push({ extension: clean, manifest, readme })
  })

  registry.sort((left, right) => left.extension.id.localeCompare(right.extension.id))
  const catalog = registry.map(({ extension, manifest, readme }) => ({
    id: extension.id,
    // 展示名给界面用，其余元数据只认 package.json。
    name: extension.name || manifest.name || extension.id,
    version: manifest.version,
    description: extension.description || manifest.description || '',
    permissions: Array.isArray(extension.permissions) ? extension.permissions : [],
    readme,
    defaultEnabled: extension.defaultEnabled !== false,
    extension,
  }))

  // 后端宿主也会报告加载失败的插件，一起显示在面板里。
  try {
    const backend = await api.extensions()
    for (const item of (backend && backend.errors) || []) {
      fail(errors, `backend:${item.id}`, item.message || '后端加载失败')
    }
  } catch (err) {
    // 后端没起来时前端仍可工作；这里的错误只影响插件面板的完整性提示。
  }

  extensionState.catalog.splice(0, extensionState.catalog.length, ...catalog)
  extensionState.errors.splice(0, extensionState.errors.length, ...errors)
  extensionState.loaded = true

  host.setExtensions(catalog.map((item) => item.extension))

  // 语言与配色注册进各自的表；界面挂载前完成，打开文件即用得上。
  registerHandlers(host.point('editor.languages'))
  registerThemes(host.point('editor.themes'))
  return catalog
}

// 入口 await 这个 Promise，插件就绪后再挂载界面。
export const extensionsReady = loadExtensions()
