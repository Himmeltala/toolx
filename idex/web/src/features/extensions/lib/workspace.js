/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 11:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 11:30:00
 * @FilePath: \idex\web\src\features\extensions\lib\workspace.js
 * @Description: 工作区符号查询：先收扩展提供的符号，再补语言服务器的工作区符号。
 */
import { api } from '../../../utils/api.js'
import { extensionServicesFor } from './services.js'

function cleanItem(item, source) {
  if (!item || typeof item.name !== 'string' || !item.name) return null
  const path = String(item.path || '')
  if (!path) return null
  const line = Number(item.line) || 0
  const character = Number(item.character) || 0
  return {
    name: item.name,
    kind: String(item.kind || 'symbol'),
    path,
    line: Math.max(0, line),
    character: Math.max(0, character),
    container: String(item.container || ''),
    source,
  }
}

export function createWorkspaceApi(host, fetchSymbols = api.workspaceSymbols) {
  async function providerSymbols(ctx, enabled) {
    const out = []
    for (const { extension, value: provide } of host.contributions('workspace.symbols', enabled)) {
      if (typeof provide !== 'function') continue
      try {
        const items = await provide({
          ...ctx,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        })
        for (const item of Array.isArray(items) ? items : []) {
          const clean = cleanItem(item, extension.id)
          if (clean) out.push(clean)
        }
      } catch (err) {
        console.warn(`[idex] 扩展 ${extension.id} 的符号提供者出错`, err)
      }
    }
    return out
  }

  async function symbols(ctx, enabled, { limit = 200 } = {}) {
    const query = String(ctx.query || '').trim()
    if (!ctx.wsId) return []
    const found = await providerSymbols({ ...ctx, query }, enabled)
    const data = await fetchSymbols(ctx.wsId, query)
    const servers = data && Array.isArray(data.servers) ? data.servers.filter(Boolean) : []
    const server = servers.length ? `lsp:${servers.join(',')}` : 'lsp'
    for (const item of (data && data.symbols) || []) {
      const clean = cleanItem(item, server)
      if (clean) found.push(clean)
    }
    const seen = new Set()
    const unique = []
    for (const item of found) {
      const key = `${item.path}:${item.line}:${item.character}:${item.name}`
      if (seen.has(key)) continue
      seen.add(key)
      unique.push(item)
      if (unique.length >= limit) break
    }
    return unique
  }

  return { symbols }
}
