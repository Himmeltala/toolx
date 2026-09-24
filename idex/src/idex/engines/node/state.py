# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\engines\node\state.py
# @Description: Node 引擎的状态文件与只读状态：工作区、脚本、服务与运行记录。

"""状态文件由 ``engine.sh`` 写、这里只读；列号必须与 ``idex/src/idex/engines/node/engine.sh`` 一致。"""

import sys
import time
from pathlib import Path

# 共用骨架在仓库根的 lib/py-shared 下；新位置向上五级才是仓库根。
sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "lib" / "py-shared" / "services"))
from runner import RUN_KIND, StateRows, latest_runs, parse_fixed_rows, run_info
from stores import FS, HomeStore, LineStore, attach_alias_rel, attach_home, attach_layout

from .runtime import is_node_home


# 状态行的列，与 engine.sh 里的 web_col 一致，0 起。
SVC_KIND, SCRIPT_KIND, WS_KIND = "svc", "script", "ws"
# 行内列号（0 起）。svc 行与 run 行的公共段：id 1、工作区 2、类型 3。
CO_ID, CO_WS, CO_TYPE = 1, 2, 3
# svc 行：执行目录第 4 列、相对路径第 5 列、参数第 6 列、展示命令第 8 列、包管理器第 9 列。
SVC_DIR, SVC_REL, SVC_ARGS, SVC_CMD, SVC_PM = 4, 5, 6, 8, 9
# run 行（17 段，0 起）：展示路径第 7 列。
RUN_DISPLAY = 7

WS_WIDTH, SVC_WIDTH, SCRIPT_WIDTH, RUN_WIDTH = 4, 10, 4, 17
WIDTHS = {WS_KIND: WS_WIDTH, SVC_KIND: SVC_WIDTH, SCRIPT_KIND: SCRIPT_WIDTH, RUN_KIND: RUN_WIDTH}


def parse_rows(text):
    return parse_fixed_rows(text, WIDTHS)


def build_artifact(run):
    """打包成功且产出 dist 目录时返回该目录，供页面显示下载入口。"""
    if not isinstance(run, dict):
        return None
    if run.get("type") != "build":
        return None
    if run.get("status") != "exited" or str(run.get("code", "")) != "0":
        return None
    dist = Path(str(run.get("path") or "")) / "dist"
    return dist if dist.is_dir() else None


def one_line(value):
    """命令与名称都压成一行：引擎按行收请求，换行会把协议打断。"""
    return " ".join(str(value or "").split())


class NodeStore(HomeStore):
    """工作区到 Node 安装目录的映射，存在状态文件旁边，只有引擎进程写它。"""

    def __init__(self, path):
        HomeStore.__init__(self, path, "Node")


def attach_nodes(snapshot, store):
    """把每个工作区选中的 Node 与失效标记拼进状态回话。"""
    return attach_home(snapshot, store, "node", is_node_home)


class CustomStore(LineStore):
    """自定义命令的登记表，每行：工作区|类型|脚本目录|名称|完整命令。这里只用来标记哪些服务是自定义的。"""

    def __init__(self, path):
        LineStore.__init__(self, path, allow_empty=True)
        # 每次状态推送都会问一遍；文件没变就不重读重切。
        self._ids = None
        self._ids_mtime = None

    def ids(self):
        try:
            mtime = self.path.stat().st_mtime_ns
        except OSError:
            mtime = None
        if self._ids is not None and mtime == self._ids_mtime:
            return self._ids
        out = set()
        for ws, rest in self.all().items():
            parts = rest.split(FS)
            if len(parts) >= 3 and ws and parts[0] and parts[2]:
                out.add("%s.%s.%s" % (ws, parts[0], parts[2]))
        self._ids = out
        self._ids_mtime = mtime
        return out


def state_payload(state, nodes, aliases, custom, groups):
    """页面要的整份状态：工作区、脚本、服务、运行记录，加上别名、Node 选择与分组。"""
    return attach_layout(attach_alias_rel(attach_nodes(state.snapshot(custom), nodes), aliases), groups)


# 状态文件


class State(StateRows):
    """状态文件只读：写全在 bash 那边、整体替换；轮询很密，先比 mtime，没变就不重新解析。"""

    def parse_rows(self, text):
        return parse_rows(text)

    def snapshot(self, custom=None):
        custom_ids = custom.ids() if custom is not None else set()
        scripts = {}
        workspaces = []
        by_id = {}
        rows = self.rows()
        runs = latest_runs(rows)
        for r in rows:
            if r[0] == WS_KIND:
                item = {"id": r[1], "root": r[2], "added": r[3], "scripts": [], "services": []}
                by_id[r[1]] = item
                workspaces.append(item)
            elif r[0] == SCRIPT_KIND:
                scripts.setdefault(r[2], []).append({"rel": r[1], "name": r[3]})

        for r in rows:
            if r[0] != SVC_KIND:
                continue
            ws = by_id.get(r[2])
            if ws is None:
                continue
            run = runs.get(r[1])
            info = run_info(run) if run else None
            if info is not None and build_artifact(info) is not None:
                # 打包留下的 dist 可以下载；只给名字，大小等真正打包时再说。
                info["artifact"] = {"name": "%s.zip" % (info.get("tag") or "dist")}
            ws["services"].append(
                {
                    "id": r[1],
                    "type": r[3],
                    "path": r[4],
                    "module": r[5],
                    "args": r[6],
                    "display": r[7],
                    "cmd": r[8],
                    "pm": r[9],
                    "tag": r[1].split(".", 2)[-1],
                    "custom": r[1] in custom_ids,
                    "run": info,
                }
            )

        for ws in workspaces:
            items = scripts.get(ws["id"], [])
            items.sort(key=lambda item: (item["rel"] != ".", item["rel"]))
            ws["scripts"] = items
            ws["services"].sort(key=lambda s: (s["display"], s["id"]))
        return {"workspaces": workspaces, "now": int(time.time())}
