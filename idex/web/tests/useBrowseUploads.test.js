/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 09:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:40
 * @FilePath: \idex\web\tests\useBrowseUploads.test.js
 * @Description: 浏览页上传：拖目录整份传的落点与顺序、同名冲突的处理、空目录的补建。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { useBrowseUploads } from '../src/features/browse/composables/useBrowseUploads.js'

// 目录树那一侧的行：拖拽落点靠 event.target.closest 找，这里只给 closest。
globalThis.Element = class Element {
  closest() {
    return null
  }
}

function rowTarget(path, type) {
  const target = new globalThis.Element()
  target.closest = () => ({ dataset: { path, type } })
  return target
}

// 拖拽事件只用到 dataTransfer、target、relatedTarget 与 preventDefault。
function dropEvent({ target = null, entries = [], files = [] } = {}) {
  const items = entries.map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry }))
  return {
    target,
    relatedTarget: null,
    dataTransfer: {
      types: ['Files'],
      items,
      files: files.map((name) => ({ name })),
    },
    preventDefault() {
      this.defaultPrevented = true
    },
  }
}

function dir(name, children = []) {
  return {
    isFile: false,
    isDirectory: true,
    name,
    createReader() {
      let left = [...children]
      return { readEntries: (ok) => ok(left.splice(0, 1)) }
    },
  }
}

function file(name) {
  return {
    isFile: true,
    isDirectory: false,
    name,
    file: (ok) => ok({ name }),
  }
}

