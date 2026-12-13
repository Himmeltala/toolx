# 任务面板

Dock 里的任务视图：列工作区里能跑的命令，点一项在后台起进程，输出跟在窗口下方滚动。

## 用法

点 Dock 里的「任务」图标：

- 列出 npm scripts、Maven 生命周期与 Gradle 任务，每条标明来源包或模块。
- 点一条开始跑；正在跑的一条会变淡，输出区显示实时日志，可以随时停止。
- 顶部「刷新」重新列举；Gradle 任务要真跑一次任务发现，只在点刷新或开始跑 Gradle 任务时执行，平时先给 `build`、`test`、`run`、`clean` 这几项常用任务。

任务在后台线程里读输出，最多留最近 200 KB；退出码 0 显示已完成，其余显示退出码。

## 任务来源

- npm：根目录与两层内的 `package.json`，按 `scripts` 键列出，在对应目录里执行 `npm run <脚本>`。
- Maven：根 `pom.xml` 与 `<modules>` 里的模块（最多 20 个、两层），列 `clean`、`validate`、`compile`、`test`、`package`、`verify`、`install`；优先用 `mvnw`。
- Gradle：认 `build.gradle` / `build.gradle.kts` / `settings.gradle` / `settings.gradle.kts`，优先用 `gradlew`。

## 设置

设置弹窗 →「插件」→「任务」：分别开关要不要列 npm、Maven、Gradle。

## 限制

- 只跑清单里列举过的任务；请求里带了别的 id 会被拒绝，不接受任意命令。
- 同时最多跑 8 项，运行记录保留 30 分钟。
- 输出按 UTF-8 解码，读不了的字节换成替换符；不保留完整历史。

## 贡献点

- 前端 `dock.views`：`tasks`，只要求工作区有根目录。
- 后端 `routes.read`：`tasks/list`、`tasks/log`。
- 后端 `routes.write`：`tasks/run`、`tasks/stop`；两个都先过 `_check_write`，只允许本机发起。

## 权限

`files`：读工作区里的 `package.json`、`pom.xml` 与 Gradle 构建文件。

`shell`：在工作区目录里起 npm、Maven、Gradle 进程。
