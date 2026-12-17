# SVN Blame

左侧 gutter 在开启时整列显示版本号（或作者），行尾的作者与日期只标光标所在行；光标换行时跟着换。用 `editor.decorations` 贡献点，数据由后端 `routes.read` 的 `svn-blame/lines` 现跑 `svn blame --xml`。

- 行尾文字走 `lines[].text`，左侧窄栏走 `gutter[]`；两者都带 `hover` 插槽：`{ load, props }`。卡片是插件自己的 `SvnBlameHover.vue`，宿主只负责定位、层级与挂载，不解释内容。不用浏览器原生 `title`。
- 行尾只标光标行：宿主把光标行号放进装饰上下文 `ctx.line`，光标换行时编辑器重新求一次装饰；gutter 是整份文件。
- 行尾标签靠编辑区右缘显示：注入 `.cm-ext-widget.svn-blame-ext-label` 样式，`float: right` 加 `position: sticky; right: 12px`，横向滚动长行时仍贴右缘，和代码拉开距离，鼠标扫过行末不容易误触悬停卡片。
- 后端只接受落在工作副本里的相对路径，按工作区类型只处理 SVN 工作副本，文件超过 1 MB 不做；本地未提交的新增或修改行没有版本信息，gutter 显示「本地」。
- `svn blame --xml` 不带提交说明，悬停卡片只显示版本号、作者与提交时间，不显示说明。
- 前端按工作区与路径缓存 15 秒，存盘后清空缓存。
- 设置：行尾作者、行尾日期、gutter 样式（版本号 / 作者 / 不显示）、最大文件大小（KB）。

## 权限

`files`：读工作副本里的文件。

`shell`：在后端执行 `svn blame`。
