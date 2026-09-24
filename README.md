# toolx

命令行与网页工具集合。一个目录一个命令：`bin/` 放可执行文件，`lib/` 放实现与共享代码。

| 命令 | 用途 |
| --- | --- |
| `mvnx` | 发现 Maven 模块，启动、安装或打包 |
| `gradlex` | 发现 Gradle 构建，启动或构建 |
| `idex` | 网页里的轻量级 IDE，带 SVN / Git 变更管理与 Node、JVM 引擎 |
| `llmx` | 统计 Claude Code、opencode、DeepSeek Harness 的 token 用量与费用 |
| `zipx` | 压缩、解压、校验、包内增删 |
| `portx` | 查端口占用与监听端口 |

网页工具默认端口：`llmx` 8000、`idex` 8100。

## 安装

需要 bash 4 以上；网页工具需要 Python 3.7 以上（`llmx` 要 3.11）；构建前端需要 Node 与 npm。

```bash
curl -fsSL https://cdn.jsdelivr.net/gh/Himmeltala/toolx@main/install.sh | bash
```

或先 clone：

```bash
git clone git@github.com:Himmeltala/toolx.git
cd toolx
./install.sh
```

装完重开 shell。重复执行 `install.sh` 会先卸载再安装；源码放在 `~/.local/share/toolx`，可执行文件软链到 `~/.local/bin`，必要时往 `~/.bashrc` 写 PATH。`TOOLX_INSTALL_DIR`、`TOOLX_BIN_DIR` 可改这两个位置。

可选依赖单独装，不在正常安装里：

```bash
./install.sh --list-deps
./install.sh --deps libreoffice     # 例如 Office 预览用的 LibreOffice
./install.sh --deps all
```

管道方式：`curl -fsSL https://cdn.jsdelivr.net/gh/Himmeltala/toolx@main/install.sh | bash -s -- --deps libreoffice`。新增依赖的写法见 `install/README.md`。

## 卸载

```bash
curl -fsSL https://cdn.jsdelivr.net/gh/Himmeltala/toolx@main/uninstall.sh | bash
```

clone 过的直接跑 `./uninstall.sh`；`--dry-run` 只打印，`--keep-path` 保留 PATH 设置。

## 开发模式

```bash
./dev.sh idex                        # 前后端绑 0.0.0.0，同一网络可访问
```

可选 `llmx`。后端跑仓库里的源码，Vite 起前端并代理接口；前端改动热更新，Python 改动自动重启后端。首次运行会装依赖，缺静态产物时构建一次。

默认端口：`idex` 5173/8771，`llmx` 5174/8770。前后端都绑 `0.0.0.0`，本机用 `127.0.0.1` 访问；`DEV_VITE_PORT`、`DEV_BACKEND_PORT` 可换端口。

## 开机自启（生产环境）

用 systemd 用户单元跑安装副本 `~/.local/bin` 里的命令，重跑 `install.sh` 不受影响。需要 systemd；用户服务在大多数发行版默认可用。

单元放 `~/.config/systemd/user/`，`%h` 由 systemd 展开成家目录。先写 `llmx-web.service`：

```ini
[Unit]
Description=llmx web dashboard
After=network.target

[Service]
Type=simple
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
WorkingDirectory=%h
ExecStart=%h/.local/bin/llmx web --host 0.0.0.0 --port 8000 --allow-write --json
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
```

再写 `idex-web.service`：

```ini
[Unit]
Description=idex web IDE
After=network.target

[Service]
Type=simple
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
WorkingDirectory=%h
ExecStart=%h/.local/bin/idex web --host 0.0.0.0 --port 8100 --allow-write --json
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
```

几点说明：

- 两个服务的参数保持一致：`--host 0.0.0.0 --port <端口> --allow-write --json`。`--json` 只把就绪地址打成一行 JSON，服务继续运行；`llmx web` 在 stdout 不是终端时没有它会拒绝启动，`idex` 不强制，但这里统一带上。手工在终端里跑不需要它。
- `idex` 启动 Node / JVM 引擎靠服务进程的 `PATH`。`node`、`npm`、`mvn` 若不在 `/usr/bin`（nvm、fnm、sdkman 等装的），把对应 bin 目录加进 `Environment=PATH=...`，否则服务里会报找不到命令。
- 两个服务都绑 `0.0.0.0` 并加 `--allow-write`，能连到端口的人就能改文件、发 git / svn 操作。只给本机用就换 `--host 127.0.0.1` 并去掉 `--allow-write`。

启用：

```bash
systemctl --user daemon-reload
systemctl --user enable --now llmx-web.service idex-web.service
sudo loginctl enable-linger "$USER"    # 开机即拉起用户服务，不等登录会话
```

`enable-linger` 需要 root 或 polkit 授权；不开的话，用户单元要等登录会话才启动。

日常操作：

```bash
systemctl --user status llmx-web.service idex-web.service
systemctl --user restart idex-web.service
journalctl --user -u llmx-web.service -f     # llmx 输出
journalctl --user -u idex-web.service -f     # idex 启动器输出
# idex 的 Python 详细输出在 ~/.cache/idex/web/runner.log
```

卸载：

```bash
systemctl --user disable --now llmx-web.service idex-web.service
rm ~/.config/systemd/user/llmx-web.service ~/.config/systemd/user/idex-web.service
systemctl --user daemon-reload
sudo loginctl disable-linger "$USER"         # 不再需要开机拉起用户服务时
```

## 外部依赖

`mvnx` 需要 Maven 或 `./mvnw`；`gradlex` 需要 Gradle 或 `gradlew`；`idex` 需要 `svn` 或 `git`，Node 引擎需要 `node` 与 `npm`，JVM 引擎需要 `mvnx` 或 `gradlex`，Office 预览需要 `libreoffice`（writer/calc/impress）；`llmx` 读 DeepSeek Harness 日志需要 `zstd`；`zipx` 需要 `zip` 与 `unzip`；`portx` 需要 `ss` 或 `lsof`。
