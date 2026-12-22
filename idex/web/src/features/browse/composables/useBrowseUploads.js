/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 16:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseUploads.js
 * @Description: 浏览页的上传：选文件与拖拽的落点、逐个上传的进度、同名文件的覆盖询问；拖目录整份传。
 */
import { reactive, ref } from 'vue'
import { api } from '../../../utils/api.js'
import { baseName, dirName, formatBytes } from '../../../utils/format.js'
import { emptyDropDirs, joinRel, readDrop } from '../lib/browseDrop.js'
import { progress as hostProgress } from '../../../utils/notice.js'

function bytesText(value) {
  return formatBytes(value, {
    units: ['B', 'KB', 'MB', 'GB', 'TB'],
    precision: [0, 1, 1, 2, 2],
  })
}

export function useBrowseUploads({
  wsId,
  activeDir,
  reload,
  notice,
  client = api,
  progress = hostProgress,
}) {
  const uploadInput = ref(null)
  const dragOn = ref(false)
  // 当前拖拽落点目录，目录树据此给目标行描虚线。
  const dropDir = ref('')
  const uploadAsk = reactive({ on: false, name: '', applyAll: false })
  let uploadAnswer = null
  let bulkDecision = ''
  let uploadTarget = null

  // 工具栏按钮不指定目录时，落到当前打开文件所在的那一层。
  function pickUpload(dir) {
    uploadTarget = typeof dir === 'string' ? dir : null
    uploadInput.value?.click()
  }

  function onUploadPicked(event) {
    const dir = uploadTarget === null ? activeDir() : uploadTarget
    uploadTarget = null
    const files = [...(event.target.files || [])]
    event.target.value = ''
    return startUpload(files.map((file) => taskOf(file, dir)))
  }

  // 一条待传的东西：dir 是工作副本里的目录，label 只给人看，拖目录时带相对路径。
  // mkdirs：拖进来的目录在工作副本里还不存在，传的时候让服务端顺手补建；选文件时目录一定在，不补。
  function taskOf(file, dir, { label = '', mkdirs = false } = {}) {
    return { dir, name: file.name, file, label: label || file.name, mkdirs }
  }

  // 拖到目录行就传进那个目录，拖到文件行传进它所在目录，空白处传进当前文件所在目录。
  function dropTargetDir(event) {
    const row = event.target instanceof Element ? event.target.closest('.row[data-path]') : null
    if (!row) return activeDir()
    const path = row.dataset.path || ''
    if (!path) return ''
    return row.dataset.type === 'dir' ? path : dirName(path)
  }

  function onDragOver(event) {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return
    event.preventDefault()
    dragOn.value = true
    dropDir.value = dropTargetDir(event)
  }

  function onDragLeave(event) {
    if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return
    dragOn.value = false
    dropDir.value = ''
  }

  // 拖一整个目录进来时浏览器只给目录句柄，先摊平成一个个文件再逐个传。
  // 落点要在 await 之前取好：拖拽事件对象过了这一轮就不能再用了。
  async function onDropFiles(event) {
    if (!event.dataTransfer) return
    if (![...(event.dataTransfer.types || [])].includes('Files')) return
    event.preventDefault()
    dragOn.value = false
    dropDir.value = ''
    const dir = dropTargetDir(event)
    const { files, dirs, truncated } = await readDrop(event.dataTransfer)
    if (truncated && notice) notice('拖进来的东西太多，只传了前面一部分')
    if (!files.length && !dirs.length) return
    await startUpload(
      files.map((item) =>
        taskOf(item.file, joinRel(dir, item.dir), {
          label: joinRel(item.dir, item.name),
          mkdirs: true,
        }),
      ),
      { baseDir: dir, dirs: emptyDropDirs(files, dirs) },
    )
  }

  function askUpload(name) {
    uploadAsk.name = name
    uploadAsk.applyAll = false
    uploadAsk.on = true
    return new Promise((resolve) => {
      uploadAnswer = resolve
    })
  }

  function answerUpload(kind) {
    uploadAsk.on = false
    if (!uploadAnswer) return
    const resolve = uploadAnswer
    uploadAnswer = null
    if (uploadAsk.applyAll && (kind === 'overwrite' || kind === 'skip')) {
      bulkDecision = kind
    }
    resolve(kind)
  }

  // 有文件的目录由上传时顺带建出来，只剩空目录的需要自己建；同名已有目录不算失败。
  async function makeDropDirs(baseDir, dirs) {
    let error = ''
    for (const dir of dirs) {
      const target = joinRel(baseDir, dir)
      const parent = dirName(target)
      try {
        await client.mkdir(wsId(), parent, baseName(target), true)
      } catch (err) {
        if (err.status !== 409 && !error) error = err.message || '建目录失败'
      }
    }
    if (error && notice) notice(error)
  }

  async function startUpload(tasks, { baseDir = '', dirs = [] } = {}) {
    const list = [...(tasks || [])]
    if (!list.length && !(dirs || []).length) return
    const target = baseDir || (list.length ? list[0].dir : activeDir())
    bulkDecision = ''
    if (dirs.length) await makeDropDirs(target, dirs)
    if (!list.length) {
      await reload(target)
      return
    }

    const total = list.length
    const title = total > 1 ? `上传 ${total} 个文件` : `上传 ${list[0].label || '文件'}`
    const uploadTask = progress.start({
      title,
      message: total > 1 ? `0/${total}` : list[0].label || '文件',
      detail: '',
      percent: 0,
      cancellable: true,
      source: { kind: 'host', id: 'explorer' },
    })

    let cancelled = false
    let processed = 0
    let done = 0
    let skipped = 0
    let failed = 0
    let firstError = ''
    const stopCancel = uploadTask.onCancel(() => {
      cancelled = true
      uploadAsk.on = false
      if (!uploadAnswer) return
      const resolve = uploadAnswer
      uploadAnswer = null
      resolve('cancel')
    })

    for (let index = 0; index < list.length; index += 1) {
      if (cancelled || uploadTask.signal?.aborted) {
        cancelled = true
        break
      }
      const fileTask = list[index]
      const fileSize = Number(fileTask.file && fileTask.file.size)
      uploadTask.report({
        message: total > 1 ? `${index + 1}/${total} · ${fileTask.label}` : fileTask.label,
        detail: fileSize > 0 ? `0 B / ${bytesText(fileSize)}` : '',
        percent: (processed / total) * 100,
        indeterminate: false,
      })
      let overwrite = false
      while (true) {
        try {
          await client.upload(wsId(), fileTask.dir, fileTask.file, {
            overwrite,
            mkdirs: !!fileTask.mkdirs,
            signal: uploadTask.signal,
            onProgress: (loaded, size) => {
              if (cancelled || uploadTask.signal?.aborted) return
              const fraction = size > 0 ? Math.min(1, loaded / size) : 0
              uploadTask.report({
                percent: ((processed + fraction) / total) * 100,
                indeterminate: false,
                detail: size > 0 ? `${bytesText(loaded)} / ${bytesText(size)}` : '',
              })
            },
          })
          processed += 1
          done += 1
          break
        } catch (err) {
          if (cancelled || uploadTask.signal?.aborted || (err && err.name === 'AbortError')) {
            cancelled = true
            break
          }
          if (err && err.status === 409 && !overwrite) {
            if (bulkDecision === 'overwrite') {
              overwrite = true
              continue
            }
            if (bulkDecision === 'skip') {
              processed += 1
              skipped += 1
              break
            }
            const answer = await askUpload(fileTask.label)
            if (answer === 'overwrite') {
              overwrite = true
              continue
            }
            if (answer === 'skip') {
              processed += 1
              skipped += 1
              break
            }
            cancelled = true
            break
          }
          processed += 1
          failed += 1
          firstError = firstError || (err && err.message ? err.message : '上传失败')
          break
        }
      }
      if (cancelled) break
    }

    stopCancel()
    await reload(target)

    if (cancelled) {
      uploadTask.cancelled({
        message: '已取消上传',
        detail: done || skipped ? `已完成 ${done} 个文件${skipped ? `，跳过 ${skipped} 个` : ''}` : '',
      })
      return
    }
    if (failed) {
      uploadTask.fail(firstError || '上传失败', {
        detail: `已上传 ${done} 个文件${skipped ? `，跳过 ${skipped} 个` : ''}，${failed} 个失败`,
      })
      return
    }
    if (!done && skipped) {
      uploadTask.done({ level: 'info', message: `已跳过 ${skipped} 个同名文件` })
      return
    }
    uploadTask.done({
      message: total > 1 ? `已上传 ${done} 个文件` : '上传完成',
      detail: skipped ? `跳过 ${skipped} 个` : '',
    })
  }

  return {
    uploadInput,
    dragOn,
    dropDir,
    uploadAsk,
    pickUpload,
    onUploadPicked,
    onDragOver,
    onDragLeave,
    onDropFiles,
    answerUpload,
  }
}
