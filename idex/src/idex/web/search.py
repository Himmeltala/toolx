# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\search.py
# @Description: 工作副本内的搜索：按文件名或内容，用 ripgrep 优先，不可用时退回 Python。

import io
import json
import os
import shutil
import subprocess
import threading
import time
from pathlib import Path

from web import ApiError
from server_common import MAX_FILE, inside, safe_rel

# 搜索命中与扫过的文件上限，防止在特别大的工作副本里扫太久。
SEARCH_MAX = 200
SEARCH_FILES_MAX = 20000
# 一条命中行回给页面的最多字数。
SEARCH_LINE_MAX = 400
# 内容搜索走 ripgrep 时最多跑这么久，超时把进程收掉并标记截断。
SEARCH_TIMEOUT = 30
RG = shutil.which("rg")


def ignored_path(relpath, skip):
    """路径的上级目录里有没有被忽略的名字。"""
    if not skip:
        return False
    return any(part in skip for part in relpath.split("/")[:-1])


def _contains_bytes(data, needle, chunk=64 * 1024):
    """整份里有没有这个 ASCII 片段；按块比，别为了一次预筛复制整份文件。"""
    overlap = max(0, len(needle) - 1)
    start = 0
    size = len(data)
    while start < size:
        part = data[start:start + chunk + overlap].lower()
        if needle in part:
            return True
        start += chunk
    return False


def search_lines(path, needle, should_stop=None, needle_bytes=None, max_bytes=MAX_FILE):
    """逐行找内容，跳过二进制、超大与非 UTF-8 文件；纯 ASCII 查询先用字节预筛，整份未命中就不解码。"""
    try:
        if os.path.getsize(path) > max_bytes:
            return
        data = Path(path).read_bytes()
    except OSError:
        return
    if b"\x00" in data:
        return
    if needle_bytes is not None and not _contains_bytes(data, needle_bytes):
        return
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return
    # 逐行给，不先建整份行列表：几万行的大文件只占一份文本。
    for number, line in enumerate(io.StringIO(text), 1):
        if should_stop is not None and number % 200 == 0 and should_stop():
            return
        line = line.rstrip("\r\n")
        if needle in line.lower():
            yield number, line.strip()[:SEARCH_LINE_MAX]


def _file_size(path):
    try:
        return os.path.getsize(path)
    except OSError:
        return 0


def _rg_glob(name):
    """把目录名转成 ripgrep 的 glob 片段，名字里的通配符按字面处理。"""
    out = []
    for char in str(name):
        if char in "\\*?[]{}":
            out.append("\\")
        out.append(char)
    return "".join(out)


