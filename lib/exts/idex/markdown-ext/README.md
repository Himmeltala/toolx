# Markdown 编辑器

给 idex 的文件编辑器提供 Markdown 能力：源码、视图、双栏三种模式，以及 Mermaid 图预览。

- 贡献点：`editor.fileHandlers`
- 支持扩展名：`md`、`markdown`、`mdown`、`mkd`
- 默认模式：双栏

停用后 Markdown 文件只按源码打开，不再渲染视图，也不会回落到共享库的 Markdown 实现。

## Mermaid

代码块标记为 `mermaid` 时画成图。图渲染好后可右键：

- 下载 PNG，透明背景
- 复制图片到剪贴板

HTTP 页面拿不到图片剪贴板 API，浏览器只允许在 HTTPS 或 localhost 下复制图片；其它情况会提示原因，不会假装成功。

## 导出

文件页签右键提供「导出 Word」与「导出 PDF」：

- Word：后端 pandoc `gfm → docx`；需要 `pandoc` 3.x（`apt install pandoc`，或设 `IDEX_PANDOC`）。
- PDF：pandoc 先出 docx，再交给 LibreOffice 转 PDF；需要 `soffice`（或设 `IDEX_SOFFICE`），版式与 Word 一致。
- Mermaid 先在前端画成透明 PNG，随请求一起提交；后端按围栏顺序替换成图片。
- 渲染失败的 Mermaid 保留为代码块，不中断导出。
- 已内置 `backend/reference.docx`：标题与副标题为黑色，避免 pandoc 默认的蓝色 `accent1`；替换这个文件即可改样式与中文字体。

## 依赖

- `markdown-it`：解析 Markdown
- `mermaid`：渲染图表
- 后端：`pandoc`、LibreOffice（PDF）

安装依赖：

```bash
./install.sh --deps pandoc,libreoffice
```
