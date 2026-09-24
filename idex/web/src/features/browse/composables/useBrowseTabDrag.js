/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:30:00
 * @FilePath: \idex\web\src\features\browse\composables\useBrowseTabDrag.js
 * @Description: 页签拖拽：按住挪出一点就进入拖动，松开按落点换位置，原地点仍是切换。
 */

import { reactive } from 'vue'

const DRAG_THRESHOLD = 4

export function useBrowseTabDrag({ tabs, tabbar, activate, move }) {
  const drag = reactive({ active: false, path: '', drop: -1 })
  let press = null
  let suppressClick = false

  function onClick(tab) {
    if (suppressClick) {
      suppressClick = false
      return
    }
    activate(tab)
  }

  function onPointerDown(tab, event) {
    if (event.button !== 0 || event.target.closest('.tab-close')) return
    cancel()
    press = { path: tab.path, x: event.clientX, y: event.clientY }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp, { once: true })
  }

  function start(x) {
    if (!press) return
    drag.active = true
    drag.path = press.path
    drag.drop = tabs.value.findIndex((item) => item.path === press.path)
    document.body.classList.add('browse-tab-dragging')
    updateDrop(x)
  }

  function onPointerMove(event) {
    if (!press) return
    if (!drag.active) {
      // 挪出一点距离就直接进入拖动，不用等长按。
      const moved = Math.abs(event.clientX - press.x) + Math.abs(event.clientY - press.y)
      if (moved <= DRAG_THRESHOLD) return
      start(event.clientX)
    }
    event.preventDefault()
    updateDrop(event.clientX)
  }

  function updateDrop(x) {
    const root = tabbar()
    const nodes = root ? [...root.querySelectorAll('.tab')] : []
    let drop = nodes.length
    for (const [index, node] of nodes.entries()) {
      const rect = node.getBoundingClientRect()
      if (x < rect.left + rect.width / 2) {
        drop = index
        break
      }
    }
    drag.drop = drop
  }

  function onPointerUp() {
    const active = drag.active
    const from = drag.path
    const drop = drag.drop
    cancel()
    if (!active) return
    // 松开后浏览器还会补一个 click，别让它再切一次页签。
    suppressClick = true
    setTimeout(() => {
      suppressClick = false
    }, 0)
    const index = tabs.value.findIndex((item) => item.path === from)
    if (index < 0 || drop < 0) return
    const target = drop > index ? drop - 1 : drop
    if (target !== index) move(from, target)
  }

  function cancel() {
    press = null
    drag.active = false
    drag.path = ''
    drag.drop = -1
    document.body.classList.remove('browse-tab-dragging')
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
  }

  return { drag, onClick, onPointerDown, cancel }
}
