/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:30:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseNavigation.js
 * @Description: 浏览页的前进后退历史：只记跳转，鼠标侧键与跳出去的动作都走这里。
 */

import { reactive } from 'vue'

const NAV_LIMIT = 200

export function useBrowseNavigation({ activePath, caret, navigate }) {
  // 只记跳转，不记光标移动；跳走后旧位置进 back，回来时倒到 forward。
  const history = reactive({ back: [], forward: [] })

  function position() {
    return { path: activePath(), line: caret.line || 1, column: caret.column || 1 }
  }

  function record(pos) {
    if (!pos || !pos.path) return
    const top = history.back[history.back.length - 1]
    if (top && top.path === pos.path && top.line === pos.line && top.column === pos.column) return
    history.back.push(pos)
    if (history.back.length > NAV_LIMIT) history.back.shift()
    history.forward.length = 0
  }

  async function to(target, from) {
    const here = position()
    if (here.path) from.push(here)
    await navigate(target)
  }

  async function back() {
    const target = history.back.pop()
    if (!target) return
    await to(target, history.forward)
  }

  async function forward() {
    const target = history.forward.pop()
    if (!target) return
    await to(target, history.back)
  }

  // 鼠标侧键在编辑器上按下时拦掉浏览器的整页前进后退，改走面板自己的历史。
  function onMouse(event) {
    if (event.button !== 3 && event.button !== 4) return
    const target = event.target
    if (!(target instanceof Element) || !target.closest('.cm-editor')) return
    event.preventDefault()
    if (event.type !== 'mouseup') return
    if (event.button === 3) back()
    else forward()
  }

  return { position, record, back, forward, onMouse }
}
