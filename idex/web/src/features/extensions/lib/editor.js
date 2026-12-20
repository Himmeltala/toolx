/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 19:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 19:40:00
 * @FilePath: \idex\web\src\features\extensions\lib\editor.js
 * @Description: 编辑器上的插件用法：右键菜单项与格式化器，建立在通用宿主之上。
 */
import { extensionServicesFor } from './services.js'

function extensionOf(path) {
  const name = String(path || '')
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

// 格式化器认领文件：后缀清单或自定义判断。
function claims(formatter, path) {
  try {
    if (typeof formatter.test === 'function') return !!formatter.test(path)
    return (formatter.extensions || []).includes(extensionOf(path))
  } catch (err) {
    return false
  }
}

export function createEditorApi(host) {
  // 菜单项可带 hint 与 children，子项同样走行动作表。
  function mapMenuItem(extension, item, ctx, prefix) {
    if (!item || !item.id || !item.label) return null
    if (item.when && !item.when(ctx)) return null
    const settings = host.settingsOf(extension)
    const services = extensionServicesFor(extension.id)
    const mapped = {
      action: `ext.${extension.id}.${prefix}`,
      group: extension.id,
      label: item.label,
      icon: item.icon,
      hint: item.hint || '',
      disabled: typeof item.disabled === 'function' ? !!item.disabled(ctx) : !!item.disabled,
      run: () => item.run({ ...ctx, settings, services }),
    }
    if (Array.isArray(item.children) && item.children.length) {
      mapped.children = item.children
        .map((child, index) => mapMenuItem(
          extension,
          child,
          ctx,
          `${prefix}.${child && child.id ? child.id : index}`,
        ))
        .filter(Boolean)
    }
    return mapped
  }

  function menuItems(ctx, enabled) {
    const collected = []
    for (const { extension, value: item } of host.contributions('editor.menus', enabled)) {
      if (!item || !item.id || !item.label) continue
      collected.push({ extension, item, order: Number.isFinite(item.order) ? item.order : 0 })
    }
    // order 决定先后，同序保持登记顺序。
    collected.sort((left, right) => left.order - right.order)

    const items = []
    for (const { extension, item } of collected) {
      try {
        const mapped = mapMenuItem(extension, item, ctx, item.id)
        if (mapped) items.push(mapped)
      } catch (err) {
        // 一个插件的一项写错，不该把整张菜单拖垮。
        console.warn(`[idex] 插件 ${extension.id} 的菜单项 ${item.id} 出错`, err)
      }
    }
    return items
  }

  // 提供者值是函数或 { provide } 对象。
  function providers(point, enabled) {
    return host
      .contributions(point, enabled)
      .map(({ extension, value }) => ({
        extension,
        provide: typeof value === 'function' ? value : value && value.provide,
      }))
      .filter((entry) => typeof entry.provide === 'function')
  }

  async function completions(ctx, enabled) {
    const items = []
    for (const { extension, provide } of providers('editor.completions', enabled)) {
      try {
        const out = await provide({
          ...ctx,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        })
        if (Array.isArray(out)) items.push(...out)
        else if (out && Array.isArray(out.items)) items.push(...out.items)
      } catch (err) {
        console.warn(`[idex] 插件 ${extension.id} 的补全提供者出错`, err)
      }
    }
    return items
  }

  async function hover(ctx, enabled) {
    for (const { extension, provide } of providers('editor.hovers', enabled)) {
      try {
        const text = await provide({
          ...ctx,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        })
        if (typeof text === 'string' && text) return text
      } catch (err) {
        console.warn(`[idex] 插件 ${extension.id} 的悬停提供者出错`, err)
      }
    }
    return ''
  }

  async function diagnostics(ctx, enabled) {
    const found = []
    for (const { extension, provide } of providers('editor.diagnostics', enabled)) {
      try {
        const list = await provide({
          ...ctx,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        })
        if (Array.isArray(list)) found.push(...list)
      } catch (err) {
        console.warn(`[idex] 插件 ${extension.id} 的诊断提供者出错`, err)
      }
    }
    return found
  }

  function formattersFor(path, enabled) {
    return host
      .point('editor.formatters', enabled)
      .filter((formatter) => formatter && claims(formatter, path))
  }

  // 都不接返回 null 交回语言服务器；格式化失败原样上抛。
  async function format(ctx) {
    for (const { extension, value: formatter } of host.contributions('editor.formatters', ctx.enabled)) {
      if (!formatter || !claims(formatter, ctx.path)) continue
      const text = await formatter.format({
        ...ctx,
        settings: host.settingsOf(extension),
        services: extensionServicesFor(extension.id),
      })
      if (typeof text === 'string') return text
    }
    return null
  }

  // 资源管理器右键菜单：按文件类型或 when 认领，动作 id 带插件前缀，跑的时候现拼上下文。
  function explorerMenuItems(ctx, enabled) {
    const items = []
    for (const { extension, value: item } of host.contributions('explorer.menus', enabled)) {
      if (!item || !item.id || !item.label || typeof item.run !== 'function') continue
      try {
        if (typeof item.when === 'function' && !item.when(ctx)) continue
      } catch (err) {
        console.warn(`[idex] 插件 ${extension.id} 的资源管理器菜单 ${item.id} 判断出错`, err)
        continue
      }
      if ((typeof item.test === 'function' || Array.isArray(item.extensions))
        && !claims(item, ctx.path)) continue
      const settings = host.settingsOf(extension)
      const services = extensionServicesFor(extension.id)
      items.push({
        action: `ext-explorer.${extension.id}.${item.id}`,
        label: item.label,
        icon: item.icon || 'mdi-puzzle-outline',
        hint: item.hint || '',
        disabled: typeof item.disabled === 'function' ? !!item.disabled(ctx) : !!item.disabled,
        run: () => item.run({ ...ctx, settings, services }),
      })
    }
    return items
  }

  // 保存钩子：保存前按顺序改写文本，保存后跑动作；一个出错只记日志。
  function saveHooks(ctx, enabled) {
    return host
      .contributions('editor.saveHooks', enabled)
      .filter(({ value: hook }) => hook && (typeof hook.beforeSave === 'function' || typeof hook.afterSave === 'function'))
      .filter(({ value: hook }) => {
        if (typeof hook.test !== 'function' && !Array.isArray(hook.extensions)) return true
        return claims(hook, ctx.path)
      })
  }

  async function beforeSave(ctx, enabled) {
    let text = String(ctx.text ?? '')
    for (const { extension, value: hook } of saveHooks(ctx, enabled)) {
      if (typeof hook.beforeSave !== 'function') continue
      try {
        const out = await hook.beforeSave({
          ...ctx,
          text,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        })
        if (typeof out === 'string') text = out
      } catch (err) {
        console.warn(`[idex] 插件 ${extension.id} 的保存前钩子出错`, err)
      }
    }
    return text
  }

  function afterSave(ctx, enabled) {
    for (const { extension, value: hook } of saveHooks(ctx, enabled)) {
      if (typeof hook.afterSave !== 'function') continue
      Promise.resolve()
        .then(() => hook.afterSave({
          ...ctx,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        }))
        .catch((err) => console.warn(`[idex] 插件 ${extension.id} 的保存后钩子出错`, err))
    }
  }

  // 单插件结果不超过上限时原样返回，保留数组引用给编辑器判断 gutter 有没有变。
  const DECORATION_LIMIT = 2000
  const cappedCache = new WeakMap()
  function capList(list) {
    if (list.length <= DECORATION_LIMIT) return list
    let capped = cappedCache.get(list)
    if (!capped) {
      capped = list.slice(0, DECORATION_LIMIT)
      cappedCache.set(list, capped)
    }
    return capped
  }

  function combineChunks(chunks) {
    if (!chunks.length) return []
    if (chunks.length === 1) return capList(chunks[0])
    const out = []
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length && out.length < DECORATION_LIMIT; i += 1) {
        out.push(chunk[i])
      }
      if (out.length >= DECORATION_LIMIT) break
    }
    return out
  }

  // 编辑器装饰：行、区间与 gutter 三类，按顺序取各插件的结果再合并。
  async function decorations(ctx, enabled) {
    const { getText, ...base } = ctx || {}
    const chunks = { lines: [], marks: [], gutter: [] }
    for (const { extension, value: provide } of host.contributions('editor.decorations', enabled)) {
      if (typeof provide !== 'function') continue
      try {
        const viewCtx = {
          ...base,
          settings: host.settingsOf(extension),
          services: extensionServicesFor(extension.id),
        }
        if (typeof getText === 'function') {
          Object.defineProperty(viewCtx, 'text', {
            enumerable: true,
            configurable: true,
            get: getText,
          })
        }
        const data = await provide(viewCtx)
        for (const key of Object.keys(chunks)) {
          if (data && Array.isArray(data[key]) && data[key].length) chunks[key].push(data[key])
        }
      } catch (err) {
        console.warn(`[idex] 插件 ${extension.id} 的装饰提供者出错`, err)
      }
    }
    // 一次画太多会把编辑器拖住，三类各封顶。
    return {
      lines: combineChunks(chunks.lines),
      marks: combineChunks(chunks.marks),
      gutter: combineChunks(chunks.gutter),
    }
  }

  return {
    menuItems,
    explorerMenuItems,
    beforeSave,
    afterSave,
    decorations,
    formattersFor,
    format,
    completions,
    hover,
    diagnostics,
  }
}
