/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 14:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 14:05:00
 * @FilePath: \lib\exts\idex\symbols-ext\src\index.js
 * @Description: 跨文件符号扩展：按常见语言的声明写法补工作区符号，快速打开里按 @ 查。
 */

const API = '/__idex/api'

async function scanSymbols(ctx) {
  if (!ctx.wsId) return []
  const max = Number(ctx.settings.get('maxResults')) || 200
  const params = new URLSearchParams({
    ws: ctx.wsId,
    query: String(ctx.query || ''),
    max: String(max),
  })
  const res = await fetch(`${API}/symbols/scan?${params.toString()}`)
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || `请求失败：HTTP ${res.status}`)
  if (data.error) throw new Error(data.error)
  return (Array.isArray(data.symbols) ? data.symbols : []).map((item) => ({
    name: item.name,
    path: item.path,
    line: item.line,
    character: item.character,
    kind: item.kind,
  }))
}

export default {
  id: 'symbols',
  // 面向 idex 扩展接口第 3 版。
  apiVersion: 3,
  name: '跨文件符号',
  defaultEnabled: true,
  permissions: ['files'],
  settings: {
    category: '符号',
    icon: 'mdi-symbol',
    schema: [
      {
        key: 'maxResults',
        label: '最多返回几条',
        description: '一次查询最多交给快速打开多少条符号。',
        type: 'int',
        default: 200,
        minimum: 20,
        maximum: 500,
      },
    ],
  },
  contributes: {
    'workspace.symbols': [scanSymbols],
  },
}
