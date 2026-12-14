/*
 * @Author: Himmeltala
 * @Date: 2026-11-13 15:59:56
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \lib\web-shared\src\index.js
 * @Description: 共用代码入口：组件、组合式函数与工具统一导出。
 */

// 共用代码的入口：几个网页工程按包名引入这里导出的组件与函数。

import './styles/commons/base.css'

export { default as LogView } from './components/commons/LogView.vue'
export { DirectoryPicker, DirectoryNode } from './components/commons/DirectoryPicker/index.js'
export { default as FileTree } from './components/commons/FileTree/index.js'
export { default as ToolApp } from './components/services/ToolApp.vue'
export { default as WorkspaceList } from './components/services/WorkspaceList.vue'
export { default as WorkspaceShell } from './components/services/WorkspaceShell.vue'
export { default as ServiceTable } from './components/services/ServiceTable.vue'
export { default as RunLogPanel } from './components/services/RunLogPanel.vue'
export { createToolApi } from './utils/services/toolApi.js'
export { useStoredChoice } from './composables/services/useStoredChoice.js'
export { usePointerDrag, dropSide } from './composables/commons/usePointerDrag.js'
export { fileIcon } from './utils/commons/fileIcons.js'
export { copyText } from './utils/commons/clipboard.js'
export { symbolAt } from './utils/commons/codeSymbol.js'
export { ANIMATION_DEFAULTS, ANIMATION_PRESETS, animationVars, applyAnimation } from './utils/commons/animation.js'
export { treeRows, useFileTree } from './composables/commons/useFileTree.js'
export { useRunLog } from './composables/services/useRunLog.js'
export { useServiceActions } from './composables/services/useServiceActions.js'
export { useWorkspaceState } from './composables/services/useWorkspaceState.js'
export { LIVE_STATUSES, runningCount, serviceIcon } from './utils/services/serviceStatus.js'