def _search_content_rg(root, base, needle, skip, should_stop=None, max_bytes=MAX_FILE):
    """用 ripgrep 搜内容；命令不可用或出错时返回 None，交给 Python 回退。"""
    if not RG:
        return None
    args = [
        RG,
        "--json",
        "--no-ignore",
        "--hidden",
        "--no-messages",
        "--max-filesize",
        str(max_bytes),
        "--fixed-strings",
        "--ignore-case",
    ]
    for name in sorted(skip):
        if not name or "/" in name:
            continue
        args.extend(["--glob", "!**/" + _rg_glob(name)])
    args.extend(["-e", needle, "--", base or "."])
    try:
        proc = subprocess.Popen(
            args,
            cwd=root,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
    except OSError:
        return None
    timed_out = threading.Event()
    stopped = threading.Event()

    def watch():
        deadline = time.monotonic() + SEARCH_TIMEOUT
        while proc.poll() is None:
            if should_stop is not None and should_stop():
                stopped.set()
                try:
                    proc.terminate()
                except OSError:
                    pass
                return
            if time.monotonic() >= deadline:
                timed_out.set()
                try:
                    proc.terminate()
                except OSError:
                    pass
                return
            time.sleep(0.2)

    watcher = threading.Thread(target=watch, name="idex-search-watch", daemon=True)
    watcher.start()
    matches = []
    scanned = 0
    truncated = False
    cancelled = False
    sizes = {}
    try:
        for line in proc.stdout:
            if should_stop is not None and should_stop():
                cancelled = True
                break
            try:
                event = json.loads(line)
            except ValueError:
                continue
            kind = event.get("type")
            if kind == "begin":
                scanned += 1
                continue
            if kind == "summary":
                searches = ((event.get("data") or {}).get("stats") or {}).get("searches")
                if isinstance(searches, int):
                    scanned = searches
                continue
            if kind != "match":
                continue
            data = event.get("data") or {}
            raw = (data.get("path") or {}).get("text") or ""
            full = os.path.abspath(os.path.join(root, raw))
            if not inside(root, full):
                continue
            relpath = os.path.relpath(full, root).replace(os.sep, "/")
            if relpath not in sizes:
                sizes[relpath] = _file_size(full)
            lines = data.get("lines") or {}
            # 非 UTF-8 文件 rg 只给 bytes，跟 Python 版一样整份跳过。
            if "text" not in lines:
                continue
            text = (lines.get("text") or "").rstrip("\r\n").strip()
            matches.append(
                {
                    "path": relpath,
                    "name": os.path.basename(relpath),
                    "size": sizes[relpath],
                    "line": int(data.get("line_number") or 0),
                    "text": text[:SEARCH_LINE_MAX],
                }
            )
            if len(matches) > SEARCH_MAX:
                truncated = True
                break
    finally:
        if proc.poll() is None:
            try:
                proc.terminate()
            except OSError:
                pass
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            try:
                proc.kill()
            except OSError:
                pass
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                pass
    cancelled = cancelled or stopped.is_set()
    if timed_out.is_set():
        truncated = True
    if cancelled or truncated:
        result = matches[:SEARCH_MAX]
        result.sort(key=lambda item: (item["path"], item["line"]))
        return {
            "matches": result,
            "truncated": truncated,
            "cancelled": cancelled,
            "scanned": scanned,
        }
    if proc.returncode not in (0, 1):
        return None
    matches.sort(key=lambda item: (item["path"], item["line"]))
    return {"matches": matches, "truncated": False, "cancelled": False, "scanned": scanned}


def browse_search(root, rel, query, mode, ignore=(), should_stop=None, max_bytes=MAX_FILE):
    """按文件名或内容搜索，跳过 ignore 目录与二进制；命中或扫过的文件到上限就停，should_stop 由调用方控制。"""
    base = safe_rel(rel.strip()).rstrip("/") if (rel or "").strip() else ""
    target = os.path.join(root, base) if base else root
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if not os.path.isdir(target):
        raise ApiError(404, "目录不存在：%s" % (rel or "根目录"))
    needle = (query or "").strip()
    if mode not in ("name", "content"):
        mode = "name"
    if not needle:
        return {"query": "", "mode": mode, "matches": [], "truncated": False}
    low = needle.lower()
    needle_bytes = low.encode("utf-8") if low.isascii() else None
    skip = {str(name) for name in ignore if name}
    if mode == "content":
        found = _search_content_rg(root, base, needle, skip, should_stop, max_bytes)
        if found is not None:
            return {"query": needle, "mode": mode, **found}
    real_root = os.path.realpath(root)
    matches = []
    scanned = 0
    truncated = False
    cancelled = False
    for dirpath, dirnames, filenames in os.walk(target):
        if should_stop is not None and should_stop():
            cancelled = True
            break
        dirnames[:] = sorted(name for name in dirnames if name not in skip)
        for name in sorted(filenames):
            if should_stop is not None and scanned % 200 == 0 and should_stop():
                cancelled = True
                break
            path = os.path.join(dirpath, name)
            # os.walk 不跟目录软链，正常条目一定在根内；只有文件软链可能指到外面，
            # 这时才解析一次，别给每个文件都做一遍 realpath。
            if os.path.islink(path) and not os.path.realpath(path).startswith(real_root + os.sep):
                continue
            relpath = os.path.relpath(path, root).replace(os.sep, "/")
            scanned += 1
            if mode == "name":
                if low in name.lower():
                    matches.append(
                        {"path": relpath, "name": name, "size": _file_size(path)}
                    )
            else:
                for number, line in search_lines(path, low, should_stop, needle_bytes, max_bytes):
                    matches.append(
                        {
                            "path": relpath,
                            "name": name,
                            "size": _file_size(path),
                            "line": number,
                            "text": line,
                        }
                    )
                    if len(matches) > SEARCH_MAX:
                        break
            if len(matches) > SEARCH_MAX or scanned >= SEARCH_FILES_MAX:
                truncated = True
                break
        if truncated or cancelled:
            break
    return {
        "query": needle,
        "mode": mode,
        "matches": matches[:SEARCH_MAX],
        "truncated": truncated,
        "cancelled": cancelled,
        "scanned": scanned,
    }
