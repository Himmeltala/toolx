/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:30:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseDiff.js
 * @Description: 未提交差异：按文件取行级标记，点改动块可看原文并还原。
 */

import { reactive, ref, watch } from 'vue'
import { api } from '../../../utils/api'
import { capabilitiesOf } from '../../../utils/vcs'
import { diffMarks, hunkOriginal, parseDiffHunks } from '../../editor/core/diffLines'

export function useBrowseDiff({
  ws,
  activePath,
  editorOf,
  flash,
  markSynced,
  refreshDiagnostics,
  client = api,
}) {
  const cache = ref({})
  const menu = reactive({ on: false, x: 0, y: 0, path: '', hunk: null, original: '', busy: false })
  let seq = 0

  // 普通目录没有版本可对；Git 与 SVN 都取工作副本未提交的差异。
  async function load(path = activePath.value) {
    if (!path) return
    if (!capabilitiesOf(ws().vcs).managed) {
      cache.value = { ...cache.value, [path]: null }
      return
    }
    const mine = ++seq
    try {
      const data = await client.diff(ws().id, path, '', false, 'head')
      if (mine !== seq) return
      const hunks = parseDiffHunks(data.text || '')
      cache.value = {
        ...cache.value,
        [path]: hunks.length ? { hunks, marks: diffMarks(hunks) } : null,
      }
    } catch (err) {
      if (mine === seq) cache.value = { ...cache.value, [path]: null }
    }
  }

  watch(activePath, (path) => load(path), { immediate: true })
  watch(
    () => ws().id,
    () => {
      cache.value = {}
      load()
    },
  )

  function openHunk(payload) {
    if (!payload || !payload.hunk) return
    menu.x = Math.max(0, Math.min(payload.x, window.innerWidth - 340))
    menu.y = Math.max(0, Math.min(payload.y, window.innerHeight - 260))
    menu.path = payload.path
    menu.hunk = payload.hunk
    menu.original = hunkOriginal(payload.hunk)
    menu.busy = false
    menu.on = true
  }

  async function restore() {
    if (!menu.path || !menu.hunk || menu.busy) return
    menu.busy = true
    try {
      await client.restoreHunk(ws().id, menu.path, menu.hunk.text)
      menu.on = false
      const editor = editorOf(menu.path)
      if (editor && editor.dirty) {
        // 草稿里还有没保存的改动，不能拿磁盘内容盖掉它。
        flash('已还原磁盘上的这块改动；编辑器里的草稿没保存，未重新载入')
      } else {
        flash('已还原这块改动')
        if (editor) {
          await editor.reload()
          if (markSynced) markSynced(menu.path)
        }
      }
      await load(menu.path)
      refreshDiagnostics(menu.path)
    } catch (err) {
      flash(`还原失败：${err && err.message ? err.message : '服务端没有响应'}`)
    } finally {
      menu.busy = false
    }
  }

  return { cache, menu, load, openHunk, restore }
}
