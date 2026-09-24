/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 17:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 17:20:00
 * @FilePath: \idex\web\tests\activeEditor.test.js
 * @Description: 当前编辑器桥接：选区转发、替换转发与没开编辑器时的行为。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  activeEditorSelection,
  applyActiveEditorEdit,
  setActiveEditorApi,
} from '../src/features/editor/lib/activeEditor.js'

const selection = {
  path: 'a.js',
  from: { line: 1, character: 0 },
  to: { line: 1, character: 3 },
  text: 'foo',
}

test('登记后选区与替换都转发给当前编辑器', () => {
  const calls = []
  setActiveEditorApi({
    selection: () => selection,
    applyEdit: (range, text) => {
      calls.push([range, text])
      return true
    },
  })
  assert.deepEqual(activeEditorSelection(), selection)
  const range = { from: { line: 2, character: 0 }, to: { line: 2, character: 4 } }
  assert.equal(applyActiveEditorEdit(range, 'bar'), true)
  assert.deepEqual(calls, [[range, 'bar']])
})

test('摘掉之后选区为空，改写抛错', () => {
  setActiveEditorApi(null)
  assert.equal(activeEditorSelection(), null)
  assert.throws(() => applyActiveEditorEdit({ from: { line: 1, character: 0 } }, 'x'), /没有打开的编辑器/)
  assert.equal(activeEditorSelection(), null)
})
