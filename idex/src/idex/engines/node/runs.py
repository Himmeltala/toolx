# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\engines\node\runs.py
# @Description: Node 执行端：增删工作区、启停服务与解析 reserve 回话。

import sys
from pathlib import Path

# 共用骨架在仓库根的 lib/py-shared 下；新位置向上五级才是仓库根。
sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "lib" / "py-shared" / "services"))
from runner import (
    LIVE,
    RUN_KIND,
    RUN_PID,
    RUN_STATUS,
    RUN_PREFIX_RE,
    EngineClient,
    parse_reserve,
    run_log_path,
)
from web import ApiError, log

from .runtime import build_env, effective_node
from .state import CO_ID, CO_TYPE, CO_WS, RUN_DISPLAY, SVC_ARGS, SVC_KIND


# 引擎


class RunActions(EngineClient):
    """Node 的执行端动作：增删工作区、停止、解析 reserve 回话。"""

    def add_workspace(self, root):
        self.call("add", root)

    def remove_workspace(self, ws):
        for run in self.state.runs(ws):
            if run[RUN_STATUS] in LIVE:
                self.sessions.kill_group(run[RUN_PID])
        # 正在跑的先停，再让 bash 删登记。
        self.call("remove", ws)

    def stop(self, runid):
        run = self.state.find(RUN_KIND, runid)
        if run is None or run[RUN_STATUS] not in LIVE:
            raise ApiError(409, "这个服务没有在跑")
        self.sessions.kill_group(run[RUN_PID])
        self.call("stop", runid)

    def reserve(self, svc, *extra):
        """发 reserve 并拆回话，返回 (运行号, 目录, 参数, 代次, 预排行)。"""
        return parse_reserve(self.call("reserve", svc, *extra), self.label)


class Engine(RunActions):
    """Node 的执行端：``engine.sh --engine`` 守着请求流，断了再拉起来；扫描工程要几秒，不复用就每次重载。"""

    label = "Node"

    def __init__(self, engine_script, state, sessions, logs, nodes=None):
        super().__init__(engine_script, state, sessions, logs)
        self.nodes = nodes

    # 页面的动作

    def start(self, body):
        svc = str(body.get("svc", "")).strip()
        row = self.state.find(SVC_KIND, svc)
        if row is None:
            raise ApiError(404, "没有这个服务：%s" % svc)
        extra = str(body.get("extra", "") or "").strip()

        # 同一个服务不重复起，同时点两下也只留一条。
        # 同一个包上的启动与打包互不影响：跑着开发服务照样可以打包。
        for run in self.state.runs():
            if run[RUN_STATUS] not in LIVE:
                continue
            if RUN_PREFIX_RE.sub("", run[CO_ID]) == row[CO_ID]:
                raise ApiError(409, "「%s」正在跑，先停掉" % run[RUN_DISPLAY])
            # 同一个工作区里的 install 也要串行：pnpm 的存储与锁文件只有一份。
            if row[CO_TYPE] == "install" and run[CO_TYPE] == "install" and run[CO_WS] == row[CO_WS]:
                raise ApiError(409, "「%s」正在安装，等它跑完" % run[RUN_DISPLAY])

        # 页面上的参数改动要算数：先存进服务行，启动与展示命令都按它来。
        args = (row[SVC_ARGS] + " " + extra).strip() if extra else row[SVC_ARGS]
        if extra:
            self.call("update", svc, args)

        runid, path, run_args, gen, _row_line = self.reserve(svc, extra)

        log_path = run_log_path(self.logs, runid)
        # 记录里的参数就是完整命令，包管理器由用户填在命令里。
        argv = [w for w in run_args.split() if w]
        if not argv:
            raise ApiError(500, "这个服务没有可执行的命令，先在参数里填一条")
        raw_node = self.nodes.get(row[CO_WS]) if self.nodes else ""
        node = effective_node(raw_node)
        if raw_node and not node:
            log("工作区 %s 选的 Node 已不存在，回退到当前环境：%s" % (row[CO_WS], raw_node))
        env = build_env(node)
        try:
            sid = self.sessions.spawn(path, argv, log_path, env=env)
        except OSError as exc:
            raise ApiError(500, "起 %s 失败：%s" % (argv[0], exc))
        self.call("launched", sid, gen)
        return {"run": runid}
