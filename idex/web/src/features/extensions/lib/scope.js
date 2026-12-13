/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 21:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 21:00:00
 * @FilePath: \idex\web\src\features\extensions\lib\scope.js
 * @Description: 当前工作区，供工作区作用域的插件设置挑存储那份。
 */

import { ref } from 'vue'

// 用 ref 存：设置草稿按工作区区分，切换工作区要让相关计算属性跟着重算。
const workspaceId = ref('')

export function setExtensionWorkspace(id) {
  workspaceId.value = String(id || '')
}

export function extensionWorkspace() {
  return workspaceId.value
}
