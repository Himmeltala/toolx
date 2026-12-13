/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 15:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:50:00
 * @FilePath: \idex\web\src\features\extensions\lib\host.js
 * @Description: 插件宿主：登记插件、归一贡献点，按安装状态交给各处的使用方。
 */

import { extensionServicesFor } from './services.js'

// 宿主接口版本：插件必须声明同一个 apiVersion，缺省或版本不同都不加载。
export const EXTENSION_API = 3

function supports(extension) {
  return extension.apiVersion === EXTENSION_API
}

// 插件自己登记清理函数，卸载或停用时一次性跑完。
function createSubscriptions(extensionId) {
  const items = []
  return {
    add(fn) {
      if (typeof fn === 'function') items.push(fn)
      return fn
    },
    dispose() {
      while (items.length) {
        try {
          items.pop()()
        } catch (err) {
          console.warn(`[idex] 插件 ${extensionId} 的清理出错`, err)
        }
      }
    },
  }
}

export function contributionsOf(extension) {
  const points = new Map()
  if (!extension.contributes || typeof extension.contributes !== 'object') return points
  for (const [point, value] of Object.entries(extension.contributes)) {
    if (!point) continue
    const values = Array.isArray(value) ? value : [value]
    if (!values.length) continue
    points.set(point, [...(points.get(point) || []), ...values])
  }
  return points
}

// 插件只拿到一份上下文，不直接摸 idex 的组件与状态。
export function createExtensionHost(initial = [], { settingsFor = null } = {}) {
  let entries = []
  const disposers = new Map()
  // 安装清单：为 null 时全部算启用，App 按实际安装状态同步。
  let enabledFilter = null
  // 插件清单比宿主能力先到；等 services 接上再跑 activate。
  let servicesReady = false

  // 设置弹窗负责渲染，这里只把当前值交给插件；App 拿到设置仓库后接上来源。
  function setSettingsProvider(provider) {
    settingsFor = typeof provider === 'function' ? provider : null
  }

  function settingsOf(extension) {
    if (!settingsFor) throw new Error('插件设置还没接上')
    return settingsFor(extension)
  }

  // 没给安装清单就全用。
  function active(enabled) {
    if (!Array.isArray(enabled)) return entries
    const set = new Set(enabled)
    return entries.filter((entry) => set.has(entry.extension.id))
  }

  // 某个贡献点上已安装插件给出的值，附上所属插件。
  function contributions(point, enabled) {
    const items = []
    for (const entry of active(enabled)) {
      for (const value of entry.points.get(point) || []) {
        items.push({ extension: entry.extension, value })
      }
    }
    return items
  }

  function point(pointName, enabled) {
    return contributions(pointName, enabled).map((item) => item.value)
  }

  function deactivateAll() {
    for (const [id, dispose] of disposers) {
      try {
        dispose()
      } catch (err) {
        console.warn(`[idex] 插件 ${id} 的清理函数出错`, err)
      }
    }
    disposers.clear()
  }

  function isActive(id) {
    return !enabledFilter || enabledFilter.has(id)
  }

  // activate 返回的函数在卸载或重载前调用；只有已安装的插件才启动。
  function syncActive() {
    for (const entry of entries) {
      const id = entry.extension.id
      if (isActive(id) && !disposers.has(id)) {
        const activate = entry.extension.activate
        if (typeof activate !== 'function') continue
        // 宿主能力没登记前启动，插件拿到的是半份 services。
        if (!servicesReady) continue
        try {
          // 清理统一进 dispose bag：activate 自己的返回值与 subscriptions 里的都算。
          const subscriptions = createSubscriptions(id)
          // 设置来源可能晚于插件清单接上；这里只给懒入口，真要值时再报错。
          const settings = {
            get: (key) => settingsOf(entry.extension).get(key),
          }
          const dispose = activate({
            extension: entry.extension,
            settings,
            services: extensionServicesFor(id),
            subscriptions,
            log: (...args) => console.log(`[idex:${id}]`, ...args),
          })
          disposers.set(id, () => {
            subscriptions.dispose()
            if (typeof dispose === 'function') dispose()
          })
        } catch (err) {
          console.warn(`[idex] 插件 ${id} 启动出错`, err)
        }
      } else if (!isActive(id) && disposers.has(id)) {
        try {
          disposers.get(id)()
        } catch (err) {
          console.warn(`[idex] 插件 ${id} 的清理函数出错`, err)
        }
        disposers.delete(id)
      }
    }
  }

  // 插件异步加载，加载完把清单换进来。
  function setExtensions(list) {
    deactivateAll()
    entries = (list || [])
      .filter((extension) => extension && supports(extension))
      .map((extension) => ({ extension, points: contributionsOf(extension) }))
    syncActive()
    return entries.map((entry) => entry.extension)
  }

  // 安装状态变化：启用的启动、卸载的清理。
  function setEnabled(list) {
    enabledFilter = Array.isArray(list) ? new Set(list) : null
    syncActive()
  }

  // 加载插件时宿主能力还没登记；接上 services 后重跑 activate，
  // 让插件拿到完整上下文，而不是只有事件总线的半份。
  function reactivate() {
    servicesReady = true
    deactivateAll()
    syncActive()
  }

  if (Array.isArray(initial) && initial.length) setExtensions(initial)

  return {
    apiVersion: EXTENSION_API,
    get extensions() {
      return entries.map((entry) => entry.extension)
    },
    contributions,
    point,
    settingsOf,
    setSettingsProvider,
    setExtensions,
    setEnabled,
    reactivate,
    dispose: deactivateAll,
  }
}
