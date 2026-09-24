# @Author: Himmeltala
# @Date: 2026-12-06 14:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\exts\idex\symbols-ext\backend\index.py
# @Description: 跨文件符号扫描：按常见语言的声明写法取函数、类与类型，供快速打开的 @ 查询。

import os
import re
import time

SKIP_DIRS = {
    ".git", ".svn", ".hg", ".idea", ".vscode", ".gradle", ".mvn",
    "node_modules", "dist", "build", "target", "vendor", "__pycache__",
}
MAX_FILE_BYTES = 512 * 1024
MAX_FILES = 20000
MAX_SYMBOLS = 5000
TIME_BUDGET = 6.0
CACHE_TTL = 60.0

# 每种后缀一组 (正则, 种类)；只认行首的声明，尽量少误报。
RULES = {
    ".js": [
        (re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+(\w+)"), "function"),
        (re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(\w+)"), "class"),
        (re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:function|\()"), "function"),
        (re.compile(r"^\s*(?:export\s+)?(?:interface|type|enum)\s+(\w+)"), "type"),
    ],
    ".py": [
        (re.compile(r"^\s*(?:async\s+)?def\s+(\w+)"), "function"),
        (re.compile(r"^\s*class\s+(\w+)"), "class"),
    ],
    ".java": [
        (re.compile(r"^\s*(?:\w+\s+)*(?:class|interface|enum|record)\s+(\w+)"), "class"),
    ],
    ".go": [
        (re.compile(r"^func\s+(?:\([^)]*\)\s*)?(\w+)"), "function"),
        (re.compile(r"^type\s+(\w+)"), "type"),
    ],
    ".rs": [
        (re.compile(r"^\s*(?:pub\s+)?(?:async\s+)?fn\s+(\w+)"), "function"),
        (re.compile(r"^\s*(?:pub\s+)?(?:struct|enum|trait)\s+(\w+)"), "type"),
    ],
    ".rb": [
        (re.compile(r"^\s*def\s+(\w+)"), "function"),
        (re.compile(r"^\s*(?:class|module)\s+(\w+)"), "class"),
    ],
    ".php": [
        (re.compile(r"^\s*(?:abstract\s+|final\s+)?function\s+(\w+)"), "function"),
        (re.compile(r"^\s*(?:abstract\s+|final\s+)?(?:class|interface|trait)\s+(\w+)"), "class"),
    ],
    ".sh": [
        (re.compile(r"^\s*function\s+(\w+)"), "function"),
        (re.compile(r"^\s*(\w+)\s*\(\)\s*\{"), "function"),
    ],
}

# 同族后缀共用一份规则。
ALIASES = {
    ".jsx": ".js", ".mjs": ".js", ".cjs": ".js", ".ts": ".js", ".tsx": ".js",
    ".vue": ".js", ".kt": ".java", ".kts": ".java", ".groovy": ".java",
    ".bash": ".sh", ".zsh": ".sh",
}

CACHE = {}


def _rules_for(name):
    dot = name.rfind(".")
    if dot < 0:
        return None
    suffix = name[dot:].lower()
    return RULES.get(ALIASES.get(suffix, suffix))


def _scan(root):
    symbols = []
    files = 0
    deadline = time.time() + TIME_BUDGET
    for base, dirs, names in os.walk(root):
        dirs[:] = [item for item in dirs if item not in SKIP_DIRS]
        for name in names:
            rules = _rules_for(name)
            if not rules:
                continue
            files += 1
            if files > MAX_FILES or time.time() > deadline:
                return symbols, True
            target = os.path.join(base, name)
            try:
                if os.path.getsize(target) > MAX_FILE_BYTES:
                    continue
                with open(target, "r", encoding="utf-8", errors="replace") as handle:
                    text = handle.read()
            except OSError:
                continue
            rel = os.path.relpath(target, root).replace(os.sep, "/")
            for number, line in enumerate(text.splitlines()):
                for pattern, kind in rules:
                    match = pattern.match(line)
                    if not match:
                        continue
                    symbol = match.group(1)
                    symbols.append({
                        "name": symbol,
                        "path": rel,
                        "line": number,
                        "character": max(0, line.find(symbol)),
                        "kind": kind,
                    })
                    if len(symbols) >= MAX_SYMBOLS:
                        return symbols, True
                if len(symbols) >= MAX_SYMBOLS:
                    return symbols, True
    return symbols, False


def _cached(root):
    hit = CACHE.get(root)
    if hit and time.time() - hit["at"] < CACHE_TTL:
        return hit["symbols"], hit["truncated"]
    symbols, truncated = _scan(root)
    CACHE[root] = {"at": time.time(), "symbols": symbols, "truncated": truncated}
    return symbols, truncated


def scan_symbols(handler, method, query, body):
    """按名字或路径过滤；查询词为空时给前几条。"""
    ws_id = (query.get("ws") or [""])[0]
    ws = handler.store.find(ws_id) if ws_id else None
    if ws is None:
        return {"symbols": [], "truncated": False, "error": "没有这个工作区"}
    root = ws["root"]
    if not os.path.isdir(root):
        return {"symbols": [], "truncated": False, "error": "工作区目录不在了"}
    try:
        limit = int((query.get("max") or ["200"])[0])
    except ValueError:
        limit = 200
    limit = max(1, min(500, limit))
    needle = (query.get("query") or [""])[0].strip().lower()
    symbols, truncated = _cached(root)
    matched = [
        item for item in symbols
        if not needle or needle in item["name"].lower() or needle in item["path"].lower()
    ]
    return {
        "symbols": matched[:limit],
        "truncated": truncated or len(matched) > limit,
        "total": len(matched),
    }


extension = {
    "id": "symbols",
    "apiVersion": 3,
    "contributes": {
        "routes.read": {
            "symbols/scan": scan_symbols,
        }
    },
}
