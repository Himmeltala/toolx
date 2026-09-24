# Office 预览转换

把工作区里的 Office 文档转成 PDF 给预览器用。

## 支持

`doc` `docx` `xls` `xlsx` `xlsm` `ppt` `pptx` `pdf`

PDF 直接下发，不转换。

## 依赖

本机装 LibreOffice（`soffice`）；可用环境变量 `IDEX_SOFFICE` 指定可执行文件。

## 贡献点

后端 `preview.converters`：扩展名 → `preview_pdf(root, rel, cache_dir)`，返回转换后的 PDF 路径。

缓存放在 idex 的 previews 目录，按文件指纹失效；并发转换最多两个。

停用本扩展后，`viewers-ext` 仍能看图片，但 Office/PDF 预览会提示没有扩展能转换这个文件。

## 权限

- 读取工作区文件
- 执行本机 LibreOffice
