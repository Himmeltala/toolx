# @Author: Himmeltala
# @Date: 2026-11-11 14:10:32
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\web\__init__.py
# @Description: 

"""llmx 的网页界面：只读的标准库 HTTP 服务，用量由服务端按 SSE 推给页面。

数据都走 cli._collect，与命令行出表是同一份口径：每轮请求先现扫入库，再从账本统计、
按当前价格表计价，页面拿到的 rows 与 --json 输出里的 rows 完全一样。
服务默认绑所有网卡，局域网里的机器也能打开；只想本机看就用 --host 127.0.0.1。
页面没有登录，也没有写操作，能连上的人都能看用量。
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import select
import socket
import sys
import threading
import time
from datetime import date
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler
from pathlib import Path

# 共用骨架在仓库根的 lib/py-shared 下，源码与安装后的相对层级一致。
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "lib" / "py-shared" / "services"))
import fileio
import netutil
import pathutil
from runtime import serve as serve_web
from sse import SSE_INTERVAL, SSE_PING_SECONDS, SSEMixin, sse_data
from web import ApiError, WebHandler

from .. import (
    budget,
    cli,
    dsh,
    dsh_profiles,
    instructions,
    memories,
    profiles,
    sessions,
)
from ..config import Config, ConfigError, config_path, load, render, validate_text
from ..sources import SOURCE_ORDER

# vite 把 web/ 打包成 web/dist，这里只认打包产物；开发时用 dev.sh 或 web/vite 的代理。
STATIC = Path(__file__).resolve().parents[3] / "web" / "dist"
INDEX = STATIC / "index.html"
COMMANDS = ("daily", "session", "hour", "project", "api")
# 同时只跑一次扫描，第二个请求排队，免得几个标签页各扫一遍。
# 可重入：普通接口的 _guarded 已经持锁，缓存构建再进一次不会自己把自己锁死。
LOCK = threading.RLock()


class _PayloadCache:
    """同一条查询在窗口内只算一次；并发请求共用一次计算，算完一起拿结果。
    """

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._lock = threading.Lock()
        self._entries = {}
        self._key_locks = {}

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()

    def get(self, key, ttl, build):
        now = self._clock()
        with self._lock:
            entry = self._entries.get(key)
            if entry is not None and entry[0] > now:
                return entry[1]
            lock = self._key_locks.setdefault(key, threading.Lock())
        with lock:
            now = self._clock()
            with self._lock:
                entry = self._entries.get(key)
                if entry is not None and entry[0] > now:
                    return entry[1]
            value = build()
            with self._lock:
                self._entries[key] = (self._clock() + ttl, value)
            return value


# 页面推送按查询串共用这份缓存；条数受实际筛选组合限制。
PAYLOAD_CACHE = _PayloadCache()


def _peer_closed(conn) -> bool:
    """对端已经断开时返回 True。只窥探不消费，浏览器在 GET 上不会发数据。
    """
    try:
        ready, _, _ = select.select([conn], [], [], 0)
    except (OSError, ValueError):
        return True
    if not ready:
        return False
    try:
        return conn.recv(1, socket.MSG_PEEK) == b""
    except OSError:
        return True

def _parse_date(text: str | None) -> date | None:
    if not text:
        return None
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise cli.UsageError(f"日期 {text} 不是 YYYY-MM-DD") from exc


def _args(config: Config, query: dict[str, list[str]]) -> tuple[argparse.Namespace, date | None, date | None]:
    """把查询串翻译成命令行那套参数，范围规则与命令行完全一致。
    """
    def first(name: str) -> str | None:
        values = query.get(name) or []
        return values[0] if values else None

    def csv(name: str) -> list[str]:
        return [item.strip() for item in (first(name) or "").split(",") if item.strip()]

    args = argparse.Namespace()
    command = first("command") or "daily"
    if command not in COMMANDS:
        raise cli.UsageError(f"未知报表 {command}，可选 {'、'.join(COMMANDS)}")
    args.command = command

    sources = csv("source")
    for name in sources:
        if name not in SOURCE_ORDER:
            raise cli.UsageError(f"未知来源 {name}，可选 {'、'.join(SOURCE_ORDER)}")
    if sources:
        args.source = sources

    models = csv("model")
    if models:
        args.model = models
    projects = csv("project")
    if projects:
        args.project = projects

    # 页面选「全部历史」时不带 days，另外带一个 all=1；range=all 也兼容手拼的地址。
    if first("all") or first("range") == "all":
        args.all = True
    args.since = _parse_date(first("since"))
    args.until = _parse_date(first("until"))
    days = first("days")
    if days:
        try:
            args.days = int(days)
        except ValueError as exc:
            raise cli.UsageError(f"days {days} 不是整数") from exc
    if args.since or args.until:
        return args, args.since, args.until
    return args, *cli._range(args, config.book)


def _current(config: Config) -> Config:
    """每轮请求重读配置，改了设置文件或价格表不必重启服务。
    """
    return load(str(config.path) if config.path else None)


def _stream_seconds(query: dict[str, list[str]]) -> int:
    """推送间隔，默认与共享层一致取 3 秒；0 表示只手动刷新，不接受。
    """
    default = str(int(SSE_INTERVAL))
    text = (query.get("every") or [default])[0] or default
    try:
        every = int(text)
    except ValueError as exc:
        raise cli.UsageError(f"every {text} 不是整数") from exc
    if not 1 <= every <= 60:
        raise cli.UsageError("every 取 1 到 60 秒")
    return every


def _payload(config: Config, query: dict[str, list[str]]) -> dict:
    config = _current(config)
    args, since, until = _args(config, query)
    # 页面只用 rows 与 totals；不加时间戳，数据没变时这一份才好拿去和上一份比对。
    return cli._collect(args.command, args, config, since, until)


def _cache_key(query: dict[str, list[str]]) -> tuple:
    """查询串就是缓存键；every 只影响推送间隔，同一个查询换了间隔仍共用结果。
    """
    return tuple(
        sorted((name, tuple(values)) for name, values in query.items() if name != "every")
    )


def _cached_payload(config: Config, query: dict[str, list[str]], ttl: float) -> dict:
    """同一查询在 ttl 秒内只算一次，刷新、多标签页与重连共用；计算仍走全局 LOCK。
    """
    def build() -> dict:
        with LOCK:
            return _payload(config, query)

    return PAYLOAD_CACHE.get(_cache_key(query), ttl, build)


def _session_payload(config: Config, query: dict[str, list[str]]) -> dict:
    config = _current(config)
    source = (query.get("source") or [""])[0]
    session = (query.get("session") or [""])[0]
    if not source or not session:
        raise ApiError(HTTPStatus.BAD_REQUEST, "没给来源或会话")
    args, since, until = _args(config, query)
    return cli.session_detail(config, source, session, since, until)


def _static_file(path: str) -> Path | None:
    """请求路径对应的打包文件；找不到或跑出目录时回 None，交给 index.html。
    """
    # llmx 没有子目录首页：目录不补 index，交给 _asset 回落到根 index.html。
    target = pathutil.static_target(STATIC, path, index="")
    return target if target is not None and target.is_file() else None


def _content_type(name: Path | None) -> str:
    if name is None or name.suffix == ".html":
        return "text/html; charset=utf-8"
    fixed = {
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".woff": "font/woff",
        ".ttf": "font/ttf",
    }
    return fixed.get(name.suffix) or mimetypes.guess_type(name.name)[0] or "application/octet-stream"


def _first(query: dict[str, list[str]], name: str) -> str:
    values = query.get(name) or []
    return values[0] if values else ""


def _manage(build):
    """设置类读写的失败翻成 400，消息原样给页面。
    """
    try:
        return build()
    except (
        dsh.DshError,
        dsh_profiles.DshProfileError,
        instructions.InstructionError,
        memories.MemoryError,
        profiles.ProfileError,
        sessions.SessionError,
    ) as exc:
        raise ApiError(HTTPStatus.BAD_REQUEST, str(exc))


def _budget(build):
    """预算校验失败翻成 400，消息原样给页面。
    """
    try:
        return build()
    except budget.BudgetError as exc:
        raise ApiError(HTTPStatus.BAD_REQUEST, str(exc))


def _guarded(build):
    """采集一次并翻成 ApiError：UsageError 是 400，其余异常按 500 带回类型名。
    """
    with LOCK:
        try:
            return build()
        except cli.UsageError as exc:
            raise ApiError(HTTPStatus.BAD_REQUEST, str(exc))
        except Exception as exc:  # noqa: BLE001 - 采集失败也要把原因带回页面
            raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, f"{type(exc).__name__}: {exc}")


def _make_handler(config: Config, allow_write: bool = False) -> type[BaseHTTPRequestHandler]:
    class Handler(SSEMixin, WebHandler):
        server_version = f"llmx/{cli.VERSION}"
        sys_version = ""
        api_prefix = "/api/"
        static = STATIC
        # 写操作默认只认本机；--allow-write 把它放开给所有能打开页面的人。
        allow_write = False

        def log_message(self, format: str, *args) -> None:  # noqa: A002
            # 默认每个请求往 stderr 打一行，浏览器轮询起来会刷屏；只在调试时打开。
            if os.environ.get("LLMX_WEB_VERBOSE"):
                BaseHTTPRequestHandler.log_message(self, format, *args)

        def do_HEAD(self) -> None:  # noqa: N802
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_POST(self) -> None:  # noqa: N802
            # 只有价格配置能写，且默认只认本机；跨站写请求由共用的 WebHandler 挡。
            self._route("POST")

        def _dispatch(self, method, route, query, body):
            if route == "config":
                if method == "POST":
                    return self._config_save(body)
                return self._config_get()
            if route == "usage":
                # 多标签页与手动刷新共用两秒内的同一份；写操作会主动清缓存。
                return _guarded(lambda: _cached_payload(config, query, 2))
            if route == "session":
                return _guarded(lambda: _session_payload(config, query))
            if route == "budget":
                if method == "POST":
                    self._require_local("写预算")
                    result = _budget(lambda: budget.save(config.paths.state, body))
                    PAYLOAD_CACHE.clear()
                    return result
                return _budget(lambda: budget.load(config.paths.state))
            if route == "store":
                if method == "POST":
                    self._require_local("写账本")
                    if str(body.get("action", "")) != "import":
                        raise ApiError(HTTPStatus.BAD_REQUEST, "账本只支持补录")
                    result = _guarded(lambda: cli.store_import(_current(config)))
                    PAYLOAD_CACHE.clear()
                    return result
                return _guarded(lambda: cli.store_health(_current(config)))
            if route == "prices":
                return _guarded(lambda: cli._price_data(_current(config).book))
            parts = [part for part in route.split("/") if part]
            if parts[:2] == ["dsh", "instructions"]:
                self._require_local("读写 DSH 指令")
                return self._instructions(
                    config.paths.dsh_agents, config.paths.backups / "dsh", method, body
                )
            if parts[:2] == ["dsh", "sessions"]:
                return self._dsh_sessions(method, parts[2:], body)
            if parts[:2] == ["profiles", "claude"]:
                return self._profiles(method, parts[2:], query, body)
            if parts[:2] == ["profiles", "dsh"]:
                return self._dsh_profiles(method, parts[2:], query, body)
            if parts[:2] == ["claude", "settings"]:
                self._require_local("读取生效配置")
                return _manage(lambda: profiles.current_settings(config.paths))
            if parts[:2] == ["claude", "memory"]:
                self._require_local("读写 CLAUDE.md")
                return self._instructions(
                    config.paths.claude_memory, config.paths.backups / "claude", method, body
                )
            if parts[:2] == ["claude", "memories"]:
                return self._memories(method, parts[2:], query, body)
            if parts[:2] == ["claude", "sessions"]:
                return self._sessions(method, parts[2:], query, body)
            raise ApiError(HTTPStatus.NOT_FOUND, f"没有 /api/{route}")

        def _profiles(self, method, rest, query, body):
            """配置档：清单、单份内容、增删改与整份应用。
            """
            if not rest:
                if method != "GET":
                    raise ApiError(HTTPStatus.METHOD_NOT_ALLOWED, "配置档清单只支持 GET")
                data = _manage(lambda: profiles.list_profiles(config.paths))
                data["writable"] = self._is_local()
                return data
            action = rest[0]
            if action in ("file", "diff") and method == "GET":
                self._require_local("读取配置档")
                name = _first(query, "name")
                if action == "diff":
                    return _manage(lambda: profiles.settings_diff(config.paths, name))
                return _manage(lambda: profiles.read_profile(config.paths, name))
            if action == "garbage" and method == "GET":
                self._require_local("读回收目录")
                return _manage(lambda: profiles.profile_garbage_list(config.paths))
            if method != "POST":
                raise ApiError(HTTPStatus.METHOD_NOT_ALLOWED, f"配置档操作 {action} 只支持 POST")
            self._require_local("写操作")
            paths = config.paths
            if action == "create":
                return _manage(
                    lambda: profiles.create_profile(
                        paths,
                        body.get("name"),
                        body.get("from") or "blank",
                        body.get("source"),
                    )
                )
            if action == "save":
                return _manage(lambda: profiles.save_profile(paths, body.get("name"), body.get("text")))
            if action == "rename":
                return _manage(lambda: profiles.rename_profile(paths, body.get("from"), body.get("to")))
            if action == "delete":
                return _manage(lambda: profiles.delete_profile(paths, body.get("name")))
            if action == "apply":
                return _manage(lambda: profiles.apply_profile(paths, body.get("name")))
            if action == "restore":
                return _manage(lambda: profiles.profile_garbage_restore(paths, body.get("ids")))
            if action == "purge":
                return _manage(lambda: profiles.profile_garbage_purge(paths, body.get("ids")))
            raise ApiError(HTTPStatus.NOT_FOUND, f"没有 /api/profiles/claude/{action}")

        def _dsh_profiles(self, method, rest, query, body):
            """DSH 配置档：清单按目标 profile 标出生效项。
            """
            if not rest:
                if method != "GET":
                    raise ApiError(HTTPStatus.METHOD_NOT_ALLOWED, "配置档清单只支持 GET")
                data = _manage(
                    lambda: dsh_profiles.list_profiles(config, _first(query, "target"))
                )
                data["writable"] = self._is_local()
                return data
            action = rest[0]
            if action in ("file", "diff") and method == "GET":
                self._require_local("读取配置档")
                name = _first(query, "name")
                if action == "diff":
                    return _manage(
                        lambda: dsh_profiles.profile_diff(
                            config, name, _first(query, "target")
                        )
                    )
                return _manage(lambda: dsh_profiles.read_profile(config, name))
            if action == "garbage" and method == "GET":
                self._require_local("读回收目录")
                return _manage(lambda: dsh_profiles.garbage_list(config))
            if method != "POST":
                raise ApiError(HTTPStatus.METHOD_NOT_ALLOWED, f"配置档操作 {action} 只支持 POST")
            self._require_local("写操作")
            if action == "create":
                return _manage(
                    lambda: dsh_profiles.create_profile(
                        config,
                        body.get("name"),
                        body.get("from") or "blank",
                        body.get("source"),
                        body.get("target"),
                    )
                )
            if action == "save":
                return _manage(
                    lambda: dsh_profiles.save_profile(
                        config, body.get("name"), body.get("text")
                    )
                )
            if action == "rename":
                return _manage(
                    lambda: dsh_profiles.rename_profile(
                        config, body.get("from"), body.get("to")
                    )
                )
            if action == "delete":
                return _manage(
                    lambda: dsh_profiles.delete_profile(config, body.get("name"))
                )
            if action == "apply":
                return _manage(
                    lambda: dsh_profiles.apply_profile(
                        config, body.get("name"), body.get("target")
                    )
                )
            if action == "restore":
                return _manage(
                    lambda: dsh_profiles.garbage_restore(config, body.get("ids"))
                )
            if action == "purge":
                return _manage(
                    lambda: dsh_profiles.garbage_purge(config, body.get("ids"))
                )
            raise ApiError(HTTPStatus.NOT_FOUND, f"没有 /api/profiles/dsh/{action}")

        def _instructions(self, path, backup_dir, method, body):
            """各工具的全局指令文件读写：同一个实现，只是路径与备份目录不同。
            """
            if method == "POST":
                return _manage(lambda: instructions.write(path, body.get("text"), backup_dir))
            data = _manage(lambda: instructions.read(path))
            data["writable"] = self._is_local()
            return data

        def _memories(self, method, rest, query, body):
            self._require_local("读写项目记忆")
            if rest:
                if rest[0] == "garbage" and method == "GET":
                    return _manage(lambda: memories.garbage_list(config))
                if rest[0] == "restore" and method == "POST":
                    return _manage(lambda: memories.garbage_restore(config, body.get("ids")))
                if rest[0] == "purge" and method == "POST":
                    return _manage(lambda: memories.garbage_purge(config, body.get("ids")))
                if rest[0] == "delete" and method == "POST":
                    return _manage(lambda: memories.trash(config, body.get("items")))
                raise ApiError(HTTPStatus.NOT_FOUND, f"没有 /api/claude/memories/{rest[0]}")
            if method == "POST":
                project = body.get("project")
                name = body.get("name")
                return _manage(
                    lambda: memories.write_file(config, project, name, body.get("text"))
                )
            project = _first(query, "project")
            name = _first(query, "name")
            if project or name:
                data = _manage(lambda: memories.read_file(config, project, name))
                data["writable"] = self._is_local()
                return data
            return _manage(lambda: memories.list_memories(config))

        def _sessions(self, method, rest, query, body):
            current = _current(config)
            if not rest:
                if method != "GET":
                    raise ApiError(HTTPStatus.METHOD_NOT_ALLOWED, "会话清单只支持 GET")
                data = _manage(lambda: sessions.list_sessions(current))
                data["writable"] = self._is_local()
                return data
            if rest[0] == "garbage" and method == "GET":
                return _manage(lambda: sessions.garbage_list(current))
            if rest[0] == "restore" and method == "POST":
                return _manage(lambda: sessions.garbage_restore(current, body.get("ids")))
            if rest[0] == "purge" and method == "POST":
                return _manage(lambda: sessions.garbage_purge(current, body.get("ids")))
            if rest[0] == "detail" and method == "GET":
                session_id = _first(query, "id")
                return _manage(lambda: sessions.detail(current, session_id))
            if rest[0] == "messages" and method == "GET":
                return _manage(
                    lambda: sessions.messages(
                        current,
                        _first(query, "id"),
                        _first(query, "q"),
                        _first(query, "offset"),
                        _first(query, "limit"),
                        _first(query, "kinds"),
                        order=_first(query, "order"),
                    )
                )
            if rest[0] == "messages" and method == "POST":
                return _manage(
                    lambda: sessions.messages(
                        current,
                        body.get("id"),
                        body.get("q"),
                        body.get("offset"),
                        body.get("limit"),
                        body.get("kinds"),
                        body.get("exclude"),
                        body.get("rules"),
                        body.get("order"),
                    )
                )
            if rest[0] == "message" and method == "GET":
                return _manage(
                    lambda: sessions.message(
                        current,
                        _first(query, "id"),
                        _first(query, "file"),
                        _first(query, "key"),
                    )
                )
            if rest[0] == "message" and method == "POST":
                self._require_local("修改会话正文")
                return _manage(
                    lambda: sessions.write_message(
                        current,
                        body.get("id"),
                        body.get("file"),
                        body.get("key"),
                        body.get("text"),
                    )
                )
            if rest[0] == "remove" and method == "POST":
                self._require_local("删除会话记录")
                return _manage(
                    lambda: sessions.remove_matches(
                        current,
                        body.get("id"),
                        body.get("q"),
                        body.get("kinds"),
                    )
                )
            if rest[0] == "export" and method == "POST":
                return _manage(
                    lambda: sessions.export_session(
                        current,
                        body.get("id"),
                        body.get("exclude"),
                        body.get("include_attachments"),
                        body.get("rules"),
                        body.get("order"),
                    )
                )
            if rest[0] == "delete" and method == "POST":
                return _manage(lambda: sessions.trash(current, body.get("ids")))
            raise ApiError(HTTPStatus.NOT_FOUND, f"没有 /api/claude/sessions/{rest[0]}")


        def _dsh_sessions(self, method, rest, body):
            self._require_local("维护 DSH 会话")
            if not rest:
                if method != "GET":
                    raise ApiError(HTTPStatus.METHOD_NOT_ALLOWED, "DSH 会话清单只支持 GET")
                data = _manage(lambda: dsh.list_sessions(config))
                data["writable"] = self._is_local()
                return data
            action = rest[0]
            if action == "garbage" and method == "GET":
                return _manage(lambda: dsh.garbage_list(config))
            if method != "POST":
                raise ApiError(HTTPStatus.METHOD_NOT_ALLOWED, f"DSH 会话操作 {action} 只支持 POST")
            if action == "delete":
                return _manage(lambda: dsh.trash(config, body.get("ids")))
            if action == "restore":
                return _manage(lambda: dsh.garbage_restore(config, body.get("ids")))
            if action == "purge":
                return _manage(lambda: dsh.garbage_purge(config, body.get("ids")))
            raise ApiError(HTTPStatus.NOT_FOUND, f"没有 /api/dsh/sessions/{action}")

        def _config_path(self):
            """显式 --config 给的那份，或者默认缓存目录里的那一份。
            """
            return config.path or config_path()

        def _config_get(self):
            path = self._config_path()
            if path.is_file():
                try:
                    text = path.read_text(encoding="utf-8")
                except OSError as exc:
                    raise ApiError(HTTPStatus.FORBIDDEN, f"读不了配置文件：{exc}")
                except UnicodeDecodeError:
                    raise ApiError(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "配置文件不是 UTF-8，网页里改不了")
            else:
                # 还没有文件时先给一份由当前价生成的，保存后就是正式配置。
                text = render(config.book)
            return {
                "path": str(path),
                "text": text,
                "size": len(text.encode("utf-8")),
                "writable": self.allow_write or netutil.is_loopback_address(self.client_address[0]),
            }

        def _config_save(self, body):
            self._require_local()
            text = body.get("text")
            if not isinstance(text, str):
                raise ApiError(HTTPStatus.BAD_REQUEST, "配置内容要是文本")
            # 先按加载时的规则验一遍，写坏的配置会让下一次读取失败、推送也跟着停。
            try:
                validate_text(text)
            except ConfigError as exc:
                raise ApiError(HTTPStatus.BAD_REQUEST, str(exc))
            path = self._config_path()
            try:
                fileio.atomic_write_text(path, text)
            except OSError as exc:
                raise ApiError(HTTPStatus.FORBIDDEN, f"写不了配置文件：{exc}")
            # 配置影响价格与范围，之前的用量结果不能再用。
            PAYLOAD_CACHE.clear()
            return {"path": str(path), "size": len(text.encode("utf-8"))}

        def _is_local(self):
            return self.allow_write or netutil.is_loopback_address(self.client_address[0])

        def _require_local(self, what: str = "写操作"):
            """写操作与可能带密钥的读都只认本机；--allow-write 放开给其他机器。
            """
            if self._is_local():
                return
            raise ApiError(
                HTTPStatus.FORBIDDEN,
                f"{what}只允许本机发起；要放开给其他机器，用 --allow-write 启动",
            )

        def _stream_routes(self, route, query):
            if route != "usage/stream":
                return False
            self._stream_usage(config, query)
            return True

        def _static(self, path: str, head: bool = False) -> None:
            # 只发打包目录里的文件；路径先解开再核对前缀，防止 ../ 跑出目录。
            name = _static_file(path)
            try:
                body = b"" if head else (name.read_bytes() if name is not None else INDEX.read_bytes())
            except OSError:
                self._error(HTTPStatus.INTERNAL_SERVER_ERROR, "缺少 static/index.html，没有打包前端")
                return
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", _content_type(name if name is not None else INDEX))
            self.send_header("Content-Length", str(len(body)))
            # 产物文件名不带哈希，全部走协商缓存，重新打包后立刻生效。
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            if body:
                self.wfile.write(body)

        def _stream_usage(self, config: Config, query: dict[str, list[str]]) -> None:
            """一条长连接按间隔推用量：连上先推当前值，之后每轮重算并重读配置。
            """
            try:
                every = _stream_seconds(query)
                # 推送仍按 every 走，但重算放宽到 10 秒：数据没变时不必每 3 秒扫一遍。
                ttl = max(every, 10)
                payload = _cached_payload(config, query, ttl)
            except cli.UsageError as exc:
                raise ApiError(HTTPStatus.BAD_REQUEST, str(exc))
            except Exception as exc:  # noqa: BLE001 - 首次采集失败按普通接口报错
                raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, f"{type(exc).__name__}: {exc}")

            self._sse_start()
            last = sse_data(payload, event="usage", json_default=str)
            last_write = time.time()
            try:
                self.wfile.write(last.encode("utf-8"))
                self.wfile.flush()
                while True:
                    time.sleep(every)
                    # 页面已经关掉就别再扫；否则要等下一次写失败才发现，白烧十几秒 CPU。
                    if _peer_closed(self.connection):
                        break
                    try:
                        payload = _cached_payload(config, query, ttl)
                    except Exception as exc:  # noqa: BLE001 - 单轮失败不掐断流
                        self._sse_send({"error": f"{type(exc).__name__}: {exc}"}, "failure")
                        last_write = time.time()
                        continue
                    # 数字没变就只留一条注释，页面不用为同一份数据重排表格、重画图。
                    text = sse_data(payload, event="usage", json_default=str)
                    if text != last:
                        self.wfile.write(text.encode("utf-8"))
                        self.wfile.flush()
                        last = text
                        last_write = time.time()
                    elif time.time() - last_write >= SSE_PING_SECONDS:
                        self.wfile.write(b": ping\n\n")
                        self.wfile.flush()
                        last_write = time.time()
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _sse_send(self, payload: dict, event: str) -> None:
            body = sse_data(payload, event=event, json_default=str)
            self.wfile.write(body.encode("utf-8"))
            self.wfile.flush()

        def _json(self, status: int, payload) -> None:
            body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _error(self, status: int, message: str) -> None:
            body = json.dumps({"error": message}, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    Handler.allow_write = allow_write
    return Handler


def parse_host(text: str) -> str:
    try:
        return netutil.parse_host(text)
    except ValueError as exc:
        raise cli.UsageError(str(exc)) from exc


def is_loopback(host: str) -> bool:
    return netutil.is_loopback_host(host)


def serve(
    config: Config,
    host: str = "0.0.0.0",
    port: int = 8000,
    open_browser: bool = False,
    as_json: bool = False,
    allow_write: bool = False,
) -> int:
    """起网页界面，一直服务到 Ctrl+C。
    """
    if not (0 <= port <= 65535):
        print("llmx: --port 取 0 到 65535", file=sys.stderr)
        return 2

    def on_ready(url: str, actual_port: int) -> None:
        local = netutil.host_url("127.0.0.1", actual_port)
        if as_json:
            print(
                json.dumps(
                    {"url": url, "local": local, "host": host, "port": actual_port},
                    ensure_ascii=False,
                )
            )
        else:
            print(f"llmx 网页界面：{url}")
            if url != local:
                print(f"本机 {local}")
            if not is_loopback(host):
                print(
                    "页面没有登录，同一网络里能连上的人都能看用量；只想本机看就加 --host 127.0.0.1",
                    file=sys.stderr,
                )
                if not allow_write:
                    print(
                        "配置读写与会话清理只认本机；要放开给其他机器，加 --allow-write",
                        file=sys.stderr,
                    )
            print("按 Ctrl+C 退出。", file=sys.stderr)
        sys.stdout.flush()

    # 配置档跟着实际 settings.json 走：后台只同步当前激活的那一份。
    profiles.start_sync(config.paths)
    dsh_profiles.start_sync(config)

    return serve_web(
        _make_handler(config, allow_write=allow_write),
        host,
        port,
        on_ready=on_ready,
        open_browser=open_browser,
        label="llmx",
    )
