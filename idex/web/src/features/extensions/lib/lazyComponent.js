/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 16:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 16:00:00
 * @FilePath: \idex\web\src\features\extensions\lib\lazyComponent.js
 * @Description: 插件给的组件加载器包成异步组件；同一个加载器只包一次。
 */
import { defineAsyncComponent } from 'vue'

const cache = new Map()

export function lazyComponentOf(load) {
  if (typeof load !== 'function') return null
  if (!cache.has(load)) {
    cache.set(load, defineAsyncComponent({ loader: load, delay: 0 }))
  }
  return cache.get(load)
}
