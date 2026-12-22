/*
 * @Author: Himmeltala
 * @Date: 2026-11-20 16:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 09:30:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseUploads.js
 * @Description: 浏览页的上传：选文件与拖拽的落点、逐个上传的进度、同名文件的覆盖询问；拖目录整份传。
 */
import { reactive, ref } from 'vue'
import { api } from '../../../utils/api.js'
import { baseName, dirName } from '../../../utils/format.js'
import { emptyDropDirs, joinRel, readDrop } from '../lib/browseDrop.js'

export function useBrowseUploads({ wsId, activeDir, reload, notice, client = api }) {
  const uploadInput = ref(null)
  const uploads = ref([])
  const uploadBusy = ref(false)
  const dragOn = ref(false)
  // 当前拖拽落点目录，目录树据此给目标行描虚线。
  const dropDir = ref('')
  const uploadAsk = reactive({ on: false, name: '' })
  let uploadSeq = 0
  let uploadAnswer = null
  let uploadHideTimer = 0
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
    startUpload(files.map((file) => taskOf(file, dir)))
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

  function uploadStateText(item) {
    if (item.state === 'uploading') return `${item.percent}%`
    if (item.state === 'done') return '完成'
    if (item.state === 'skipped') return '跳过'
    return '失败'
  }

  function clearUploads() {
    clearTimeout(uploadHideTimer)
    uploads.value = []
  }

  function askUpload(name) {
    uploadAsk.name = name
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
    clearTimeout(uploadHideTimer)
    uploadBusy.value = true
    let cancelled = false
    if (dirs.length) await makeDropDirs(target, dirs)
    for (const task of list) {
      if (cancelled) break
      const item = reactive({
        id: ++uploadSeq,
        name: task.label,
        state: 'uploading',
        percent: 0,
        error: '',
      })
      uploads.value.push(item)
      let overwrite = false
      while (true) {
        try {
          await client.upload(wsId(), task.dir, task.file, {
            overwrite,
            mkdirs: !!task.mkdirs,
            onProgress: (loaded, total) => {
              item.percent = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0
            },
          })
          item.state = 'done'
          item.percent = 100
          break
        } catch (err) {
          if (err.status === 409 && !overwrite) {
            const answer = await askUpload(task.label)
            if (answer === 'overwrite') {
              overwrite = true
              continue
            }
            if (answer === 'skip') {
              item.state = 'skipped'
              break
            }
            cancelled = true
            item.state = 'skipped'
            break
          }
          item.state = 'failed'
          item.error = err.message
          break
        }
      }
    }
    uploadBusy.value = false
    await reload(target)
    // 没有失败就过几秒自己收起来；有失败留给人看一眼。
    if (!uploads.value.some((item) => item.state === 'failed')) {
      uploadHideTimer = setTimeout(() => {
        uploads.value = []
      }, 4000)
    }
  }

  return {
    uploadInput,
    uploads,
    uploadBusy,
    dragOn,
    dropDir,
    uploadAsk,
    pickUpload,
    onUploadPicked,
    onDragOver,
    onDragLeave,
    onDropFiles,
    uploadStateText,
    clearUploads,
    answerUpload,
  }
}
