/*
 * @Author: Himmeltala
 * @Date: 2026-11-21 00:03:36
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\src\composables\services\useStoredChoice.js
 * @Description: 
 */

import { computed } from 'vue'
import { useLocalStorage } from '@vueuse/core'

// 记在浏览器里的单选值：只认 allowed 里的，存着别的就回到 fallback。
export function useStoredChoice(key, allowed, fallback) {
  const saved = useLocalStorage(key, fallback, { writeDefaults: false })
  return computed({
    get: () => (allowed.includes(saved.value) ? saved.value : fallback),
    set: (value) => {
      saved.value = value
    },
  })
}
