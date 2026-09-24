# @Author: Himmeltala
# @Date: 2026-12-06 13:40:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\exts\idex\blame-ext\backend\index.py
# @Description: Git blame：按工作副本相对路径逐行取作者、时间与提交摘要。

import os
import subprocess

MAX_BYTES = 1024 * 1024
MAX_LINES = 20000
TIMEOUT = 15


def _workspace(handler, query):
    ws_id = (query.get("ws") or [""])[0]
    return handler.store.find(ws_id) if ws_id else None


def _relative(root, raw):
    rel = str(raw or "").strip().replace("\\", "/").lstrip("/")
    if not rel:
        return ""
    target = os.path.realpath(os.path.join(root, rel))
    base = os.path.realpath(root)
    if target != base and not target.startswith(base + os.sep):
        return ""
    return os.path.relpath(target, base)


def _git(root, args):
    env = dict(os.environ)
    env["GIT_TERMINAL_PROMPT"] = "0"
    return subprocess.run(
        ["git", "-C", root, *args],
        capture_output=True,
        timeout=TIMEOUT,
        env=env,
    )


def _parse(porcelain):
    rows = []
    current = None
    for raw in porcelain.split("\n"):
        if len(raw) > 41 and raw[40] == " " and all(c in "0123456789abcdef" for c in raw[:40]):
            parts = raw.split(" ")
            current = {
                "hash": raw[:40],
                "line": int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 0,
                "author": "",
                "time": 0,
                "summary": "",
            }
            continue
        if current is None:
            continue
        if raw.startswith("author "):
            current["author"] = raw[7:]
        elif raw.startswith("author-time "):
            try:
                current["time"] = int(raw[12:])
            except ValueError:
                current["time"] = 0
        elif raw.startswith("summary "):
            current["summary"] = raw[8:]
        elif raw.startswith("\t"):
            if current["line"] > 0:
                rows.append(current)
            current = None
            if len(rows) >= MAX_LINES:
                break
    return rows


def blame(handler, method, query, body):
    """只读 git blame；不是 git 工作副本或文件没被跟踪时给 error。"""
    ws = _workspace(handler, query)
    if ws is None:
        return {"lines": [], "error": "没有这个工作区"}
    root = ws["root"]
    rel = _relative(root, (query.get("path") or [""])[0])
    if not rel:
        return {"lines": [], "error": "路径不在工作副本里"}
    target = os.path.join(root, rel)
    if not os.path.isfile(target):
        return {"lines": [], "error": "文件不在了"}
    if os.path.getsize(target) > MAX_BYTES:
        return {"lines": [], "error": "文件太大，先不做 blame"}
    try:
        result = _git(root, ["blame", "--line-porcelain", "--", rel])
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"lines": [], "error": "git blame 跑不起来：%s" % exc}
    if result.returncode != 0:
        message = result.stderr.decode("utf-8", "replace").strip()
        return {"lines": [], "error": message or "git blame 失败"}
    return {"lines": _parse(result.stdout.decode("utf-8", "replace"))}


extension = {
    "id": "git-blame",
    "apiVersion": 3,
    "contributes": {
        "routes.read": {
            "git-blame/lines": blame,
        }
    },
}
