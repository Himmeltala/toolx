/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 21:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:10:33
 * @FilePath: \lib\exts\idex\_template\src\index.js
 * @Description: idex 扩展骨架：复制成 <名称>-ext 后改 id、名称与贡献点。
 */

export default {
  id: 'template',
  // 面向 idex 扩展接口第 3 版。
  apiVersion: 3,
  name: '扩展示例',
  defaultEnabled: false,
  // 安装前会列给用户确认。
  permissions: [],
  // scope: 'workspace' 表示按工作区各存一份。
  settings: {
    // 左侧分类路径：字符串一层，数组可嵌套任意层；缺省用扩展名。
    category: '扩展示例',
    icon: 'mdi-puzzle-outline',
    schema: [
      { key: 'enabled', label: '示例开关', description: '说明写在这里。', type: 'bool', default: true },
    ],
  },
  contributes: {
    // 编辑器右键菜单。
    'editor.menus': [
      {
        id: 'hello',
        label: '示例命令',
        icon: 'mdi-hand-wave-outline',
        run({ services }) {
          services.notify('来自扩展示例的问候')
        },
      },
    ],
    // 格式化器；没有就留空。
    'editor.formatters': [],
    // 补全 / 悬停 / 诊断提供者函数。
    'editor.completions': [],
    'editor.hovers': [],
    'editor.diagnostics': [],
    // 语言支持、配色、预览器与文件图标。
    'editor.languages': [],
    'editor.themes': [],
    'editor.viewers': [],
    'editor.fileHandlers': [],
    'ui.fileIcons': [],
    // 命令面板里的全局命令与快捷键。
    commands: [],
    keybindings: [],
    // 底部 Dock 视图。
    'dock.views': [],
    // 状态栏小条目。
    'statusbar.items': [],
  },
  activate(context) {
    // 监听宿主事件：context.services.events.on('file.saved', fn) 之类。
    // 清理函数除了 return，也可以 context.subscriptions.add(fn)。
    return () => {}
  },
}
