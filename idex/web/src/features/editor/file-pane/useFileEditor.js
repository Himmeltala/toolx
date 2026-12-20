/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:19:44
 * @FilePath: \idex\web\src\features\editor\file-pane\useFileEditor.js
 * @Description: 文件草稿与保存状态：取数、落盘、换行风格与未保存判断。
 */
import { computed, reactive, ref } from 'vue'
import { Text } from '@codemirror/state'

// 文件草稿与保存状态。取数与落盘、着色与行数分别归调用方和文件类型处理器，这里只管草稿。
export function useFileEditor({
  loader,
  saver,
  beforeSave = null,
  version = null,
  liveDoc = null,
  liveText = null,
}) {
  const path = ref('')
  const state = reactive({
    base: '',
    draft: '',
    // 磁盘上是 LF 还是 CRLF；草稿内部统一按 \n 换行。
    newline: '',
    loading: false,
    error: '',
    saving: false,
    saveError: '',
  })
  let seq = 0
  // 以编辑器文档为准比内容，长度或行数不同时可立刻判定，不必先拼整份字符串。
  const baseDoc = computed(() => Text.of(String(state.base ?? '').split('\n')))

  const dirty = computed(() => {
    if (version) version.value
    if (state.loading) return false
    const doc = liveDoc ? liveDoc() : null
    if (doc) return !doc.eq(baseDoc.value)
    const text = liveText ? liveText() : null
    if (text !== null && text !== undefined) return text !== state.base
    return state.draft !== state.base
  })

  async function load(target) {
    path.value = target
    const mine = ++seq
    state.loading = true
    state.error = ''
    state.saveError = ''
    state.base = ''
    state.draft = ''
    state.newline = ''
    try {
      const data = await loader(target)
      if (mine !== seq) return false
      state.base = (data.text || '').replace(/\r\n?/g, '\n')
      state.draft = state.base
      state.newline = data.newline || ''
      return true
    } catch (err) {
      if (mine !== seq) return false
      state.error = err.message
      return false
    } finally {
      if (mine === seq) state.loading = false
    }
  }

  async function save() {
    if (state.saving || !dirty.value || !path.value) return null
    const target = path.value
    state.saving = true
    state.saveError = ''
    try {
      // 保存前钩子可以直接改写文本，改过的内容先回填草稿再落盘。
      const text = typeof beforeSave === 'function'
        ? await beforeSave(target, state.draft)
        : state.draft
      const final = typeof text === 'string' ? text : state.draft
      if (final !== state.draft) state.draft = final
      const data = await saver(target, final)
      // 保存期间可能已经换到别的文件，那边的内容不能被这份草稿盖掉。
      if (path.value === target) state.base = final
      return data
    } catch (err) {
      if (path.value === target) state.saveError = err.message
      return null
    } finally {
      state.saving = false
    }
  }

  // 放弃这次改动：草稿退回打开时那份内容，文件本身不动。
  function discard() {
    if (state.saving) return
    state.draft = state.base
    state.saveError = ''
  }

  function reset() {
    seq += 1
    path.value = ''
    state.base = ''
    state.draft = ''
    state.newline = ''
    state.loading = false
    state.error = ''
    state.saving = false
    state.saveError = ''
  }

  return { path, state, dirty, load, save, discard, reset }
}
