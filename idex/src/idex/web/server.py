#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-14 00:00:00
# @FilePath: \idex\src\idex\web\server.py
# @Description: idex 网页模式的转发进程：静态页面加 SVN / Git 查询与操作接口，只用标准库。

"""页面所需由这里现跑 svn / git 取：变更、单文件差异、提交日志与详情、目录文件浏览；写操作只接受本机，放开需 --allow-write，变化与输出走 SSE。"""

import argparse
import os
import re
import shutil
import sys
import threading
import traceback
from pathlib import Path

# 共用骨架在仓库根的 lib/py-shared 下，源码与安装后的相对层级一致。
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "lib" / "py-shared" / "services"))
# 引擎包在 idex 根目录的 engines/ 下，与 web/ 同级；加进去才能按模块导入。
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
# 同目录下的 LSP 桥接；按文件加载本模块时也能找到。
sys.path.insert(0, str(Path(__file__).resolve().parent))
from engines.jvm.engine import App as JvmApp
from engines.node.engine import NodeService
from lsp import LspManager
from metrics import Metrics
from netutil import is_loopback_address as is_loopback
from runtime import check_static, serve as serve_web, start_streams
from sse import MetricsStream, StateStream
from stores import LayoutStore
from routes_lsp import LspRoutes
from routes_jvm import JvmRoutes
from routes_logs import LogRoutes
from terminal import TerminalManager, TerminalRoutes
from logs_store import LogStore
from routes_node import NodeRoutes
from web import ApiError, WebHandler
from server_common import log, set_log_store
from browse_fs import save_upload
from routes_browse import BrowseRoutes
from routes_vcs import VcsRoutes
from routes_stream import StreamRoutes
from routes_jobs import JobRoutes
from routes_workspaces import WorkspacesRoutes, _add_workspace, _forget_workspace, _rescan_tools, _save_groups, _save_settings, _scan_workspaces, _set_alias
from server_stores import Settings, Workspaces
from extension_host import EXTENSION_HOST
from routes_extensions import set_enabled as set_extensions_enabled, set_settings as set_extension_settings

# 页面头部的性能指标只采一份给所有页面。
METRICS = Metrics()


# HTTP

# 路由表：路径 → 处理函数，处理函数收（handler, method, query, body）。
# 只读接口任何方法都回；settings 与 operations 的读法只认 GET，其余方法交给写表。
_NOT_HANDLED = object()


READ_ROUTES = {
    "state": lambda h, m, q, b: {"workspaces": h.store.workspaces(), "groups": h._group_nodes()},
    "extensions": lambda h, m, q, b: EXTENSION_HOST.status(),
    "dirs": lambda h, m, q, b: h._local_dirs(q),
    "changes": lambda h, m, q, b: h._changes(q),
    "diff": lambda h, m, q, b: h._diff(q),
    "original": lambda h, m, q, b: h._original(q),
    "log": lambda h, m, q, b: h._log(q),
    "revision": lambda h, m, q, b: h._revision(q),
    "commit": lambda h, m, q, b: h._commit_detail(q),
    "commits": lambda h, m, q, b: h._commits(b) if m == "POST" else _NOT_HANDLED,
    "sync-info": lambda h, m, q, b: h._sync_info(q),
    "tree": lambda h, m, q, b: h._tree(q),
    "stat": lambda h, m, q, b: h._stat(q),
    "file": lambda h, m, q, b: h._file(q),
    "search": lambda h, m, q, b: h._search(q),
    "files": lambda h, m, q, b: h._files(q),
    "settings": lambda h, m, q, b: h._settings_payload() if m == "GET" else _NOT_HANDLED,
    "lsp/status": lambda h, m, q, b: h._lsp_status(),
    "download": lambda h, m, q, b: h._download(q, head=(m == "HEAD")),
    "preview": lambda h, m, q, b: (
        h._preview(q, head=(m == "HEAD")) if m in ("GET", "HEAD") else _NOT_HANDLED
    ),
    "download-selection": lambda h, m, q, b: (
        h._browse_download_selection(q) if m == "GET" else _NOT_HANDLED
    ),
    "operations": lambda h, m, q, b: h._latest_job(q) if m == "GET" else _NOT_HANDLED,
    "logs": lambda h, m, q, b: h._logs_read(q) if m == "GET" else _NOT_HANDLED,
    "terminal/sessions": lambda h, m, q, b: h._terminal_sessions(q),
}

