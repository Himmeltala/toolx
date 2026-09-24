# @Author: Himmeltala
# @Date: 2026-11-24 13:20:10
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\memories.py
# @Description: 

"""Claude Code 项目持久记忆：``~/.claude/projects/<项目>/memory`` 下的 .md 文件。

项目目录名是 Claude Code 按工作目录编码出来的，这里原样展示，不做还原。
只读写这一层目录里的 .md，项目名与文件名都不接受路径分隔符。
删除只把文件移进 `garbage/claude-memory`，撤回按原相对路径搬回。
"""

from __future__ import annotations

import os
import time
from datetime import datetime
from pathlib import Path

from .config import Config


class MemoryError(Exception):
    """记忆读写失败，消息直接给页面。
    """


def projects_dir(config: Config) -> Path:
    return config.paths.claude / "projects"


def garbage_dir(config: Config) -> Path:
    return config.paths.garbage / "claude-memory"


def memory_root(config: Config, project: object) -> Path:
    if not isinstance(project, str) or not project or "/" in project or project in (".", ".."):
        raise MemoryError("项目名不对")
    return projects_dir(config) / project / "memory"


def _file_path(config: Config, project: object, name: object) -> Path:
    root = memory_root(config, project)
    if not isinstance(name, str) or not name.endswith(".md") or "/" in name or name in (".", ".."):
        raise MemoryError("记忆文件名要是不带路径的 .md")
    path = root / name
    try:
        path.resolve().relative_to(root.resolve())
    except ValueError as exc:
        raise MemoryError(f"拒绝记忆目录之外的文件 {path}") from exc
    return path


def list_memories(config: Config) -> dict:
    """列出有记忆目录的项目与其中的 .md 文件；没有任何项目就返回空表。
    """
    root = projects_dir(config)
    projects = []
    try:
        dirs = sorted(root.iterdir()) if root.is_dir() else []
    except OSError:
        dirs = []
    for project_dir in dirs:
        memory = project_dir / "memory"
        if not memory.is_dir():
            continue
        files = []
        try:
            paths = sorted(memory.glob("*.md"))
        except OSError:
            paths = []
        for path in paths:
            try:
                stat = path.stat()
            except OSError:
                continue
            files.append(
                {
                    "name": path.name,
                    "size": stat.st_size,
                    "updated": datetime.fromtimestamp(stat.st_mtime, config.book.tz).strftime(
                        "%Y-%m-%d %H:%M"
                    ),
                }
            )
        if not files:
            continue
        # MEMORY.md 是索引，排在最前。
        files.sort(key=lambda item: (item["name"] != "MEMORY.md", item["name"]))
        projects.append({"id": project_dir.name, "files": files})
    return {"dir": str(root), "garbage": str(garbage_dir(config)), "projects": projects}


def read_file(config: Config, project: object, name: object) -> dict:
    path = _file_path(config, project, name)
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {"path": str(path), "exists": False, "text": "", "size": 0}
    except OSError as exc:
        raise MemoryError(f"读 {path} 失败：{exc}") from exc
    return {
        "path": str(path),
        "exists": True,
        "text": text,
        "size": len(text.encode("utf-8")),
    }


def write_file(config: Config, project: object, name: object, text: object) -> dict:
    if not isinstance(text, str):
        raise MemoryError("内容要是文本")
    path = _file_path(config, project, name)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    except OSError as exc:
        raise MemoryError(f"写 {path} 失败：{exc}") from exc
    return {"path": str(path), "size": len(text.encode("utf-8"))}


def trash(config: Config, items: object) -> dict:
    """把选中的记忆文件移进回收目录；一批一个时间戳目录，保留原相对路径。
    """
    if not isinstance(items, list) or not items:
        raise MemoryError("没有选记忆文件")
    target_dir = garbage_dir(config)
    try:
        target_dir.mkdir(parents=True, exist_ok=True)
        os.chmod(target_dir, 0o700)
    except OSError as exc:
        raise MemoryError(f"建不了回收目录 {target_dir}：{exc}") from exc

    stamp = time.strftime("%Y%m%d-%H%M%S")
    batch = target_dir / stamp
    index = 1
    while batch.exists():
        batch = target_dir / f"{stamp}-{index}"
        index += 1

    moved = []
    for item in items:
        if not isinstance(item, dict):
            continue
        project = item.get("project")
        name = item.get("name")
        path = _file_path(config, project, name)
        if not path.is_file():
            continue
        target = batch / str(project) / "memory" / str(name)
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            path.rename(target)
        except OSError as exc:
            raise MemoryError(f"移动 {path} 失败：{exc}") from exc
        moved.append({"from": str(path), "to": str(target)})
    return {"moved": len(moved), "files": moved, "garbage": str(target_dir)}


