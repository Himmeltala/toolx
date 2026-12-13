# Office 预览转换

把工作区里的 Office 文档转成 PDF 给预览器用。

## 支持

`doc` `docx` `xls` `xlsx` `xlsm` `ppt` `pptx` `pdf`

PDF 直接下发，不转换。

## 依赖

- 预览与 CSV 导出：本机装 LibreOffice（`soffice`），可用 `IDEX_SOFFICE` 指定。
- docx 转 Markdown：本机装 pandoc 3.x，可用 `IDEX_PANDOC` 指定。

## 贡献点

后端 `preview.converters`：后缀 → `preview_pdf(root, rel, cache_dir)`，返回转换后的 PDF 路径。

后端 `routes.read`：

- `office/sheet-csv`：按 `ws` 与 `path` 把 `xlsx`/`xlsm` 第一张工作表转 CSV，UTF-8 带 BOM。
- `office/docx-markdown`：把 `docx` 用 pandoc 转 GFM，图片以 data URI 内嵌；不能内嵌的类型在文末注明。

两个接口都返回 base64，路径限定在工作区内。

缓存放在 idex 的 previews 目录，按文件指纹失效；并发转换最多两个。

停用本插件后，`viewers-ext` 仍能看图片，但 Office/PDF 预览会提示没有插件能转换这个文件。

## 权限

- 读取工作区文件
- 执行本机 LibreOffice
