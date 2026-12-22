/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 00:00:00
 * @FilePath: \idex\web\src\features\shell\composables\useSidebarResize.js
 * @Description: 侧栏宽度拖动：支持左右两侧放置，右侧放置时向左拖为加宽。
 */
import { onBeforeUnmount, ref, watch } from 'vue'

const BODY_CLASS = 'web-shared-resizing'

export function useSidebarResize({ area, initial, min, rightMin, invert = false, persist = '' }) {
  const size = ref(stored())
  const resizing = ref(false)
  let startPos = 0
  let startSize = 0

  function stored() {
    if (!persist) return initial
    try {
      const value = Number(window.localStorage.getItem(persist))
      return Number.isFinite(value) && value > 0 ? value : initial
    } catch (err) {
      return initial
    }
  }

  function clamp(value) {
    const total = area.value ? area.value.clientWidth : 0
    const upper = total ? Math.max(min, total - rightMin) : Number.POSITIVE_INFINITY
    return Math.min(Math.max(value, min), upper)
  }

  function onMove(event) {
    const raw = event.clientX - startPos
    const delta = invert ? -raw : raw
    size.value = clamp(startSize + delta)
  }

  function stop() {
    if (!resizing.value) return
    resizing.value = false
    window.removeEventListener('pointermove', onMove)
    document.body.classList.remove(BODY_CLASS)
  }

  function start(event) {
    if (event.button !== 0) return
    resizing.value = true
    startPos = event.clientX
    startSize = size.value
    event.preventDefault()
    document.body.classList.add(BODY_CLASS)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop, { once: true })
  }

  function reset() {
    size.value = initial
  }

  watch(size, (value) => {
    if (!persist) return
    try {
      window.localStorage.setItem(persist, String(value))
    } catch (err) {
      // 存不进去就算了，不影响这次拖动。
    }
  })

  onBeforeUnmount(stop)

  return { size, resizing, start, stop, reset }
}
