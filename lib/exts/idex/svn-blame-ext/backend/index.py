# @Author: Himmeltala
# @Date: 2026-12-18 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-18 00:00:00
# @FilePath: \lib\exts\idex\svn-blame-ext\backend\index.py
# @Description: SVN blame：按工作副本相对路径逐行取版本号、作者与提交时间。

import calendar
import os
import subprocess
import time
import xml.etree.ElementTree as ET

from pathutil import PathError, safe_relative, within

MAX_BYTES = 1024 * 1024
MAX_LINES = 20000
TIMEOUT = 15


def _message(node, name):
    child = node.find(name) if node is not None else None
    return (child.text or "").strip() if child is not None and child.text else ""


def _epoch(raw):
    """SVN 的日期是 UTC 的 ISO 文本；转成秒数给页面按本机时区显示。"""
    text = (raw or "").strip()
    if len(text) < 19:
        return 0
    try:
        return int(calendar.timegm(time.strptime(text[:19], "%Y-%m-%dT%H:%M:%S")))
    except ValueError:
        return 0


def _parse(xml_text):
    try:
        doc = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        raise ValueError("svn blame 的 XML 读不懂：%s" % exc)
    rows = []
    for entry in doc.iter("entry"):
        try:
            line = int(entry.get("line-number", ""))
        except ValueError:
            continue
        commit = entry.find("commit")
        revision = ""
        author = ""
        when = 0
        if commit is not None:
            revision = commit.get("revision", "") or ""
            author = _message(commit, "author")
            when = _epoch(_message(commit, "date"))
        rows.append({"line": line, "revision": revision, "author": author, "time": when})
        if len(rows) >= MAX_LINES:
            break
    return rows


def blame(handler, method, query, body):
    """只读 svn blame；不是 SVN 工作副本或文件未纳管时给 error。"""
    ws_id = (query.get("ws") or [""])[0]
    ws = handler.store.find(ws_id) if ws_id else None
    if ws is None:
        return {"lines": [], "error": "没有这个工作区"}
    if ws.get("vcs") and ws.get("vcs") != "svn":
        return {"lines": [], "error": "这个工作区不是 SVN 工作副本"}
    root = ws["root"]
    raw = str((query.get("path") or [""])[0]).replace("\\", "/")
    try:
        rel = safe_relative(raw, "路径")
    except PathError as exc:
        return {"lines": [], "error": str(exc)}
    target = os.path.join(root, rel)
    if not within(target, root):
        return {"lines": [], "error": "路径不在工作副本里"}
    if not os.path.isfile(target):
        return {"lines": [], "error": "文件不在了"}
    if os.path.getsize(target) > MAX_BYTES:
        return {"lines": [], "error": "文件太大，先不做 blame"}
    try:
        result = subprocess.run(
            ["svn", "--non-interactive", "blame", "--xml", "--", rel],
            cwd=root,
            capture_output=True,
            timeout=TIMEOUT,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"lines": [], "error": "svn blame 跑不起来：%s" % exc}
    if result.returncode != 0:
        message = result.stderr.decode("utf-8", "replace").strip()
        return {"lines": [], "error": message or "svn blame 失败"}
    try:
        rows = _parse(result.stdout.decode("utf-8", "replace"))
    except ValueError as exc:
        return {"lines": [], "error": str(exc)}
    return {"lines": rows}


extension = {
    "id": "svn-blame",
    "apiVersion": 3,
    "contributes": {
        "routes.read": {
            "svn-blame/lines": blame,
        }
    },
}
