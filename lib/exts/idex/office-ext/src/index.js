/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 03:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:11:00
 * @FilePath: \lib\exts\idex\office-ext\src\index.js
 * @Description: Office 预览转换插件：转换能力在后端，前端只提供面板条目。
 */
export default {
  id: 'office',
  apiVersion: 3,
  name: 'Office 预览转换',
  defaultEnabled: true,
  // 后端读工作区文件，并用本机 LibreOffice 转换。
  permissions: ['files', 'shell'],
  contributes: {},
}
