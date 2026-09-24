/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseArchiveOps.js
 * @Description: 目录的压缩、解压与多选的压缩、下载、复制、删除，动作都经后端接口。
 */

import { reactive } from 'vue'
import { copyText } from '@toolx/web-shared'
import { api } from '../../../utils/api'
import { dirName } from '../../../utils/format'
import { compressiblePath } from '../lib/browseCompress'
import { extractablePath } from '../lib/browseArchive'

export function useBrowseArchiveOps({ wsId, selectedPaths, clearSelection, treeRef, flash, deleteMany }) {
  // 压缩目录：包落在同级，成功后提示包路径并重读父目录，让新包出现在树里。
  async function compressDir(node) {
    const path = compressiblePath(node)
    if (!path) return
    try {
      const data = await api.compress(wsId(), path)
      flash(`已生成 ${data.path}`)
      treeRef.value?.reloadDir(dirName(path))
    } catch (err) {
      flash(err && err.message ? err.message : '压缩失败')
    }
  }

  // 解压 zip：解到同级同名目录，目标已存在时服务端会拒绝；成功后重读父目录。
  async function extractArchive(node) {
    const path = extractablePath(node)
    if (!path) return
    try {
      const data = await api.extract(wsId(), path)
      flash(`已解压到 ${data.path}`)
      treeRef.value?.reloadDir(dirName(path))
    } catch (err) {
      flash(err && err.message ? err.message : '解压失败')
    }
  }

  // 多选压缩：服务端要求同一目录，包名按「名字.zip」或「父目录名-选中.zip」。
  async function compressSelection() {
    const paths = [...selectedPaths.value]
    if (!paths.length) return
    try {
      const data = await api.compressSelection(wsId(), paths)
      flash(`已生成 ${data.path}`)
      reloadParents(paths)
      clearSelection()
    } catch (err) {
      flash(err && err.message ? err.message : '压缩失败')
    }
  }

  // 多选下载：单个文件直接下发，其余打成 zip 再下发。
  async function downloadSelection() {
    const paths = [...selectedPaths.value]
    if (!paths.length) return
    try {
      api.downloadSelection(wsId(), paths)
      flash('已开始下载所选内容')
      clearSelection()
    } catch (err) {
      flash(err && err.message ? err.message : '下载失败')
    }
  }

  async function copySelection() {
    const ok = await copyText(selectedPaths.value.join('\n'))
    flash(ok ? `已复制 ${selectedPaths.value.length} 条路径` : '复制失败，浏览器不允许写剪贴板')
  }

  function reloadParents(paths) {
    for (const dir of new Set(paths.map((path) => dirName(path)))) {
      treeRef.value?.reloadDir(dir)
    }
  }

  // 多选删除：先问清有草稿的页签，删完关掉对应页签并重读各自目录。
  const selDel = reactive({ on: false, error: '', busy: false })

  async function submitSelectionDelete() {
    if (selDel.busy) return
    selDel.busy = true
    selDel.error = ''
    try {
      const data = await deleteMany([...selectedPaths.value])
      if (data === false) return
      selDel.on = false
      clearSelection()
      if (data.failed && data.failed.length) {
        flash(`已删除 ${data.deleted.length} 项，${data.failed.length} 项失败：${data.failed[0].message}`)
      } else {
        flash(`已删除 ${data.deleted.length} 项`)
      }
    } catch (err) {
      selDel.error = err && err.message ? err.message : '删除失败'
    } finally {
      selDel.busy = false
    }
  }

  return {
    selDel,
    submitSelectionDelete,
    compressDir,
    extractArchive,
    compressSelection,
    downloadSelection,
    copySelection,
  }
}