WRITE_ROUTES = {
    "extensions/enabled": lambda h, m, q, b: set_extensions_enabled(h, b),
    "extensions/settings": lambda h, m, q, b: set_extension_settings(h, b),
    "workspaces": lambda h, m, q, b: _add_workspace(h, b),
    "scan": lambda h, m, q, b: _scan_workspaces(h, b),
    "forget": lambda h, m, q, b: _forget_workspace(h, b),
    "alias": lambda h, m, q, b: _set_alias(h, b),
    "lsp/definition": lambda h, m, q, b: h._lsp_definition(b),
    "lsp/query": lambda h, m, q, b: h._lsp_query(b, str(b.get("action") or "definition")),
    "lsp/symbols": lambda h, m, q, b: h._lsp_symbols(b),
    "lsp/workspace-symbols": lambda h, m, q, b: h._lsp_workspace_symbols(b),
    "lsp/diagnostics": lambda h, m, q, b: h._lsp_diagnostics(b),
    "lsp/hover": lambda h, m, q, b: h._lsp_hover(b),
    "lsp/completion": lambda h, m, q, b: h._lsp_completion(b),
    "lsp/format": lambda h, m, q, b: h._lsp_format(b),
    "lsp/rename": lambda h, m, q, b: h._lsp_rename(b),
    "lsp/rename-apply": lambda h, m, q, b: h._lsp_rename(b, apply=True),
    "settings": lambda h, m, q, b: _save_settings(h, b),
    "groups": lambda h, m, q, b: _save_groups(h, b),
    "tools/rescan": lambda h, m, q, b: _rescan_tools(h, b),
    "save": lambda h, m, q, b: h._save(b),
    "mkdir": lambda h, m, q, b: h._browse_create(b, "dir"),
    "newfile": lambda h, m, q, b: h._browse_create(b, "file"),
    "rename": lambda h, m, q, b: h._browse_rename(b),
    "move": lambda h, m, q, b: h._browse_move(b),
    "delete": lambda h, m, q, b: h._browse_delete(b),
    "copy": lambda h, m, q, b: h._browse_copy(b),
    "compress": lambda h, m, q, b: h._browse_compress(b),
    "extract": lambda h, m, q, b: h._browse_extract(b),
    "compress-selection": lambda h, m, q, b: h._browse_compress_selection(b),
    "delete-selection": lambda h, m, q, b: h._browse_delete_selection(b),
    "stage": lambda h, m, q, b: h._stage(b),
    "unstage": lambda h, m, q, b: h._unstage(b),
    "restore-hunk": lambda h, m, q, b: h._restore_hunk(b),
    "svn-add": lambda h, m, q, b: h._svn_add(b),
    "svn-unadd": lambda h, m, q, b: h._svn_unadd(b),
    "discard": lambda h, m, q, b: h._discard(b),
    "operations": lambda h, m, q, b: h._start_operation(b),
    "logs": lambda h, m, q, b: h._logs_add(b),
    "logs/clear": lambda h, m, q, b: h._logs_clear(b),
    "terminal/close": lambda h, m, q, b: h._terminal_close(b),
}


