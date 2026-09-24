# 语言：JavaScript / TypeScript

给 idex 提供 JavaScript / TypeScript 的语法着色、语言服务器与格式化选项。

## 支持

- 扩展名：ts tsx js jsx mjs cjs
- 语言服务器：`typescript-language-server`
- 安装提示：npm i -g typescript typescript-language-server

后端没装语言服务器时仍能着色，只是没有补全、诊断与跳转。

## 设置

设置弹窗 →「扩展」→ 本语言分类：

- 启用语言服务器
- 可执行文件
- 额外启动参数
- 初始化选项（JSON，合并进 `initializationOptions`；可用 `tsserver.path` 指定 TypeScript 的 lib 目录）
- 环境变量（一行一个 `KEY=VALUE`）

五项类型与默认值由 idex 约定，本扩展只提供文案。

## 贡献点

- 前端 `editor.languages`：一个语言处理器（扩展名、标签、语法、服务器 id、格式化选项）。
- 后端 `lsp.servers`：该语言服务器的启动命令、后缀与能力。

## 权限

无。