def _garbage_files(config: Config) -> list[dict]:
    root = garbage_dir(config)
    found = []
    try:
        paths = list(root.rglob("*.md")) if root.is_dir() else []
    except OSError:
        return found
    for path in paths:
        try:
            stat = path.stat()
            rel = path.relative_to(root)
        except (OSError, ValueError):
            continue
        parts = rel.parts
        found.append(
            {
                "id": rel.as_posix(),
                "path": path,
                "parts": parts,
                "size": stat.st_size,
                "updated": stat.st_mtime,
                # 新布局是 <批次>/<项目>/memory/<文件名>；路径残缺的只读不撤回。
                "restorable": len(parts) == 4 and parts[2] == "memory",
            }
        )
    return found


def garbage_list(config: Config) -> dict:
    root = garbage_dir(config)
    rows = []
    for item in _garbage_files(config):
        parts = item["parts"]
        rows.append(
            {
                "id": item["id"],
                "name": parts[-1],
                "project": parts[1] if item["restorable"] else "",
                "files": 1,
                "size": item["size"],
                "moved": datetime.fromtimestamp(item["updated"], config.book.tz).strftime(
                    "%Y-%m-%d %H:%M"
                ),
                "restorable": item["restorable"],
            }
        )
    rows.sort(key=lambda row: (row["moved"], row["id"]), reverse=True)
    return {"dir": str(root), "files": rows}


def _wanted_ids(ids: object) -> list[str]:
    if not isinstance(ids, list) or not ids:
        raise MemoryError("没有选记忆文件")
    return [item for item in ids if isinstance(item, str) and item]


def garbage_restore(config: Config, ids: object) -> dict:
    """撤回回收目录里的记忆文件；原位置已有同名文件就整批不动，绝不覆盖。
    """
    wanted = _wanted_ids(ids)
    files = {item["id"]: item for item in _garbage_files(config)}
    root = projects_dir(config)
    plan = []
    for key in wanted:
        item = files.get(key)
        if item is None:
            continue
        parts = item["parts"]
        if not item["restorable"]:
            raise MemoryError(f"「{item['id']}」的原路径不完整，不能撤回")
        target = root / parts[1] / "memory" / parts[3]
        try:
            target.resolve().relative_to(root.resolve())
        except ValueError as exc:
            raise MemoryError(f"拒绝还原到项目目录之外 {target}") from exc
        if target.exists():
            raise MemoryError(f"原位置已有文件 {target}，没撤回；先处理同名文件再试")
        plan.append((item["path"], target))
    if not plan:
        return {"restored": 0, "garbage": str(garbage_dir(config))}
    for path, target in plan:
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            path.rename(target)
        except OSError as exc:
            raise MemoryError(f"撤回 {path} 失败：{exc}") from exc
    _prune_empty(config)
    return {"restored": len(plan), "garbage": str(garbage_dir(config))}


def garbage_purge(config: Config, ids: object) -> dict:
    """彻底删除回收目录里的记忆文件，删掉就找不回来。
    """
    wanted = _wanted_ids(ids)
    files = {item["id"]: item for item in _garbage_files(config)}
    removed = 0
    for key in wanted:
        item = files.get(key)
        if item is None:
            continue
        try:
            item["path"].unlink()
        except FileNotFoundError:
            continue
        except OSError as exc:
            raise MemoryError(f"删除 {item['path']} 失败：{exc}") from exc
        removed += 1
    _prune_empty(config)
    return {"removed": removed, "garbage": str(garbage_dir(config))}


def _prune_empty(config: Config) -> None:
    """删掉回收目录里空掉的批次与项目目录，不碰回收根。
    """
    root = garbage_dir(config)
    if not root.is_dir():
        return
    for path in sorted(root.rglob("*"), key=lambda item: len(item.parts), reverse=True):
        if path.is_dir():
            try:
                path.rmdir()
            except OSError:
                continue
