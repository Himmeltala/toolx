# ESLint 诊断

浏览器内跑 ESLint，把结果并进编辑器的问题列表：行号前的圆点、问题弹窗与统计都跟着出。

## 用法

打开 `.js`、`.mjs`、`.cjs`、`.jsx` 文件，停止输入约 1 秒后自动检查：

- 按 ESLint 推荐规则报错，消息后面带规则名，例如 `'a' is assigned a value but never used. (no-unused-vars)`。
- 语法错误也是一条错误，行号指到出错处。
- 浏览器与 Node 的常见全局名（`window`、`document`、`process`、`require`）预先登记，不会误报未定义。
- 与语言服务器的诊断合在一起显示，不互相覆盖。

不读工作区的 ESLint 配置：浏览器里没有 Node 的配置加载能力，规则固定用推荐集。要按项目配置检查，交给语言服务器或命令行。

## 设置

设置弹窗 →「扩展」→「ESLint」：

- 最大文件大小（默认 256 KB，16–1024）：超过就跳过检查。
- 解析模式：ES 模块或脚本；`.cjs` 固定按 CommonJS。
- 允许 JSX（默认开）。
- 保存时自动修（默认关）：保存前跑一次能自动修的规则，改不了的仍留在诊断里。

## 限制

- 只认纯 JS 文本；`.ts`、`.vue` 这类要额外解析器的交给语言服务器。
- 用的是打包好的 `eslint-linter-browserify`，规则集跟随 `@eslint/js` 推荐集，不读 `.eslintrc` / `eslint.config.js`。
- 检查按整份文本同步跑，靠「最大文件大小」兜住耗时。

## 贡献点

- 前端 `editor.diagnostics`：`eslint`，按后缀认领，返回 `{ line, character, severity, message, source }`；行号从 0 起，与编辑器诊断的形状一致。
- 前端 `editor.saveHooks`：打开「保存时自动修」后，保存前用 `verifyAndFix` 改写文本；没改动返回空，原文照存。

## 权限

`files`：只读当前编辑器的文本，不落盘。