// 摊平与上传都是异步的：等到某个条件成立再往下走。
async function until(check, text = '条件没成立') {
  const end = Date.now() + 2000
  while (!check()) {
    if (Date.now() > end) throw new Error(text)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}

function setupProgress() {
  const tasks = []
  const progress = {
    start(options = {}) {
      const controller = new AbortController()
      const cancelListeners = []
      const task = {
        options,
        updates: [],
        terminal: null,
        get signal() {
          return controller.signal
        },
        onCancel(fn) {
          cancelListeners.push(fn)
          return () => {}
        },
        report(patch) {
          this.updates.push(patch)
          return this
        },
        update(patch) {
          return this.report(patch)
        },
        done(options) {
          this.terminal = { state: 'done', options }
        },
        fail(error, options) {
          this.terminal = { state: 'failed', error, options }
        },
        cancelled(options) {
          this.terminal = { state: 'cancelled', options }
        },
        cancel() {
          controller.abort()
          for (const fn of cancelListeners) fn()
        },
        close() {},
      }
      tasks.push(task)
      return task
    },
  }
  return { progress, tasks }
}

function setup({ activeDir = '', conflicts = {}, mkdirFail = null, hang = false, uploadFail = null } = {}) {
  const sent = []
  const made = []
  const reloaded = []
  const notes = []
  const { progress, tasks } = setupProgress()
  const view = useBrowseUploads({
    wsId: () => 'w',
    activeDir: () => activeDir,
    reload: async (dir) => {
      reloaded.push(dir)
    },
    notice: (text) => notes.push(text),
    progress,
    client: {
      upload: async (ws, dir, item, options) => {
        sent.push({ dir, name: item.name, mkdirs: !!options.mkdirs, overwrite: !!options.overwrite })
        if (hang) {
          return new Promise((resolve, reject) => {
            options.signal?.addEventListener(
              'abort',
              () => {
                const err = new Error('上传已取消')
                err.name = 'AbortError'
                reject(err)
              },
              { once: true },
            )
          })
        }
        const key = `${dir}/${item.name}`
        if (uploadFail) throw uploadFail
        if (conflicts[key] && !options.overwrite) {
          const err = new Error('已经有同名的文件或目录')
          err.status = 409
          throw err
        }
        options.onProgress && options.onProgress(10, 10)
        return { path: key }
      },
      mkdir: async (ws, dir, name, parents) => {
        made.push({ dir, name, parents: !!parents })
        if (mkdirFail) throw mkdirFail
        return { path: `${dir}/${name}` }
      },
    },
  })
  return { view, sent, made, reloaded, notes, tasks }
}

test('拖一个目录进来：按相对路径整份传，空目录另外建', async () => {
  const { view, sent, made, reloaded } = setup({ activeDir: '工作副本' })
  const event = dropEvent({
    target: rowTarget('docs', 'dir'),
    entries: [
      dir('资料', [file('说明.md'), dir('图', [file('a.png')]), dir('空目录')]),
    ],
  })

  await view.onDropFiles(event)

  assert.deepEqual(sent, [
    { dir: 'docs/资料', name: '说明.md', mkdirs: true, overwrite: false },
    { dir: 'docs/资料/图', name: 'a.png', mkdirs: true, overwrite: false },
  ])
  // 有文件的目录由上传时补建，只有整棵空的才单独建一条 mkdir。
  assert.deepEqual(made, [{ dir: 'docs/资料', name: '空目录', parents: true }])
  assert.deepEqual(reloaded, ['docs'])
  assert.equal(event.defaultPrevented, true)
})

test('拖到空白处：落到当前打开文件所在的那一层', async () => {
  const { view, sent } = setup({ activeDir: 'src/app' })
  await view.onDropFiles(dropEvent({ entries: [file('a.txt')] }))
  assert.deepEqual(sent, [{ dir: 'src/app', name: 'a.txt', mkdirs: true, overwrite: false }])
})

test('拖到文件行：传进它所在的目录', async () => {
  const { view, sent } = setup()
  await view.onDropFiles(dropEvent({ target: rowTarget('src/app/main.js', 'file'), entries: [file('a.txt')] }))
  assert.deepEqual(sent, [{ dir: 'src/app', name: 'a.txt', mkdirs: true, overwrite: false }])
})

test('拖进来的不是文件就不动', async () => {
  const { view, sent } = setup()
  const event = dropEvent({ entries: [] })
  event.dataTransfer.types = ['text/plain']
  await view.onDropFiles(event)
  assert.deepEqual(sent, [])
  assert.equal(event.defaultPrevented, undefined)
})

test('拖拽中给落点目录描边，拖走后收掉', () => {
  const { view } = setup({ activeDir: 'root' })
  view.onDragOver(dropEvent({ target: rowTarget('docs', 'dir') }))
  assert.equal(view.dragOn.value, true)
  assert.equal(view.dropDir.value, 'docs')
  view.onDragLeave({ relatedTarget: new globalThis.Element(), currentTarget: { contains: () => false } })
  assert.equal(view.dragOn.value, false)
  assert.equal(view.dropDir.value, '')
})

test('同名先问一句：覆盖就重传，跳过就换一个', async () => {
  const { view, sent, tasks } = setup({ conflicts: { 'docs/a.txt': true } })
  const event = dropEvent({ target: rowTarget('docs', 'dir'), entries: [file('a.txt'), file('b.txt')] })
  const done = view.onDropFiles(event)
  await until(() => view.uploadAsk.on)
  assert.equal(view.uploadAsk.on, true)
  assert.equal(view.uploadAsk.name, 'a.txt')
  view.answerUpload('overwrite')
  await done

  assert.deepEqual(sent.map((item) => [item.dir, item.name, item.overwrite]), [
    ['docs', 'a.txt', false],
    ['docs', 'a.txt', true],
    ['docs', 'b.txt', false],
  ])
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0].terminal.state, 'done')
  assert.equal(tasks[0].terminal.options.message, '已上传 2 个文件')
})

test('勾选对所有冲突应用覆盖，后续同名不再弹框', async () => {
  const { view, sent, tasks } = setup({ conflicts: { 'docs/a.txt': true, 'docs/b.txt': true } })
  const event = dropEvent({ target: rowTarget('docs', 'dir'), entries: [file('a.txt'), file('b.txt')] })
  const done = view.onDropFiles(event)
  await until(() => view.uploadAsk.on)
  view.uploadAsk.applyAll = true
  view.answerUpload('overwrite')
  await done
  assert.deepEqual(sent.map((item) => [item.dir, item.name, item.overwrite]), [
    ['docs', 'a.txt', false],
    ['docs', 'a.txt', true],
    ['docs', 'b.txt', false],
    ['docs', 'b.txt', true],
  ])
  assert.equal(tasks[0].terminal.state, 'done')
})