class Handler(NodeRoutes, JvmRoutes, JobRoutes, WorkspacesRoutes, StreamRoutes, VcsRoutes, BrowseRoutes, LspRoutes, LogRoutes, TerminalRoutes, WebHandler):
    server_version = "idex-web"

    static = None
    store = None
    # Node 与 JVM 引擎各一份；初始化失败时留 None，对应路由回 503。
    node_service = None
    jvm_app = None
    # 左侧工作副本的分组结构，存在 state.json 旁边。
    groups = None
    # 全局设置（搜索跳过的目录等），同样存在 state.json 旁边。
    settings = None
    # 代码索引的语言服务器管理器；没起来时这两个接口都说不支持。
    lsp = None
    state_stream = None
    metrics_stream = None
    api_prefix = "/__idex/api"
    # 页面日志：读取、追加与清空都走这个文件。
    logs = None
    # 工作区终端：会话在内存里，页面关掉后由空闲回收收尾。
    terminals = None
    # 写操作默认只认本机；--allow-write 把它放开给所有能打开页面的人。
    allow_write = False

    def _error_log(self, msg):
        # 这一侧的日志带时间戳，骨架里的默认写法没有；接口异常把 traceback 一并留下。
        detail = ""
        if sys.exc_info()[0] is not None:
            detail = traceback.format_exc()
        log(msg, detail)


    def _engine(self, name):
        """取已经起来的引擎；没起来时接口明确回 503，而不是属性错误。"""
        service = self.node_service if name == "node" else self.jvm_app
        if service is None:
            label = "Node" if name == "node" else "JVM"
            raise ApiError(503, "%s 引擎没有起来" % label)
        return service

    def _engine_state_stream(self, name, query):
        service = self._engine(name)
        self._sse([(service.state_stream, "state"), (service.metrics_stream, "metrics")])

    def _stream_routes(self, route, query):
        # SSE 自己写响应头与数据流，不走一次性回 JSON 的路。
        if route == "node/state/stream":
            self._engine_state_stream("node", query)
            return True
        if route == "jvm/state/stream":
            self._engine_state_stream("jvm", query)
            return True
        if route == "node/log/stream":
            self._engine("node")
            self._node_log_stream(query)
            return True
        if route == "jvm/log/stream":
            self._engine("jvm")
            self._jvm_log_stream(query)
            return True
        if route == "state/stream":
            self._sse_state()
            return True
        if route == "events":
            self._sse_workspace(query)
            return True
        if route == "files/events":
            self._sse_files(query)
            return True
        if route == "metrics/stream":
            self._sse_metrics()
            return True
        if route == "extensions/events":
            self._sse_extensions()
            return True
        match = re.fullmatch(r"operations/([0-9a-zA-Z_-]+)/events", route)
        if match:
            self._sse_job(match.group(1))
            return True
        return False

    def _dispatch(self, method, route, query, body):
        if route == "node" or route.startswith("node/"):
            self._engine("node")
            return self._node_dispatch(method, route[5:], query, body)
        if route == "jvm" or route.startswith("jvm/"):
            self._engine("jvm")
            return self._jvm_dispatch(method, route[4:], query, body)
        handler = READ_ROUTES.get(route)
        if handler is not None:
            result = handler(self, method, query, body)
            if result is not _NOT_HANDLED:
                return result
        # 插件贡献的只读路由；内置路由优先。
        ext_reader = EXTENSION_HOST.read_routes.get(route)
        if ext_reader is not None and method == "GET":
            result = ext_reader(self, method, query, body)
            if result is not _NOT_HANDLED:
                return result
        match = re.fullmatch(r"operations/([0-9a-zA-Z_-]+)", route)
        if match and method == "GET":
            return self._job_json(match.group(1))
        if method != "POST":
            raise ApiError(405, "这个接口只接受 POST")
        handler = WRITE_ROUTES.get(route)
        if handler is not None:
            result = handler(self, method, query, body)
            if result is not _NOT_HANDLED:
                return result
        ext_writer = EXTENSION_HOST.write_routes.get(route)
        if ext_writer is not None:
            result = ext_writer(self, method, query, body)
            if result is not _NOT_HANDLED:
                return result
        match = re.fullmatch(r"operations/([0-9a-zA-Z_-]+)/cancel", route)
        if match:
            return self._cancel_job(match.group(1))
        raise ApiError(404, "没有这个接口：%s" % route)

    def _ws(self, query):
        wid = (query.get("ws") or [""])[0]
        item = self.store.find(wid)
        if item is None:
            raise ApiError(404, "没有这个工作区：%s" % wid)
        return item


    # SSE


    # 安全与请求体

    def _check_write(self):
        if self.allow_write or is_loopback(self.client_address[0]):
            return
        raise ApiError(403, "写操作只允许本机发起；要放开给其他机器，用 --allow-write 启动")

    # 上传：请求体是文件原始字节，目录与文件名走查询参数，不走 JSON 那一套。

    def _raw_post(self, route, query):
        if route != "upload":
            return False
        try:
            result = self._upload(query)
        except ApiError as exc:
            self._json(exc.status, {"error": exc.message})
            return True
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return True
        except Exception as exc:
            self._error_log("上传出错 %s：%r" % (self.path, exc))
            self._json(500, {"error": "服务端出错：%s" % exc})
            return True
        self._json(200, result)
        return True

    def _upload(self, query):
        self._check_write()
        ws = self.store.find((query.get("ws") or [""])[0])
        if ws is None:
            raise ApiError(404, "没有这个工作区")
        length = self.headers.get("Content-Length")
        if length is None:
            raise ApiError(411, "上传必须带 Content-Length")
        try:
            length = int(length)
        except ValueError:
            raise ApiError(400, "Content-Length 不对")
        rel = (query.get("dir") or [""])[0]
        name = (query.get("name") or [""])[0]
        overwrite = (query.get("overwrite") or [""])[0] == "1"
        # 拖一整个目录进来时，目录本身是浏览器现给的句柄，工作副本里还没有这几层。
        mkdirs = (query.get("mkdirs") or [""])[0] == "1"
        return save_upload(ws["root"], rel, name, self.rfile, length, overwrite, mkdirs)


