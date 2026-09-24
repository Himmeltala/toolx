# 工具：待办

Dock 里多一个「待办」视图，扫描工作区里的 `TODO`、`FIXME`、`HACK`、`XXX` 注释，点一条跳到对应文件与行。

## 用法

从底部 Dock 打开「待办」。半分钟内重复打开沿用上次结果，需要最新内容点「重新扫描」。

## 设置

设置弹窗 →「扩展」→「待办」：

- 标记词（默认 `TODO,FIXME,HACK,XXX`，逗号分隔）
- 跳过目录（默认 `node_modules,dist,build,target,vendor`，逗号分隔）
- 最多条数（默认 500，50–5000）

改完面板开着会自动按新设置重扫。

## 扫描范围

- 只读文本类扩展名（代码、配置、Markdown 等），单文件超过 512 KB 跳过。
- 版本库与依赖目录（`.git`、`.svn`、`node_modules` 等）另有一份固定跳过名单。
- 6 秒扫描预算，超出或到条数上限时标「已截断」。

## 贡献点

- 前端 `dock.views`：待办视图，组件拿 `wsId` 与 `services`。
- 后端 `routes.read`：`GET /__idex/api/todo/scan?ws=<工作区 id>`，返回 `{ files, truncated }`。

## 权限

`files`：读工作区里的文件内容。