test('勾选对所有冲突应用跳过，后续同名全部跳过', async () => {
  const { view, sent, tasks } = setup({ conflicts: { 'docs/a.txt': true, 'docs/b.txt': true } })
  const event = dropEvent({ target: rowTarget('docs', 'dir'), entries: [file('a.txt'), file('b.txt')] })
  const done = view.onDropFiles(event)
  await until(() => view.uploadAsk.on)
  view.uploadAsk.applyAll = true
  view.answerUpload('skip')
  await done
  assert.deepEqual(sent.map((item) => [item.dir, item.name, item.overwrite]), [
    ['docs', 'a.txt', false],
    ['docs', 'b.txt', false],
  ])
  assert.equal(tasks[0].terminal.state, 'done')
  assert.equal(tasks[0].terminal.options.level, 'info')
  assert.equal(tasks[0].terminal.options.message, '已跳过 2 个同名文件')
})

test('上传进度写入统一进度通知，完成后给出完成通知', async () => {
  const { view, tasks } = setup({ activeDir: 'root' })
  await view.onDropFiles(dropEvent({ entries: [file('a.txt')] }))
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0].options.title, '上传 a.txt')
  assert.equal(tasks[0].options.cancellable, true)
  assert.equal(tasks[0].updates.some((item) => item.percent === 100), true)
  assert.equal(tasks[0].terminal.state, 'done')
  assert.equal(tasks[0].terminal.options.message, '上传完成')
})

test('上传失败时进度任务收尾为失败并带原因', async () => {
  const { view, tasks } = setup({
    activeDir: 'root',
    uploadFail: Object.assign(new Error('写不了'), { status: 403 }),
  })
  await view.onDropFiles(dropEvent({ entries: [file('a.txt')] }))
  assert.equal(tasks[0].terminal.state, 'failed')
  assert.equal(tasks[0].terminal.error, '写不了')
})

test('取消上传会中断当前请求并收尾为已取消', async () => {
  const { view, tasks, sent } = setup({ activeDir: 'root', hang: true })
  const done = view.onUploadPicked({
    target: { files: [{ name: 'big.bin', size: 1024 }], value: 'x' },
  })
  await until(() => tasks.length && tasks[0].updates.length)
  tasks[0].cancel()
  await done
  assert.equal(sent.length, 1)
  assert.equal(tasks[0].terminal.state, 'cancelled')
  assert.equal(tasks[0].terminal.options.message, '已取消上传')
})

test('选文件上传不补建目录，落点还是右键那一层', async () => {
  const { view, sent } = setup({ activeDir: '当前层' })
  view.pickUpload('选中目录')
  view.onUploadPicked({ target: { files: [{ name: 'a.txt' }], value: 'x' } })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(sent, [{ dir: '选中目录', name: 'a.txt', mkdirs: false, overwrite: false }])
})

test('建空目录失败只提示一句，其余照传', async () => {
  const { view, sent, notes } = setup({ mkdirFail: Object.assign(new Error('建不了'), { status: 403 }) })
  await view.onDropFiles(
    dropEvent({
      target: rowTarget('docs', 'dir'),
      entries: [dir('整棵都空', [dir('里面', [])]), file('顶上.txt')],
    }),
  )
  assert.deepEqual(notes, ['建不了'])
  assert.deepEqual(sent, [{ dir: 'docs', name: '顶上.txt', mkdirs: true, overwrite: false }])
})

test('只拖空目录进来：一个文件都不传，只把目录建出来', async () => {
  const { view, sent, made, reloaded } = setup()
  await view.onDropFiles(
    dropEvent({ target: rowTarget('docs', 'dir'), entries: [dir('空壳', [dir('里面', [])])] }),
  )
  assert.deepEqual(made, [{ dir: 'docs', name: '空壳', parents: true }])
  assert.deepEqual(sent, [])
  assert.deepEqual(reloaded, ['docs'])
})
