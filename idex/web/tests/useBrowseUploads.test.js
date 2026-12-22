/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 09:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 09:40:00
 * @FilePath: \idex\web\tests\useBrowseUploads.test.js
 * @Description: 浏览页上传：拖目录整份传的落点与顺序、同名冲突的处理、空目录的补建。
 */

import test, { after } from 'node:test'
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

const opened = []
// 传完会挂一个几秒后收起面板的定时器，测完就撤掉，别拖着进程不退。
after(() => {
  for (const view of opened) view.clearUploads()
})

function setup({ activeDir = '', conflicts = {}, mkdirFail = null } = {}) {
  const sent = []
  const made = []
  const reloaded = []
  const notes = []
  const view = useBrowseUploads({
    wsId: () => 'w',
    activeDir: () => activeDir,
    reload: async (dir) => {
      reloaded.push(dir)
    },
    notice: (text) => notes.push(text),
    client: {
      upload: async (ws, dir, item, options) => {
        sent.push({ dir, name: item.name, mkdirs: !!options.mkdirs, overwrite: !!options.overwrite })
        const key = `${dir}/${item.name}`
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
  opened.push(view)
  return { view, sent, made, reloaded, notes }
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
  const { view, sent } = setup({ conflicts: { 'docs/a.txt': true } })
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
  assert.equal(view.uploads.value.filter((item) => item.state === 'done').length, 2)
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
