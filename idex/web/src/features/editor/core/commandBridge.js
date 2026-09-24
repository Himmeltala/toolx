/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 15:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 15:00:00
 * @FilePath: \idex\web\src\features\editor\core\commandBridge.js
 * @Description: 右键菜单到编辑器的命令通道：按文件路径找到编辑器实例执行命令。
 */

const runners = new Map()

// 挂载时登记执行器，返回的函数给 onBeforeUnmount 用。
export function registerEditorCommands(path, run) {
  if (!path) return () => {}
  runners.set(path, run)
  return () => {
    if (runners.get(path) === run) runners.delete(path)
  }
}

export function runEditorCommand(path, id) {
  const run = runners.get(path)
  return run ? run(id) : false
}
