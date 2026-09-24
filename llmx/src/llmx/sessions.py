# @Author: Himmeltala
# @Date: 2026-11-16 11:32:33
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\sessions.py
# @Description: 

"""Claude Code 会话：按文件列出、关联账本用量、移进回收目录。

会话文件按目录结构归组：projects/<项目>/<会话>.jsonl 与
projects/<项目>/<会话>/**/*.jsonl 都算同一个会话。删除只移动文件，账本里的记录
按既有设计保留，移进回收目录或彻底删除只动文件，不动账本。
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lib" / "py-shared" / "commons"))
import fileio

from . import recycle
from .config import Config
from .report import _project_name
from .store import Store


class SessionError(Exception):
    """会话读写失败，消息直接给页面。
    """


def projects_dir(config: Config) -> Path:
    return config.paths.claude / "projects"


def garbage_dir(config: Config) -> Path:
    return config.paths.garbage / "claude"


def _text_time(value: object, config: Config) -> str:
    if not value:
        return ""
    return value.astimezone(config.book.tz).strftime("%Y-%m-%d %H:%M")


def _scan(config: Config) -> dict[str, dict]:
    """只读目录元数据，不解析文件内容；返回按会话归并的文件清单。
    """
    root = projects_dir(config)
    found: dict[str, dict] = {}
    if not root.is_dir():
        return found
    try:
        paths = list(root.rglob("*.jsonl"))
    except OSError:
        return found
    for path in paths:
        try:
            stat = path.stat()
        except OSError:
            continue
        parts = path.relative_to(root).parts
        if len(parts) < 2:
            continue
        project = parts[0]
        session = Path(parts[1]).stem if len(parts) == 2 else parts[1]
        item = found.setdefault(
            session,
            {"id": session, "project": project, "files": [], "size": 0, "updated": 0.0},
        )
        item["files"].append(str(path))
        item["size"] += stat.st_size
        item["updated"] = max(item["updated"], stat.st_mtime)
    return found


def _blank_totals(record) -> dict:
    return {
        "requests": 0,
        "input": 0,
        "cache_read": 0,
        "cache_write": 0,
        "output": 0,
        "reasoning": 0,
        "cost": 0.0,
        "started": record.at,
        "ended": record.at,
        "project_path": record.project,
        "models": set(),
        "unpriced": set(),
    }


def _add(total: dict, record, book) -> None:
    total["requests"] += 1
    total["input"] += record.usage.input
    total["cache_read"] += record.usage.cache_read
    total["cache_write"] += record.usage.cache_write
    total["output"] += record.usage.output
    total["reasoning"] += record.usage.reasoning
    total["started"] = min(total["started"], record.at)
    total["ended"] = max(total["ended"], record.at)
    if record.project:
        total["project_path"] = record.project
    model = book.resolve(record.model) or record.model
    total["models"].add(model)
    price = book.cost(record.model, record.usage, record.at)
    if price is None:
        total["unpriced"].add(model)
    else:
        total["cost"] += price


def _aggregate(config: Config, wanted: set[str] | None = None) -> tuple[dict, dict]:
    """一次读账本，返回 (按会话合计, 按会话与模型接口拆开的明细)。
    """
    if not config.store.enabled:
        return {}, {}
    with Store(config.store.db, config.book.tz) as store:
        records = store.records(["claude"])

    totals: dict[str, dict] = {}
    rows: dict[str, dict] = {}
    for record in records:
        if wanted is not None and record.session not in wanted:
            continue
        _add(totals.setdefault(record.session, _blank_totals(record)), record, config.book)
        model = config.book.resolve(record.model) or record.model
        row = rows.setdefault(record.session, {}).setdefault(
            f"{model}\u0000{record.api}",
            {
                "model": model,
                "api": record.api,
                "requests": 0,
                "input": 0,
                "cache_read": 0,
                "cache_write": 0,
                "output": 0,
                "total_tokens": 0,
                "cost": 0.0,
            },
        )
        row["requests"] += 1
        row["input"] += record.usage.input
        row["cache_read"] += record.usage.cache_read
        row["cache_write"] += record.usage.cache_write
        row["output"] += record.usage.output
        row["total_tokens"] += record.usage.total
        price = config.book.cost(record.model, record.usage, record.at)
        if price is not None:
            row["cost"] += price
    return totals, rows


def _project(item: dict, total: dict | None) -> dict:
    path = (total or {}).get("project_path", "")
    return {
        "project": _project_name(path) if path else item["project"],
        "project_path": path,
    }


def _summary(item: dict, total: dict | None, config: Config) -> dict:
    found = total or {}
    return {
        "id": item["id"],
        **_project(item, total),
        "files": list(item["files"]),
        "size": item["size"],
        "updated": time.strftime("%Y-%m-%d %H:%M", time.localtime(item["updated"]))
        if item["updated"]
        else "",
        "started": _text_time(found.get("started"), config),
        "ended": _text_time(found.get("ended"), config),
        "requests": found.get("requests", 0),
        "input": found.get("input", 0),
        "cache_read": found.get("cache_read", 0),
        "cache_write": found.get("cache_write", 0),
        "output": found.get("output", 0),
        "total_tokens": found.get("input", 0)
        + found.get("cache_read", 0)
        + found.get("cache_write", 0)
        + found.get("output", 0),
        "cost": found.get("cost"),
        "models": sorted(found.get("models", ())),
        "unpriced_models": sorted(found.get("unpriced", ())),
    }


def list_sessions(config: Config) -> dict:
    files = _scan(config)
    totals, _ = _aggregate(config, set(files))
    rows = [_summary(item, totals.get(session), config) for session, item in files.items()]
    rows.sort(key=lambda row: (row["updated"], row["id"]), reverse=True)
    return {
        "dir": str(projects_dir(config)),
        "garbage": str(garbage_dir(config)),
        "sessions": rows,
    }


def detail(config: Config, session_id: object) -> dict:
    if not isinstance(session_id, str) or not session_id:
        raise SessionError("会话 id 要是文本")
    item = _scan(config).get(session_id)
    if item is None:
        raise SessionError(f"没有会话 {session_id}")

    totals, rows = _aggregate(config, {session_id})
    summary = _summary(item, totals.get(session_id), config)
    summary["rows"] = sorted(
        rows.get(session_id, {}).values(),
        key=lambda row: (-row["total_tokens"], row["model"], row["api"]),
    )
    return summary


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
    """把回收目录里的会话搬回原来的项目目录；目标已存在就整批不动，绝不覆盖。
    """
    try:
        return recycle.restore(garbage_dir(config), projects_dir(config), ids)
    except recycle.RecycleError as exc:
        raise SessionError(str(exc)) from exc


def garbage_purge(config: Config, ids: object) -> dict:
    try:
        return recycle.purge(garbage_dir(config), ids)
    except recycle.RecycleError as exc:
        raise SessionError(str(exc)) from exc


def trash(config: Config, ids: object) -> dict:
    """把选中的会话文件移进回收目录；移不动就报错，原文件留在原处。
    """
    if not isinstance(ids, list) or not ids:
        raise SessionError("没有选会话")
    files = _scan(config)
    root = projects_dir(config).resolve()
    items = []
    for session_id in ids:
        if not isinstance(session_id, str):
            continue
        item = files.get(session_id)
        if item is None:
            continue
        for text in item["files"]:
            path = Path(text).resolve()
            try:
                rel_path = path.relative_to(root)
            except ValueError as exc:
                raise SessionError(f"拒绝移动会话目录之外的文件 {path}") from exc
            # 同名会话可能分属不同项目，按项目分开归组，撤回时不会互相覆盖。
            project = rel_path.parts[0]
            items.append(
                {
                    "rel": rel_path.as_posix(),
                    "group": f"{project}/{session_id}",
                    "name": session_id,
                    "project": project,
                }
            )
    if not items:
        return {"moved": 0, "garbage": str(garbage_dir(config))}
    try:
        return recycle.trash(root, garbage_dir(config), items)
    except recycle.RecycleError as exc:
        raise SessionError(str(exc)) from exc




# 导出只保留用户、助手和可选附件；其余是 Claude Code 内部状态或请求缓存。
_MESSAGE_TYPES = frozenset({"user", "assistant"})
_ATTACHMENT_TYPE = "attachment"
_PREVIEW_CHARS = 400
_EXPORT_LIMIT = 2000


def _read_entries(path: Path):
    """逐行读 jsonl，返回 (行号, 原始行, 解析后的对象)，坏行跳过。
    """
    try:
        handle = path.open("r", encoding="utf-8", errors="replace", newline="")
    except OSError:
        return
    with handle:
        for number, line in enumerate(handle, 1):
            text = line.rstrip("\n\r")
            if not text.strip():
                continue
            try:
                entry = json.loads(text)
            except json.JSONDecodeError:
                continue
            if isinstance(entry, dict):
                yield number, text, entry


def _relative(path: Path, root: Path) -> str:
    try:
        return path.relative_to(root).as_posix()
    except ValueError:
        return path.name


def _entry_id(entry: dict, relative: str, number: int) -> str:
    value = entry.get("uuid")
    if isinstance(value, str) and value:
        return value
    return f"{relative}#{number}"


def _blocks(entry: dict) -> list[dict]:
    message = entry.get("message")
    if not isinstance(message, dict):
        return []
    content = message.get("content")
    if isinstance(content, str):
        return [{"type": "text", "text": content}]
    if isinstance(content, list):
        return [block for block in content if isinstance(block, dict)]
    return []


def _content_text(content: object) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, dict):
                text = _block_text(block)
            elif isinstance(block, str):
                text = block
            else:
                text = ""
            if text:
                parts.append(text)
        return "\n".join(parts)
    return ""


def _block_text(block: dict) -> str:
    kind = block.get("type")
    if kind == "text":
        return str(block.get("text") or "")
    if kind == "thinking":
        return str(block.get("thinking") or "")
    if kind == "tool_use":
        name = str(block.get("name") or "")
        try:
            payload = json.dumps(block.get("input"), ensure_ascii=False, sort_keys=True)
        except (TypeError, ValueError):
            payload = str(block.get("input"))
        return f"{name} {payload}".strip()
    if kind == "tool_result":
        return _content_text(block.get("content"))
    return ""


def _entry_text(entry: dict) -> str:
    return _content_text(
        (entry.get("message") or {}).get("content")
        if isinstance(entry.get("message"), dict)
        else None
    )


def _entry_kind(entry: dict) -> str:
    if entry.get("type") == "user":
        return "tool_result" if any(
            block.get("type") == "tool_result" for block in _blocks(entry)
        ) else "text"
    blocks = _blocks(entry)
    for kind in ("tool_use", "thinking", "text"):
        if any(block.get("type") == kind for block in blocks):
            return kind
    return "text"


def _tool_use(entry: dict) -> tuple[str, str]:
    """返回第一条工具调用的 (id, 名字)。
    """
    for block in _blocks(entry):
        if block.get("type") == "tool_use":
            ident = block.get("id")
            name = block.get("name")
            return (
                ident if isinstance(ident, str) else "",
                name if isinstance(name, str) else "",
            )
    return "", ""


def _tool_result_id(entry: dict) -> str:
    for block in _blocks(entry):
        if block.get("type") == "tool_result":
            ident = block.get("tool_use_id")
            if isinstance(ident, str):
                return ident
    return ""


def _entry_time(entry: dict, config: Config) -> str:
    value = entry.get("timestamp")
    if not isinstance(value, str) or not value:
        return ""
    try:
        at = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return value[:19]
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)
    return at.astimezone(config.book.tz).strftime("%Y-%m-%d %H:%M:%S")


def _preview(text: str, queries: list[str]) -> str:
    """压成一行并截断；搜索时从最早的命中位置附近开始截。
    """
    lowered = text.lower()
    found = [lowered.find(word) for word in queries]
    found = [index for index in found if index >= 0]
    index = min(found) if found else -1
    start = max(0, index - 80) if index > 80 else 0
    head = "…" if start else ""
    flat = " ".join(text[start:].split())
    if len(flat) > _PREVIEW_CHARS:
        flat = flat[:_PREVIEW_CHARS] + "…"
    return head + flat


def _as_int(value: object, default: int) -> int:
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default


_KINDS = frozenset({"text", "thinking", "tool_use", "tool_result"})


def _descending(order: object) -> bool:
    """只有明确的倒序值才反转，其余按升序。
    """
    return str(order or "").strip().lower() in {"desc", "descending", "倒序"}


def _as_kinds(value: object) -> set[str]:
    """把逗号分隔或列表的类型收成集合；没给或全不合法时按全部类型。
    """
    if isinstance(value, str):
        items = value.split(",")
    elif isinstance(value, (list, tuple, set)):
        items = [str(item) for item in value]
    else:
        return set(_KINDS)
    picked = {item.strip() for item in items if item.strip()} & _KINDS
    return picked or set(_KINDS)


def _needles(value: object) -> list[str]:
    """把「a,b 或 a，b」拆成小写关键词；列表原样收。
    """
    if isinstance(value, (list, tuple, set)):
        items = [str(item) for item in value]
    else:
        items = re.split(r"[,，;；\s]+", str(value or ""))
    return [item.strip().lower() for item in items if item.strip()]


def _rules(value: object) -> list[tuple[str, set[str]]]:
    """校验关键词规则；一条规则里的多个关键词按任一命中。
    """
    if value is None:
        return []
    if not isinstance(value, list):
        raise SessionError("关键词规则要是列表")
    parsed = []
    for item in value:
        if not isinstance(item, dict):
            continue
        kinds = _as_kinds(item.get("kinds"))
        parsed.extend((word, kinds) for word in _needles(item.get("q")))
    return parsed


def _matches_rule(
    entry: dict, rules: list[tuple[str, set[str]]]
) -> bool:
    if not rules:
        return False
    kind = _entry_kind(entry)
    text = _entry_text(entry).lower()
    return any(word in text and kind in kinds for word, kinds in rules)


def messages(
    config: Config,
    session_id: object,
    query: object = "",
    offset: object = 0,
    limit: object = 200,
    kinds: object = None,
    exclude: object = None,
    rules: object = None,
    order: object = "asc",
) -> dict:
    """列出会话里的用户与助手记录，供删减和导出选择。

    只读 jsonl，不改原文件。query 在完整正文里匹配；返回页只带摘要。
    exclude 与 rules 用来标出已排除的记录并给出总数、剩余数。
    """
    if not isinstance(session_id, str) or not session_id:
        raise SessionError("会话 id 要是文本")
    item = _scan(config).get(session_id)
    if item is None:
        raise SessionError(f"没有会话 {session_id}")
    needle = str(query or "").strip()
    needles = _needles(needle)
    start = max(0, _as_int(offset, 0))
    size = min(_EXPORT_LIMIT, max(1, _as_int(limit, 200)))
    wanted = _as_kinds(kinds)
    excluded_ids = {str(value) for value in exclude} if isinstance(exclude, list) else set()
    keyword_rules = _rules(rules)
    root = projects_dir(config)

    metas = []
    tools = {}
    for text_path in item["files"]:
        path = Path(text_path)
        relative = _relative(path, root)
        for number, _raw, entry in _read_entries(path):
            if entry.get("type") not in _MESSAGE_TYPES:
                continue
            ident = _entry_id(entry, relative, number)
            kind = _entry_kind(entry)
            text = _entry_text(entry)
            tool_id, tool_name = _tool_use(entry)
            result_id = _tool_result_id(entry)
            if tool_id and tool_name:
                tools.setdefault(tool_id, tool_name)
            lowered_text = text.lower()
            row = None
            if kind in wanted and (
                not needles or any(word in lowered_text for word in needles)
            ):
                row = {
                    "id": ident,
                    "file": relative,
                    "role": entry.get("type"),
                    "kind": kind,
                    "sidechain": bool(entry.get("isSidechain")),
                    "time": _entry_time(entry, config),
                    "sort": str(entry.get("timestamp") or ""),
                    "tool": tool_name,
                    "result_id": result_id,
                    "chars": len(text),
                    "preview": _preview(text, needles),
                }
            metas.append(
                {
                    "id": ident,
                    "tool_id": tool_id,
                    "result_id": result_id,
                    "manual": ident in excluded_ids,
                    "by_rule": any(
                        word in lowered_text and kind in kinds
                        for word, kinds in keyword_rules
                    ),
                    "row": row,
                }
            )

    # 工具调用与结果成对排除：先收工具 id，再统一判排除。
    hidden_tools = set()
    for meta in metas:
        if meta["manual"] or meta["by_rule"]:
            if meta["tool_id"]:
                hidden_tools.add(meta["tool_id"])
            if meta["result_id"]:
                hidden_tools.add(meta["result_id"])

    reasons = {}
    for meta in metas:
        ident = meta["id"]
        if meta["by_rule"]:
            reasons[ident] = "rule"
        elif meta["manual"]:
            reasons[ident] = "manual"
        elif meta["tool_id"] in hidden_tools or meta["result_id"] in hidden_tools:
            reasons[ident] = "pair"

    rows = [meta["row"] for meta in metas if meta["row"] is not None]
    rows.sort(
        key=lambda row: (row["sort"], row["file"], row["id"]),
        reverse=_descending(order),
    )
    for row in rows:
        if row["result_id"]:
            row["tool"] = tools.get(row["result_id"], "")
    for row in rows:
        row["excluded"] = row["id"] in reasons
        row["reason"] = reasons.get(row["id"], "")
        row.pop("sort", None)
        row.pop("result_id", None)

    all_count = len(metas)
    excluded_count = len(reasons)
    return {
        "id": session_id,
        "files": [str(path) for path in item["files"]],
        "query": needle,
        "kinds": sorted(wanted),
        "all": all_count,
        "total": len(rows),
        "excluded": excluded_count,
        "exportable": max(0, all_count - excluded_count),
        "matched_excluded": sum(1 for row in rows if row["excluded"]),
        "offset": start,
        "limit": size,
        "items": rows[start : start + size],
    }


_EDIT_FIELDS = {"text": "text", "thinking": "thinking"}


def _text_slot(entry: dict) -> tuple[str, dict | None] | None:
    """找出这条记录唯一的正文位置：content 是字符串，或列表里只有一段正文/思考块。
    """
    message = entry.get("message")
    if not isinstance(message, dict):
        return None
    content = message.get("content")
    if isinstance(content, str):
        return ("content", None)
    if not isinstance(content, list):
        return None
    slots = [
        block
        for block in content
        if isinstance(block, dict) and block.get("type") in _EDIT_FIELDS
    ]
    if len(slots) != 1:
        return None
    return ("block", slots[0])


def _locate(config: Config, session_id: object, relative: object, key: object) -> tuple[Path, dict]:
    """按会话、相对路径与记录标识找到原文件与那条记录；只认扫描得到的会话文件。
    """
    if not isinstance(session_id, str) or not session_id:
        raise SessionError("会话 id 要是文本")
    if not isinstance(relative, str) or not relative:
        raise SessionError("文件要是文本")
    if not isinstance(key, str) or not key:
        raise SessionError("记录标识要是文本")
    item = _scan(config).get(session_id)
    if item is None:
        raise SessionError(f"没有会话 {session_id}")
    root = projects_dir(config)
    path = next(
        (
            Path(candidate)
            for candidate in item["files"]
            if _relative(Path(candidate), root) == relative
        ),
        None,
    )
    if path is None:
        raise SessionError(f"会话 {session_id} 里没有文件 {relative}")
    for number, _raw, entry in _read_entries(path):
        if _entry_id(entry, relative, number) == key:
            return path, entry
    raise SessionError(f"{relative} 里没有记录 {key}")


def message(config: Config, session_id: object, relative: object, key: object) -> dict:
    """读一条记录的完整正文，编辑前回填用；预览是截断过的，不能拿来改。
    """
    _path, entry = _locate(config, session_id, relative, key)
    editable = _text_slot(entry) is not None
    return {
        "id": key,
        "file": relative,
        "kind": _entry_kind(entry),
        "text": _entry_text(entry),
        "editable": editable,
        "reason": ""
        if editable
        else "这条记录没有可改的正文：工具调用、多段文本或多块结果不支持编辑",
    }


def write_message(
    config: Config, session_id: object, relative: object, key: object, text: object
) -> dict:
    """改写一条记录的正文，其他行、其他块与账本都不动。

    只改正文，不改结构，原子替换整份文件，所以统计不回退。
    """
    if not isinstance(text, str):
        raise SessionError("正文要是文本")
    path, _entry = _locate(config, session_id, relative, key)
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise SessionError(f"读不了 {relative}：{exc}") from exc
    except UnicodeDecodeError as exc:
        raise SessionError(f"{relative} 不是 UTF-8，改不了") from exc
    lines = raw.splitlines(keepends=True)
    for index, line in enumerate(lines):
        body = line.rstrip("\r\n")
        if not body.strip():
            continue
        try:
            entry = json.loads(body)
        except json.JSONDecodeError:
            continue
        if not isinstance(entry, dict) or _entry_id(entry, relative, index + 1) != key:
            continue
        slot = _text_slot(entry)
        if slot is None:
            raise SessionError("这条记录没有可改的正文")
        where, block = slot
        if where == "content":
            entry["message"]["content"] = text
        else:
            block[_EDIT_FIELDS[block["type"]]] = text
        lines[index] = json.dumps(entry, ensure_ascii=False) + line[len(body) :]
        break
    else:
        raise SessionError(f"{relative} 里没有记录 {key}")

    try:
        fileio.atomic_write_text(path, "".join(lines))
    except OSError as exc:
        raise SessionError(f"写 {relative} 失败：{exc}") from exc
    return {"id": key, "file": relative, "chars": len(text)}


def remove_matches(
    config: Config, session_id: object, query: object, kinds: object = None
) -> dict:
    """把正文命中关键词的记录整行删掉，原子替换整份文件。

    口径与消息列表一致：只删类型在内、正文命中的那几条；工具调用与结果各自判断，
    配对的另一条不动。账本只追加，删了源记录也不回退已采统计。
    """
    if not isinstance(session_id, str) or not session_id:
        raise SessionError("会话 id 要是文本")
    needles = _needles(query)
    if not needles:
        raise SessionError("先输入要删的关键词")
    item = _scan(config).get(session_id)
    if item is None:
        raise SessionError(f"没有会话 {session_id}")
    wanted = _as_kinds(kinds)
    root = projects_dir(config)
    removed = 0
    files: list[str] = []
    for candidate in item["files"]:
        path = Path(candidate)
        relative = _relative(path, root)
        try:
            raw = path.read_text(encoding="utf-8")
        except OSError as exc:
            raise SessionError(f"读不了 {relative}：{exc}") from exc
        except UnicodeDecodeError as exc:
            raise SessionError(f"{relative} 不是 UTF-8，改不了") from exc
        kept = []
        dropped = 0
        for line in raw.splitlines(keepends=True):
            body = line.rstrip("\r\n")
            entry = None
            if body.strip():
                try:
                    entry = json.loads(body)
                except json.JSONDecodeError:
                    entry = None
            if isinstance(entry, dict) and entry.get("type") in _MESSAGE_TYPES:
                text = _entry_text(entry).lower()
                if _entry_kind(entry) in wanted and any(word in text for word in needles):
                    dropped += 1
                    continue
            kept.append(line)
        if not dropped:
            continue
        try:
            fileio.atomic_write_text(path, "".join(kept))
        except OSError as exc:
            raise SessionError(f"写 {relative} 失败：{exc}") from exc
        removed += dropped
        files.append(relative)
    return {"entries": removed, "files": files}


def export_dir() -> Path:
    """导出根目录，按用户目录约定放 ~/data，可用环境变量改。
    """
    override = os.environ.get("LLMX_SESSION_EXPORT_DIR")
    if override:
        return Path(override).expanduser()
    return Path.home() / "data" / "llmx" / "session-exports"


def _safe_name(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", text) or "session"


def _export_relative(path: Path, root: Path) -> Path:
    """多文件会话按 projects 下的相对路径原样落到导出目录，避免同名覆盖。
    """
    try:
        return path.relative_to(root)
    except ValueError:
        return Path(path.name)


def export_session(
    config: Config,
    session_id: object,
    exclude: object = None,
    include_attachments: object = False,
    rules: object = None,
    order: object = "asc",
) -> dict:
    """把会话导出成删减后的 jsonl 副本；原文件不动。

    exclude 是按 uuid 排除的记录，rules 是按关键词和类型排除的规则。
    工具调用与其结果成对处理，避免导出孤立结果。
    内部状态和请求缓存记录一律不写，附件默认不写。
    order 与消息列表一致：desc 时按时间倒序写出。
    """
    if not isinstance(session_id, str) or not session_id:
        raise SessionError("会话 id 要是文本")
    item = _scan(config).get(session_id)
    if item is None:
        raise SessionError(f"没有会话 {session_id}")
    if exclude is None:
        exclude = []
    if not isinstance(exclude, list):
        raise SessionError("排除清单要是列表")
    excluded = {str(value) for value in exclude}
    keyword_rules = _rules(rules)
    with_attachments = bool(include_attachments)
    root = projects_dir(config)
    files = [Path(text) for text in item["files"]]

    # 先找出被排除记录关联的工具 id，再据此成对跳过。
    hidden_tools = set()
    for path in files:
        relative = _relative(path, root)
        for number, _raw, entry in _read_entries(path):
            if entry.get("type") not in _MESSAGE_TYPES:
                continue
            ident = _entry_id(entry, relative, number)
            if ident not in excluded and not _matches_rule(entry, keyword_rules):
                continue
            tool_id, _name = _tool_use(entry)
            result_id = _tool_result_id(entry)
            if tool_id:
                hidden_tools.add(tool_id)
            if result_id:
                hidden_tools.add(result_id)

    plan = []
    dropped = 0
    rule_dropped = 0
    internal = 0
    reverse = _descending(order)
    for path in files:
        relative = _relative(path, root)
        kept = []
        for number, raw, entry in _read_entries(path):
            kind = entry.get("type")
            if kind in _MESSAGE_TYPES:
                ident = _entry_id(entry, relative, number)
                tool_id, _name = _tool_use(entry)
                result_id = _tool_result_id(entry)
                matched_rule = _matches_rule(entry, keyword_rules)
                if (
                    ident in excluded
                    or matched_rule
                    or tool_id in hidden_tools
                    or result_id in hidden_tools
                ):
                    dropped += 1
                    if matched_rule:
                        rule_dropped += 1
                    continue
                kept.append(((str(entry.get("timestamp") or ""), relative, ident), raw))
            elif kind == _ATTACHMENT_TYPE:
                ident = _entry_id(entry, relative, number)
                if not with_attachments or ident in excluded:
                    dropped += 1
                    continue
                kept.append(((str(entry.get("timestamp") or ""), relative, ident), raw))
            else:
                internal += 1
        kept.sort(key=lambda item: item[0], reverse=reverse)
        plan.append((path, [raw for _key, raw in kept]))

    total_kept = sum(len(kept) for _path, kept in plan)
    if not total_kept:
        raise SessionError("没有可导出的记录")

    stamp = time.strftime("%Y%m%d-%H%M%S")
    base = export_dir()
    try:
        base.mkdir(parents=True, exist_ok=True)
        os.chmod(base, 0o700)
    except OSError as exc:
        raise SessionError(f"建不了导出目录 {base}: {exc}") from exc
    name = _safe_name(session_id)
    target = base / f"{name}-{stamp}.jsonl"
    suffix = 1
    while target.exists():
        target = base / f"{name}-{stamp}-{suffix}.jsonl"
        suffix += 1

    written = []
    if len(plan) == 1:
        try:
            _write_lines(target, plan[0][1])
        except OSError as exc:
            raise SessionError(f"写 {target} 失败：{exc}") from exc
        written.append({"path": str(target), "lines": len(plan[0][1])})
        output = str(target)
    else:
        target = base / f"{name}-{stamp}"
        suffix = 1
        while target.exists():
            target = base / f"{name}-{stamp}-{suffix}"
            suffix += 1
        try:
            target.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            raise SessionError(f"建不了导出目录 {target}: {exc}") from exc
        for path, kept in plan:
            if not kept:
                continue
            relative = _export_relative(path, root)
            out = target / relative
            try:
                out.parent.mkdir(parents=True, exist_ok=True)
                _write_lines(out, kept)
            except OSError as exc:
                raise SessionError(f"写 {out} 失败：{exc}") from exc
            written.append({"path": str(out), "lines": len(kept)})
        output = str(target)

    return {
        "path": output,
        "files": written,
        "kept": total_kept,
        "dropped": dropped,
        "rule_dropped": rule_dropped,
        "internal_skipped": internal,
    }


def _write_lines(path: Path, lines: list[str]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        for line in lines:
            handle.write(line)
            handle.write("\n")
