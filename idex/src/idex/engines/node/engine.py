# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\engines\node\engine.py
# @Description: Node 引擎的服务层：组装状态、执行端与会话，并对外保留原有导入名。

import os
import subprocess
import sys
from pathlib import Path

# 共用骨架在仓库根的 lib/py-shared 下；新位置向上五级才是仓库根。
sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "lib" / "py-shared" / "services"))
from metrics import Metrics
from runner import (
    LIVE,
    RUN_KIND,
    RUN_PREFIX_RE,
    RUN_STATUS,
    Sessions,
    latest_runs,
    run_info,
    sh_shell_argv,
)
from sse import MetricsStream, StateStream, log_page
from stores import AliasStore, LayoutStore
from web import ApiError, log

from .runs import Engine
from .runtime import is_node_home
from .state import (
    CO_ID,
    WS_KIND,
    CustomStore,
    NodeStore,
    State,
    one_line,
    state_payload,
)


# 服务层


class NodeService:
    """Node 引擎在 idex 里的服务层：状态、执行端、会话与状态推送；HTTP 路由只做参数、映射与权限。"""

    def __init__(self, nodex, home, custom=None):
        self.home = Path(home)
        self.home.mkdir(parents=True, exist_ok=True)
        self.logs = self.home / "logs"
        self.state = State(self.home / "state.tsv")
        self.sessions = Sessions(fallback=sh_shell_argv)
        self.nodes = NodeStore(self.home / "node.tsv")
        self.aliases = AliasStore(self.home / "alias.tsv")
        self.layout = LayoutStore(self.home / "groups.json")
        self.custom = CustomStore(custom) if custom else None
        self.engine = Engine(str(nodex), self.state, self.sessions, self.logs, self.nodes)
        self.metrics = Metrics()
        # 状态与指标各一条后台线程，页面开几个都共用这一份。
        watched = [
            self.home / "state.tsv",
            self.home / "alias.tsv",
            self.home / "node.tsv",
            self.home / "groups.json",
        ]
        if custom:
            watched.append(Path(custom))
        self.state_stream = StateStream(
            watched,
            build=self.state_payload,
            # 引擎正忙着扫描时这一轮直接跳过，别让心跳排在扫描后面。
            tick=lambda: self.engine.try_call("tick"),
        )
        self.metrics_stream = MetricsStream(self.metrics)

    # 启停后台

    def start_background(self):
        self.state_stream.start()
        self.metrics_stream.start()

    def close(self):
        """收掉常驻执行端与状态、指标推送线程；已经起的服务进程不归这里管。"""
        try:
            with self.engine.lock:
                proc = self.engine.proc
                self.engine.proc = None
            if proc is not None and proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=5)
                except (OSError, subprocess.TimeoutExpired):
                    try:
                        proc.kill()
                    except OSError:
                        pass
        finally:
            # 起后台失败时执行端可能还没起来，但推送线程已经起了一半，也要收掉。
            for stream in (self.state_stream, self.metrics_stream):
                try:
                    stream.stop()
                except Exception:
                    pass

    # 状态与动作

    def runs_summary(self):
        """顶栏运行清单：每个服务最新一条，只给页面要的几列，不拼整份状态。"""
        rows = []
        for svc, run in latest_runs(self.state.rows()).items():
            info = run_info(run)
            rows.append(
                {
                    "ws": info.get("ws", ""),
                    "svc": svc,
                    "id": info.get("id", ""),
                    "type": info.get("type", ""),
                    "tag": svc.split(".", 2)[-1],
                    "display": info.get("display", ""),
                    "cmd": info.get("cmd", ""),
                    "port": info.get("port", ""),
                    "status": info.get("status", ""),
                    "started": info.get("started", 0),
                }
            )
        return {"runs": rows}

    def run_info(self, runid):
        row = self.state.find(RUN_KIND, str(runid or "").strip())
        return run_info(row) if row is not None else None

    def state_payload(self):
        # 与原 nodex 的状态接口一致：取状态前先让引擎收拾一遍在跑的记录。
        try:
            self.engine.try_call("tick")
        except ApiError as exc:
            log("tick 失败：%s" % exc.message)
        return state_payload(self.state, self.nodes, self.aliases, self.custom, self.layout)

    def start(self, body):
        return self.engine.start(body)

    def stop(self, run):
        self.engine.stop(str(run or ""))

    def restart(self, run):
        """停掉再按原参数起一份：stop 会等进程组退干净，随后 start 才能占回端口。"""
        runid = str(run or "").strip()
        row = self.state.find(RUN_KIND, runid)
        if row is None or row[RUN_STATUS] not in LIVE:
            raise ApiError(409, "这个服务没有在跑")
        svc = RUN_PREFIX_RE.sub("", row[CO_ID])
        self.stop(runid)
        return self.start({"svc": svc})

    def update(self, svc, args):
        self.engine.call("update", str(svc or "").strip(), one_line(args))

    def rescan(self, ws):
        self.engine.call("scan", str(ws or "").strip())

    def add_workspace(self, root):
        self.engine.add_workspace(str(root or "").strip())

    def remove_workspace(self, ws):
        # 先清别名与工具链目录，再移出工作区；工作区没了再按 id 删会找不到。
        self.aliases.set(ws, "")
        self.nodes.remove(ws)
        self.engine.remove_workspace(ws)

    def has_workspace(self, ws):
        return self.state.find(WS_KIND, str(ws or "").strip()) is not None

    def set_node(self, ws, node):
        ws = str(ws or "").strip()
        if self.state.find(WS_KIND, ws) is None:
            raise ApiError(404, "没有这个工作区：%s" % ws)
        node = str(node or "").strip()
        if node:
            node = os.path.abspath(os.path.expanduser(node))
            if not is_node_home(node):
                raise ApiError(400, "这个目录不是 Node：缺 bin/node")
        self.nodes.set(ws, node)

    def add_command(self, ws, type, rel=".", tag="", args=""):
        self.engine.call(
            "addcmd",
            str(ws or "").strip(),
            str(type or "").strip(),
            str(rel or ".").strip(),
            one_line(tag),
            one_line(args),
        )

    def remove_command(self, svc):
        self.engine.call("delcmd", str(svc or "").strip())

    def log_page(self, query):
        return log_page(self.state, self.logs, query, RUN_KIND)


def ws_root(state, ws):
    """工作区的根目录，取出来时解析掉符号链接，后面的包含判断都按真实路径比。"""
    row = state.find(WS_KIND, str(ws or "").strip())
    if row is None:
        raise ApiError(404, "没有这个工作区：%s" % ws)
    try:
        return Path(row[2]).resolve()
    except OSError as exc:
        raise ApiError(400, "工作区目录读不了：%s" % exc)
