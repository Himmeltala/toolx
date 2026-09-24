# 文件预览

在资源管理器里预览图片与 Office/PDF，不用先下载。

## 支持的类型

- 图片：`png` `jpg` `jpeg` `gif` `webp` `bmp` `ico` `svg` `avif`。默认缩进窗口，点一下看原始大小；SVG 可切回源码。
- 文档：`doc` `docx` `xls` `xlsx` `xlsm` `ppt` `pptx` `pdf`。Office 由后端转成 PDF 后按页渲染，支持缩放与下载。

## 贡献点

`editor.viewers`：每项是 `{ id, label, source, extensions, load }`。

- `label`：预览时切回源码的按钮文字。
- `source`：`raw` 取原文件地址，`preview` 取后端转换后的预览地址。
- `load`：返回预览组件的动态 import；组件收到 `url`、`name`、`path`、`size`，需要切回源码时 `emit('source')`。

## 实现说明

- PDF 渲染用 pdfjs-dist，按页懒渲染。
- 组件与图片格式由本扩展维护，idex 只负责把地址传进来。
- 不引用 idex 或 `lib/web-shared` 的源码；除宿主提供的 Vue/Vuetify 运行环境外，只依赖 `pdfjs-dist`。

## 权限

- `files`：读取工作区文件用于预览。
