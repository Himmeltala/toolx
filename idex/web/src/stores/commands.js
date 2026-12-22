/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:17:44
 * @FilePath: \idex\web\src\stores\commands.js
 * @Description: 内置命令登记表：App 注册一次，快速打开的 > 模式与它们合并展示。
 */

import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useCommandsStore = defineStore('commands', () => {
  // 每项：{ id, label, description?, icon?, run({ wsId }) }。
  const items = ref([])

  function register(list) {
    items.value = Array.isArray(list) ? list : []
  }

  return { items, register }
})
