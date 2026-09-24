/*
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\claude\composables\useClaudeSessions.js
 * @Description: 
 */

// 会话清单与回收站来自公共实现；这里只加 Claude Code 有的详情、正文与导出。

import { reactive } from 'vue'
import { get, post } from '../../../../composables/useApi'
import { useSessionList } from '../../shared/composables/useSessionList'

export function useClaudeSessions() {
  function detail(id) {
    return get(`/claude/sessions/detail?id=${encodeURIComponent(id)}`)
  }

  // 会话正文按页读；搜索时后端在完整正文里匹配。
  function messages(
    id,
    { q = '', kinds = [], offset = 0, limit = 200, exclude = [], rules = [], order = 'asc' } = {},
  ) {
    return post('/claude/sessions/messages', {
      id,
      q,
      kinds,
      offset,
      limit,
      exclude,
      rules,
      order,
    })
  }

  // 单条记录的完整正文；列表里的 preview 是截断过的，不能拿来改。
  function readMessage(id, file, key) {
    const query = `id=${encodeURIComponent(id)}&file=${encodeURIComponent(file)}&key=${encodeURIComponent(key)}`
    return get(`/claude/sessions/message?${query}`)
  }

  function saveMessage(id, file, key, text) {
    return post('/claude/sessions/message', { id, file, key, text })
  }

  // 关键词命中的记录整行删掉。
  function removeMatches(id, q, kinds = []) {
    return post('/claude/sessions/remove', { id, q, kinds })
  }

  function exportSession(id, exclude, includeAttachments = false, rules = [], order = 'asc') {
    return post('/claude/sessions/export', {
      id,
      exclude,
      include_attachments: includeAttachments,
      rules,
      order,
    })
  }

  // 与配置档一样用 reactive 包，模板里直接写 sessions.items。
  return reactive({
    ...useSessionList('/claude'),
    detail,
    messages,
    readMessage,
    saveMessage,
    removeMatches,
    exportSession,
  })
}