def _engine_home(name):
    """引擎的状态目录：${XDG_CACHE_HOME:-~/.cache}/<工具>/web，与引擎脚本的算法一致。"""
    base = os.environ.get("XDG_CACHE_HOME") or os.path.expanduser("~/.cache")
    return Path(base) / name / "web"


def _start_engine(label, factory):
    """起一份引擎；初始化或起后台失败都只留 None，另一个引擎照常工作。"""
    engine = None
    try:
        engine = factory()
        engine.start_background()
        return engine
    except Exception as exc:
        log("%s 引擎没有起来：%r" % (label, exc))
        if engine is not None:
            try:
                engine.close()
            except Exception:
                pass
        return None


def _install_crash_hooks():
    """主线程与后台线程没接住的异常也写进页面日志，别只留在终端的 stderr 里。"""
    previous_main = sys.excepthook

    def main_hook(kind, value, tb):
        log("未捕获的异常：%s" % value, "".join(traceback.format_exception(kind, value, tb)))
        previous_main(kind, value, tb)

    sys.excepthook = main_hook

    previous_thread = threading.excepthook

    def thread_hook(args):
        name = args.thread.name if args.thread is not None else "?"
        log(
            "线程 %s 未捕获的异常：%s" % (name, args.exc_value),
            "".join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback)),
        )
        previous_thread(args)

    threading.excepthook = thread_hook


def _make_handler(args, static):
    Handler.static = static
    Handler.store = Workspaces(args.state)
    Handler.groups = LayoutStore(Path(args.state).parent / "groups.json")
    Handler.settings = Settings(Path(args.state).parent / "settings.json")
    Handler.office_cache = Path(args.state).parent / "previews"
    Handler.lsp = LspManager()
    Handler.api_prefix = args.api
    Handler.allow_write = args.allow_write
    Handler.state_stream = StateStream(
        [args.state, Path(args.state).parent / "groups.json"],
        lambda: {"workspaces": Handler.store.workspaces(), "groups": Handler.groups.nodes()},
    )
    Handler.metrics_stream = MetricsStream(METRICS)
    Handler.logs = LogStore(Path(args.state).parent / "logs.jsonl")
    set_log_store(Handler.logs)
    Handler.terminals = TerminalManager()
    _install_crash_hooks()

    node_home = _engine_home("nodex")
    Handler.node_service = _start_engine(
        "Node",
        lambda: NodeService(
            str(Path(__file__).resolve().parents[1] / "engines/node/engine.sh"),
            node_home,
            node_home / "custom.tsv",
        ),
    )
    Handler.jvm_app = _start_engine("JVM", lambda: JvmApp(_engine_home("jvmx")))
    return Handler


def _cleanup():
    """退出时收掉两个引擎的后台线程，再停语言服务器；一个出错不挡别的。"""
    for label, engine in (("Node", Handler.node_service), ("JVM", Handler.jvm_app)):
        if engine is None:
            continue
        try:
            engine.close()
        except Exception as exc:
            log("关闭 %s 引擎出错：%r" % (label, exc))
    Handler.lsp.stop_all()
    if Handler.terminals is not None:
        Handler.terminals.close_all()


def serve(args):
    static = check_static(args.static)
    if static is None:
        return 3
    if not (shutil.which("svn") or shutil.which("git")):
        log("找不到 svn 与 git 命令，装上其中一个再试")
        return 3

    handler = _make_handler(args, static)
    start_streams(handler.state_stream, handler.metrics_stream)

    return serve_web(
        handler,
        args.host,
        args.port,
        ready="IDEX_WEB_READY",
        title="idex 网页",
        open_browser=args.open,
        cleanup=_cleanup,
        label="idex",
    )


def main(argv=None):
    parser = argparse.ArgumentParser(prog="idex-web", description="idex 网页模式的转发进程")
    parser.add_argument("--static", required=True, help="打包好的页面目录")
    parser.add_argument("--state", required=True, help="工作区登记文件")
    parser.add_argument("--api", default="/__idex/api", help="接口前缀")
    parser.add_argument("--host", default="0.0.0.0", help="监听地址，默认所有网卡")
    parser.add_argument("--port", type=int, default=8100, help="监听端口，默认 8100")
    parser.add_argument(
        "--allow-write",
        action="store_true",
        help="允许其他机器发起拉取、推送、切换分支、更新与提交；默认只认本机",
    )
    parser.add_argument("--open", action="store_true", help="起来后打开浏览器")
    return serve(parser.parse_args(argv))


if __name__ == "__main__":
    sys.exit(main())
