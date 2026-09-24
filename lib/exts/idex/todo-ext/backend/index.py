# @Author: Himmeltala
# @Date: 2026-12-05 02:20:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\exts\idex\todo-ext\backend\index.py
# @Description: 待办扫描：走工作副本，找 TODO / FIXME / HACK / XXX 注释。

import os
import re
import time

SKIP_DIRS = {
    ".git", ".svn", ".hg", ".idea", ".vscode", ".gradle", ".mvn",
    "node_modules", "dist", "build", "target", "vendor", "__pycache__",
}
TEXT_SUFFIXES = {
    ".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".vue",
    ".java", ".kt", ".kts", ".go", ".rs", ".c", ".h", ".cc", ".cpp",
    ".hpp", ".cs", ".rb", ".php", ".sh", ".bash", ".zsh", ".sql",
    ".css", ".scss", ".less", ".html", ".xml", ".md", ".txt", ".yml",
    ".yaml", ".json", ".toml", ".ini", ".properties", ".gradle",
}
DEFAULT_MARKERS = ("TODO", "FIXME", "HACK", "XXX")
MAX_FILE_BYTES = 512 * 1024
MAX_RESULTS = 500
TIME_BUDGET = 6.0


def _list_param(query, key):
    return [item.strip() for item in (query.get(key) or [""])[0].split(",") if item.strip()]


def scan(handler, method, query, body):
    """从工作区根往下扫文本文件，带截止时间与条数上限，不碰忽略目录。"""
    ws_id = (query.get("ws") or [""])[0]
    ws = handler.store.find(ws_id) if ws_id else None
    if ws is None:
        return {"files": [], "truncated": False, "error": "没有这个工作区"}
    root = ws["root"]
    markers = [word.upper() for word in _list_param(query, "markers")] or list(DEFAULT_MARKERS)
    marker = re.compile(
        r"\b(%s)\b[:：]?\s*(.{0,160})" % "|".join(re.escape(word) for word in markers)
    )
    try:
        limit = int((query.get("max") or [str(MAX_RESULTS)])[0])
    except ValueError:
        limit = MAX_RESULTS
    limit = max(50, min(5000, limit))
    skip = SKIP_DIRS | set(_list_param(query, "skip"))
    deadline = time.time() + TIME_BUDGET
    found = []
    truncated = False
    for dirpath, dirnames, filenames in os.walk(root):
        if time.time() > deadline:
            truncated = True
            break
        dirnames[:] = sorted(name for name in dirnames if name not in skip)
        for name in sorted(filenames):
            suffix = os.path.splitext(name)[1].lower()
            if suffix not in TEXT_SUFFIXES:
                continue
            path = os.path.join(dirpath, name)
            try:
                if os.path.getsize(path) > MAX_FILE_BYTES:
                    continue
                with open(path, "r", encoding="utf-8", errors="replace") as fh:
                    content = fh.read()
            except OSError:
                continue
            rel = os.path.relpath(path, root).replace(os.sep, "/")
            for number, line in enumerate(content.splitlines(), 1):
                hit = marker.search(line)
                if not hit:
                    continue
                found.append(
                    {
                        "path": rel,
                        "line": number,
                        "kind": hit.group(1),
                        "text": line.strip()[:200],
                    }
                )
                if len(found) >= limit:
                    truncated = True
                    break
            if truncated:
                break
        if truncated:
            break
    return {"files": found, "truncated": truncated}


extension = {
    "id": "todo",
    "apiVersion": 3,
    "contributes": {"routes.read": {"todo/scan": scan}},
}
