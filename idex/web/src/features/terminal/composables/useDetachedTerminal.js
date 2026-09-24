/*
 * @Author: Himmeltala
 * @Date: 2026-12-11 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\terminal\composables\useDetachedTerminal.js
 * @Description: 把终端分离到独立浏览器窗口：开窗、记住位置、关窗后交回 Dock。
 */
import { toast } from '../../../utils/notice'
import { useDockStore } from '../../../stores/dock'
import { useTerminalsStore } from '../../../stores/terminals'

const WINDOW_NAME = 'idex-terminal-detached'
const BOUNDS_KEY = 'idex.terminal-detached-bounds'
const POLL_MS = 500
const DEFAULT_WIDTH = 900
const DEFAULT_HEIGHT = 560

let win = null
let timer = 0
let savedBounds = ''

function readBounds() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(BOUNDS_KEY) || 'null')
    if (!raw) return null
    const bounds = ['left', 'top', 'width', 'height'].map((key) => Number(raw[key]))
    if (!bounds.every((value) => Number.isFinite(value))) return null
    return { left: bounds[0], top: bounds[1], width: bounds[2], height: bounds[3] }
  } catch (err) {
    return null
  }
}

// 上次的位置原样用，第二块屏可能在负坐标；尺寸只挡掉明显的坏值。
function windowFeatures(bounds) {
  const size = bounds
    ? [
        `left=${Math.round(bounds.left)}`,
        `top=${Math.round(bounds.top)}`,
        `width=${Math.max(320, Math.round(bounds.width))}`,
        `height=${Math.max(200, Math.round(bounds.height))}`,
      ]
    : [`width=${DEFAULT_WIDTH}`, `height=${DEFAULT_HEIGHT}`]
  return ['popup=yes', ...size].join(',')
}

function rememberBounds() {
  if (!win || win.closed) return
  try {
    const bounds = {
      left: win.screenX,
      top: win.screenY,
      width: win.outerWidth,
      height: win.outerHeight,
    }
    if (![bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite)) return
    const raw = JSON.stringify(bounds)
    if (raw === savedBounds) return
    savedBounds = raw
    window.localStorage.setItem(BOUNDS_KEY, raw)
  } catch (err) {
    // 窗口已经关了或拿不到尺寸，下次再记。
  }
}

function stopPolling() {
  if (timer) clearInterval(timer)
  timer = 0
}

function detachedTerminalOpen() {
  return !!win && !win.closed
}

export function focusDetachedTerminal() {
  if (!detachedTerminalOpen()) return false
  try {
    win.focus()
  } catch (err) {
    // 窗口正在关，忽略。
  }
  return true
}

export function detachTerminal(groupId) {
  if (focusDetachedTerminal()) return true
  const terminals = useTerminalsStore()
  const dock = useDockStore()
  const wsId = terminals.wsOf(groupId)
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('detached-terminal', groupId || '')
  if (wsId) url.searchParams.set('ws', wsId)
  // 必须在点击事件里开窗，否则会被弹窗拦截。
  const popup = window.open(url.toString(), WINDOW_NAME, windowFeatures(readBounds()))
  if (!popup) {
    toast('浏览器挡住了独立窗口，检查地址栏右侧的弹窗拦截', 'error')
    return false
  }
  win = popup
  savedBounds = ''
  // 主窗口退出这组会话：同一个 PTY 只留独立窗口一个订阅者，resize 不会互抢。
  terminals.disposeAll()
  dock.open = false
  stopPolling()
  timer = setInterval(() => {
    if (win && !win.closed) {
      rememberBounds()
      return
    }
    stopPolling()
    win = null
    // 分离期间主窗口清空过本地组：按布局把每个工作区的组都接回来，
    // 不能只靠面板挂载时接当前工作区，否则别的分组会消失。
    const wsIds = [
      ...new Set((terminals.layouts || []).map((entry) => entry && entry.wsId).filter(Boolean)),
    ]
    for (const wsId of wsIds) terminals.restore(wsId)
    dock.show('terminal')
  }, POLL_MS)
  return true
}
