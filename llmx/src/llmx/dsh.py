# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\dsh.py
# @Description: 

"""DeepSeek Harness 的全局指令与会话维护。

会话按 ``<sessions>/<项目编码>/<session-*>/`` 归组；日志可能是未压缩的
``session*.jsonl``，也可能是 ``session*.jsonl.zstd``。项目路径取日志首行的
``session.data.cwd``，读不到时留空，不影响列表。
"""

from __future__ import annotations

import json
import re
import subprocess
from datetime import datetime
from pathlib import Path

from . import recycle
from .config import Config

_LOG = re.compile(r"^session.*\.jsonl(?:\.(?:zstd|zst|gz))?$")
_VERSION = re.compile(r"^session(?:\.v(\d+))?\.jsonl")


class DshError(Exception):
    """DSH 设置读写失败，消息直接给页面。
    """


def sessions_dir(config: Config) -> Path:
    return config.paths.dsh_sessions


def garbage_dir(config: Config) -> Path:
    return config.paths.garbage / "dsh-sessions"


def scan(config: Config) -> dict[str, dict]:
    root = sessions_dir(config)
    found: dict[str, dict] = {}
    try:
        projects = [path for path in root.iterdir() if path.is_dir()]
    except OSError:
        return found
    for project_dir in projects:
        try:
            candidates = [path for path in project_dir.iterdir() if path.is_dir()]
        except OSError:
            continue
        for session_dir in candidates:
            logs = _logs(session_dir)
            if not logs:
                continue
            size = 0
            updated = 0.0
            for path in logs:
                try:
                    stat = path.stat()
                except OSError:
                    continue
                size += stat.st_size
                updated = max(updated, stat.st_mtime)
            found[session_dir.name] = {
                "id": session_dir.name,
                "rel": f"{project_dir.name}/{session_dir.name}",
                "path": str(session_dir),
                "project": _project(_newest(logs)),
                "files": len(logs),
                "size": size,
                "updated": updated,
            }
    return found


def list_sessions(config: Config) -> dict:
    rows = list(scan(config).values())
    rows.sort(key=lambda row: (row["updated"], row["id"]), reverse=True)
    return {
        "dir": str(sessions_dir(config)),
        "garbage": str(garbage_dir(config)),
        "sessions": [
            {
                "id": row["id"],
                "project": row["project"],
                "files": row["files"],
                "size": row["size"],
                "updated": datetime.fromtimestamp(row["updated"], config.book.tz).strftime(
                    "%Y-%m-%d %H:%M"
                ),
            }
            for row in rows
        ],
    }


def trash(config: Config, ids: object) -> dict:
    wanted = _wanted(ids)
    found = scan(config)
    items = [
        {
            "rel": found[item]["rel"],
            "group": found[item]["rel"],
            "name": found[item]["id"],
            "project": Path(found[item]["rel"]).parts[0],
        }
        for item in wanted
        if item in found
    ]
    if not items:
        raise DshError("没有找到要移走的会话")
    try:
        return recycle.trash(sessions_dir(config), garbage_dir(config), items)
    except recycle.RecycleError as exc:
        raise DshError(str(exc)) from exc


def garbage_list(config: Config) -> dict:
    root = garbage_dir(config)
    rows = []
    for group in recycle.groups(root).values():
        rows.append(
            {
                "id": group["id"],
                "name": group["name"],
                "project": group["project"],
                "files": group["files"],
                "size": group["size"],
                "moved": datetime.fromtimestamp(group["updated"], config.book.tz).strftime(
                    "%Y-%m-%d %H:%M"
                ),
                "restorable": group["restorable"],
            }
        )
    rows.sort(key=lambda row: (row["moved"], row["id"]), reverse=True)
    return {"dir": str(root), "files": rows}


def garbage_restore(config: Config, ids: object) -> dict:
    try:
        return recycle.restore(garbage_dir(config), sessions_dir(config), ids)
    except recycle.RecycleError as exc:
        raise DshError(str(exc)) from exc


def garbage_purge(config: Config, ids: object) -> dict:
    try:
        return recycle.purge(garbage_dir(config), ids)
    except recycle.RecycleError as exc:
        raise DshError(str(exc)) from exc


def _logs(session_dir: Path) -> list[Path]:
    try:
        return [path for path in session_dir.iterdir() if path.is_file() and _LOG.match(path.name)]
    except OSError:
        return []


def _version(path: Path) -> tuple[int, int]:
    match = _VERSION.match(path.name)
    version = int(match.group(1) or 0) if match else 0
    compressed = 0 if path.name.endswith((".zstd", ".zst", ".gz")) else 1
    return version, compressed


def _newest(logs: list[Path]) -> Path:
    return max(logs, key=_version)


def _project(path: Path) -> str:
    try:
        line = _first_line(path)
        event = json.loads(line)
    except (OSError, ValueError, subprocess.SubprocessError):
        return ""
    if not isinstance(event, dict) or event.get("type") != "session":
        return ""
    data = event.get("data")
    payload = data if isinstance(data, dict) else event
    cwd = payload.get("cwd")
    return cwd if isinstance(cwd, str) else ""


def _first_line(path: Path) -> str:
    if path.suffix in (".zstd", ".zst", ".gz"):
        command = "zstd" if path.suffix != ".gz" else "gzip"
        process = subprocess.Popen(
            [command, "-dc", str(path)],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
        )
        stream = process.stdout
        if stream is None:
            process.kill()
            process.wait()
            return ""
        try:
            return stream.readline(1_000_000)
        finally:
            process.kill()
            process.wait()
            stream.close()
    with path.open("r", encoding="utf-8", errors="replace") as handle:
        return handle.readline(1_000_000)


def _wanted(ids: object) -> list[str]:
    if not isinstance(ids, list) or not ids:
        raise DshError("没有选会话")
    return [item for item in ids if isinstance(item, str) and item]
