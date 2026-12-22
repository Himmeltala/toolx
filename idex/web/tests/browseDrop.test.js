/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 09:35:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 09:35:00
 * @FilePath: \idex\web\tests\browseDrop.test.js
 * @Description: 拖拽上传的摊平：目录一层层展开成文件清单，拿不到目录句柄时退回浏览器给的文件。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyDropDirs,
  joinRel,
  readDrop,
} from '../src/features/browse/lib/browseDrop.js'

// 造一个目录句柄：readEntries 每次只给一个，逼着摊平逻辑一直读到空批。
function dir(name, children = []) {
  return {
    isFile: false,
    isDirectory: true,
    name,
    createReader() {
      let left = [...children]
      return {
        readEntries(ok) {
          ok(left.splice(0, 1))
        },
      }
    },
  }
}

function file(name, size = 3) {
  return {
    isFile: true,
    isDirectory: false,
    name,
    file(ok) {
      ok({ name, size })
    },
  }
}

function brokenFile(name) {
  return {
    isFile: true,
    isDirectory: false,
    name,
    file(_ok, fail) {
      fail(new Error('读不出来'))
    },
  }
}

// 造一次拖拽：entries 走 webkitGetAsEntry，其余走 dataTransfer.files。
function drop({ entries = [], files = [], plain = [] } = {}) {
  const items = [
    ...entries.map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry })),
    ...plain.map((name) => ({ kind: 'file', webkitGetAsEntry: () => null, getAsFile: () => ({ name }) })),
  ]
  return { items, files: files.map((name) => ({ name })), types: ['Files'] }
}

test('拖一个目录进来：里的文件按相对目录摊平，目录也列出来', async () => {
  const data = drop({
    entries: [
      dir('资料', [
        file('说明.md'),
        dir('图', [file('a.png'), dir('备份', [file('b.png')])]),
        dir('空目录'),
      ]),
    ],
  })
  const read = await readDrop(data)

  assert.deepEqual(
    read.files.map((item) => [item.dir, item.name]),
    [
      ['资料', '说明.md'],
      ['资料/图', 'a.png'],
      ['资料/图/备份', 'b.png'],
    ],
  )
  assert.deepEqual(read.dirs, ['资料', '资料/图', '资料/图/备份', '资料/空目录'])
  assert.equal(read.truncated, false)
  assert.equal(read.files[0].file.name, '说明.md')
})

test('拖多个条目与多层目录：路径按各自的落点拼', async () => {
  const data = drop({
    entries: [dir('一级', [dir('二级', [file('x.txt')])]), file('顶上的.txt'), dir('另一个', [])],
  })
  const read = await readDrop(data)

  assert.deepEqual(
    read.files.map((item) => joinRel(item.dir, item.name)),
    ['一级/二级/x.txt', '顶上的.txt'],
  )
  assert.deepEqual(read.dirs, ['一级', '一级/二级', '另一个'])
})

test('拿不到目录句柄就退回 dataTransfer.files，行为和从前一样', async () => {
  const legacy = { items: null, files: [{ name: 'a.txt' }, { name: 'b.txt' }], types: ['Files'] }
  const read = await readDrop(legacy)
  assert.deepEqual(read.files.map((item) => item.name), ['a.txt', 'b.txt'])
  assert.deepEqual(read.dirs, [])

  // 有 items 但一个句柄都给不出来时，用 getAsFile 的结果。
  const read2 = await readDrop(drop({ plain: ['c.txt'] }))
  assert.deepEqual(read2.files.map((item) => item.name), ['c.txt'])
})

test('文件太多只传前面一部分，并告诉调用方截断了', async () => {
  const data = drop({ entries: [dir('多', [file('1.txt'), file('2.txt'), file('3.txt')])] })
  const read = await readDrop(data, { maxFiles: 2 })
  assert.equal(read.files.length, 2)
  assert.equal(read.truncated, true)
})

test('层级太深也停住，不会被软链接绕死', async () => {
  let deep = file('底.txt')
  for (let i = 0; i < 30; i += 1) deep = dir(`层${i}`, [deep])
  const read = await readDrop(drop({ entries: [deep] }), { maxDepth: 5 })
  assert.equal(read.truncated, true)
})

test('读不出来的单个文件跳过，不影响同目录其余文件', async () => {
  const data = drop({ entries: [dir('坏目录', [brokenFile('坏.txt'), file('好.txt')])] })
  const read = await readDrop(data)
  assert.deepEqual(read.files.map((item) => item.name), ['好.txt'])
})

test('只有空目录需要自己建：有文件的和带孩子的都不算', () => {
  const files = [
    { dir: 'a/b', name: 'x.txt' },
    { dir: '', name: '顶上.txt' },
  ]
  const dirs = ['a', 'a/b', 'a/c', 'a/c/深', '空']
  // a/c 下面全是空目录，建 a/c 时带上上级，a/c/深 与上层的 a 一起就有了。
  assert.deepEqual(emptyDropDirs(files, dirs), ['a/c', '空'])
  assert.deepEqual(emptyDropDirs(files, []), [])
  // 整棵都空时只回最外面那层，里面的空层由它带着建。
  assert.deepEqual(emptyDropDirs([], ['a', 'a/b']), ['a'])
})

test('joinRel 拼相对路径：空的那头省掉，多余的斜杠去掉', () => {
  assert.equal(joinRel('', 'a.txt'), 'a.txt')
  assert.equal(joinRel('资料', 'a.txt'), '资料/a.txt')
  assert.equal(joinRel('资料/', '/a.txt'), '资料/a.txt')
  assert.equal(joinRel('资料', ''), '资料')
  assert.equal(joinRel('', ''), '')
})
