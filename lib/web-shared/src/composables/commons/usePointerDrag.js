/*
 * @Author: Himmeltala
 * @Date: 2026-12-14 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-14 00:00:00
 * @FilePath: \lib\web-shared\src\composables\commons\usePointerDrag.js
 * @Description: 共享的指针拖拽：按下挪出阈值后开始拖动，落点由调用方按元素判断，松手回调结果并吞掉补发的点击。
 */

import { reactive } from 'vue'

const DEFAULT_THRESHOLD = 4

// 拖拽元素与落点之间的前后半区判断，横向或纵向列表共用。
export function dropSide(element, event, axis = 'x') {
  const box = element.getBoundingClientRect()
  const point = axis === 'y' ? event.clientY : event.clientX
  const start = axis === 'y' ? box.top : box.left
  const size = axis === 'y' ? box.height : box.width
  return point > start + size / 2 ? 'after' : 'before'
}

export function usePointerDrag({
  threshold = DEFAULT_THRESHOLD,
  bodyClass = '',
  onStart = null,
  onMove = null,
  onDrop = null,
  onCancel = null,
} = {}) {
  const drag = reactive({ active: false, item: null })
  let press = null
  let suppressClick = false

  function clearListeners() {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    if (bodyClass && typeof document !== 'undefined') {
      document.body.classList.remove(bodyClass)
    }
  }

  function reset() {
    clearListeners()
    drag.active = false
    drag.item = null
    press = null
  }

  function onPointerMove(event) {
    if (!press) return
    if (!drag.active) {
      const moved = Math.abs(event.clientX - press.x) + Math.abs(event.clientY - press.y)
      if (moved <= threshold) return
      drag.active = true
      drag.item = press.item
      if (bodyClass && typeof document !== 'undefined') {
        document.body.classList.add(bodyClass)
      }
      onStart?.(press.item, event)
    }
    event.preventDefault()
    onMove?.(press.item, event)
  }

  function finish(event, dropped) {
    if (!press) return
    const active = drag.active
    const item = press.item
    reset()
    if (!active) return
    if (dropped) {
      // 松开后浏览器还会补一个 click，别让它再触发一次点击逻辑。
      suppressClick = true
      setTimeout(() => {
        suppressClick = false
      }, 0)
      onDrop?.(item, event)
    } else {
      onCancel?.(item, event)
    }
  }

  function onPointerUp(event) {
    finish(event, true)
  }

  function onPointerCancel(event) {
    finish(event, false)
  }

  function onPointerDown(item, event) {
    if (!event || event.button !== 0 || event.isPrimary === false) return
    cancel()
    press = { item, x: event.clientX, y: event.clientY }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
  }

  function cancel() {
    const active = drag.active
    const item = press?.item
    reset()
    if (active) onCancel?.(item)
  }

  // 点击回调开头调用：拖拽刚结束时返回 true，消费掉这次补发的点击。
  function consumeClick() {
    if (!suppressClick) return false
    suppressClick = false
    return true
  }

  return { drag, onPointerDown, consumeClick, cancel }
}
