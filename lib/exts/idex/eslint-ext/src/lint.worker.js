/*
 * @Author: Himmeltala
 * @Date: 2026-12-19 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-19 00:00:00
 * @FilePath: \lib\exts\idex\eslint-ext\src\lint.worker.js
 * @Description: ESLint 诊断的工作线程入口：收文本与选项，回结果或错误。
 */

import { lintText, fixText } from './lint.js'

self.onmessage = (event) => {
  const { id, mode, text, options } = event.data || {}
  try {
    const result = mode === 'fix' ? fixText(text, options) : lintText(text, options)
    self.postMessage({ id, result })
  } catch (err) {
    self.postMessage({ id, error: err && err.message ? err.message : String(err) })
  }
}
