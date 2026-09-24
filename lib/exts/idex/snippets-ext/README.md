# 代码片段

按语言给常用模板，走 `editor.completions` 贡献点；在编辑器里输入片段名，补全列表出现「片段」条目，选中即插入。

## 支持的语言与片段

- JavaScript / TypeScript：`log`、`fn`、`af`、`forof`、`trycatch`、`promise`
- Vue：`vue`、`tpl`、`scriptsetup`，同时带 JS 片段
- Python：`def`、`class`、`ifmain`、`forin`、`tryexcept`、`withopen`
- Java：`main`、`class`、`sout`、`trycatch`
- Shell：`func`、`iffi`、`fordo`
- Markdown：`table`、`link`、`code`

## 设置

设置弹窗 →「扩展」→「代码片段」：按语言开关是否提供片段，默认全开。

## 限制

- 插入模板不带占位符与 tab stop，光标落在插入文本末尾。
- 片段是固定模板，不解析当前上下文。
