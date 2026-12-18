# Git Blame

左侧 gutter 在开启时整列显示短哈希（或作者），行尾的作者与日期只标光标所在行；光标换行时跟着换。用 `editor.decorations` 贡献点，数据由后端 `routes.read` 的 `git-blame/lines` 现跑 `git blame --line-porcelain`。

- 行尾文字走 `lines[].text`，左侧窄栏走 `gutter[]`；两者都带 `hover` 插槽：`{ load, props }`。卡片是插件自己的 `BlameHover.vue`，宿主只负责定位、层级与挂载，不解释内容。不用浏览器原生 `title`。
- 行尾只标光标行：宿主把光标行号放进装饰上下文 `ctx.line`，光标换行时编辑器重新求一次装饰；gutter 是整份文件。
- 行尾标签默认固定编辑区右缘：注入 `.cm-ext-widget.blame-ext-label` 样式，`float: right` 加 `position: sticky`，横向滚动长行时仍贴右缘，和代码拉开距离，鼠标扫过行末不容易误触悬停卡片。位置可改成跟随在代码后面，右缘间距与代码后间距都以像素配置，改设置即时重注入样式。
- 后端只接受落在工作副本里的相对路径，文件超过 1 MB 不做；不是 git 工作副本或文件未跟踪时返回空结果。
- 前端按工作区与路径缓存 15 秒，存盘后清空缓存。
- 设置：行尾作者、行尾日期、gutter 样式（短哈希 / 作者 / 不显示）、行尾标签位置（固定右缘 / 跟随代码）、右缘间距、代码后间距（像素）、最大文件大小（KB）。

当前只支持 git；SVN 工作副本没有对应数据。

## 权限

`files`：读工作副本里的文件。

`shell`：在后端执行 `git blame`。
