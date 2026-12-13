# 文件预览

在资源管理器里预览图片与 Office/PDF，不用先下载。

## 支持的类型

- 图片：`png` `jpg` `jpeg` `gif` `webp` `bmp` `ico` `svg` `avif`。默认缩进窗口，点一下看原始大小；SVG 可切回源码。
- 文档：`doc` `docx` `xls` `ppt` `pptx` `pdf`。Office 由后端转成 PDF 后按页渲染，支持缩放与下载。
- Word：`docx`，预览同上；页签右键「导出为 Markdown」用 pandoc 转 GFM，图片以 data URI 内嵌。旧版 `doc` 只预览。
- 表格：`xlsx` `xlsm`，预览同上；页签右键「导出为 CSV」只导第一张工作表，UTF-8 带 BOM。旧版 `xls` 只预览，不导出。

## 贡献点

`editor.viewers`：每项是 `{ id, label, source, extensions, load, actions? }`。

- `label`：预览时切回源码的按钮文字。
- `source`：`raw` 取原文件地址，`preview` 取后端转换后的预览地址。
- `load`：返回预览组件的动态 import；组件收到 `url`、`name`、`path`、`size`，需要切回源码时 `emit('source')`。
- `actions`：页签右键动作，形状与 `editor.fileHandlers.actions` 相同；回调拿到 `path`、`wsId`、`text` 与编辑器上下文。二进制预览设 `needsText: false`，宿主就不把整份文件读成文本。

## 实现说明

- PDF 渲染用 pdfjs-dist，按页懒渲染。
- 组件与图片格式由本插件维护，idex 只负责把地址传进来。
- 不引 idex 私有源码；公共格式化用 `@toolx/web-shared/format`，运行环境由宿主提供 Vue/Vuetify，其余依赖是 `pdfjs-dist`。

## 权限

- `files`：读取工作区文件用于预览。
