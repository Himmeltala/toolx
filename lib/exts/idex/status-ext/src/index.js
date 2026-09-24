/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 13:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 13:20:00
 * @FilePath: \lib\exts\idex\status-ext\src\index.js
 * @Description: 状态栏扩展：显示当前文件的编码、换行符与大小。
 */

function encodingOf(text) {
  const value = String(text || '')
  // 宿主的文件接口按 UTF-8 解码，带 BOM 的会留下这个字符。
  return value.startsWith('\uFEFF') ? 'UTF-8 BOM' : 'UTF-8'
}

function newlineOf(ctx) {
  // 编辑器草稿统一是 \n，宿主另给了磁盘上的原始风格就用它。
  if (ctx.newline) return ctx.newline
  return String(ctx.text || '').includes('\r\n') ? 'CRLF' : 'LF'
}

function sizeText(text) {
  const bytes = new TextEncoder().encode(String(text || '')).length
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function shown(settings, key) {
  return settings.get(key) !== false
}

export default {
  id: 'status',
  // 面向 idex 扩展接口第 3 版。
  apiVersion: 3,
  name: '文件状态信息',
  defaultEnabled: true,
  permissions: [],
  settings: {
    category: '状态栏',
    icon: 'mdi-information-outline',
    schema: [
      {
        key: 'encoding',
        label: '显示编码',
        description: '在状态栏标出当前文件的编码。',
        type: 'bool',
        default: true,
      },
      {
        key: 'newline',
        label: '显示换行符',
        description: '按文件内容判断 LF 还是 CRLF。',
        type: 'bool',
        default: true,
      },
      {
        key: 'size',
        label: '显示文件大小',
        description: '按当前编辑内容算 UTF-8 字节数，未保存的改动也算进去。',
        type: 'bool',
        default: true,
      },
    ],
  },
  contributes: {
    'statusbar.items': [
      {
        id: 'encoding',
        title: '文件编码',
        text: (ctx) => (shown(ctx.settings, 'encoding') ? encodingOf(ctx.text) : ''),
        run() {},
      },
      {
        id: 'newline',
        title: '换行符',
        text: (ctx) => (shown(ctx.settings, 'newline') ? newlineOf(ctx) : ''),
        run() {},
      },
      {
        id: 'size',
        title: '文件大小',
        text: (ctx) => (shown(ctx.settings, 'size') ? sizeText(ctx.text) : ''),
        run() {},
      },
    ],
  },
}
