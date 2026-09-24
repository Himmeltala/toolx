# @Author: Himmeltala
# @Date: 2026-12-05 23:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\exts\idex\archive-ext\backend\index.py
# @Description: 归档只读接口：列 zip / jar / tar 系列条目，按条读文本或图片，不解压到磁盘。

import base64
import os
import tarfile
import time
import zipfile

MAX_ENTRIES = 5000
MAX_TEXT_KB = 512
MAX_IMAGE_BYTES = 2 * 1024 * 1024

IMAGE_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
    ".svg": "image/svg+xml",
}


def _clean(name):
    """条目名去开头的 ./ 与末尾斜杠，与前端 buildTree 用同一套规整。"""
    parts = [part for part in str(name or "").split("/") if part and part != "."]
    return "/".join(parts)


def _limit(query, key, default, low, high):
    try:
        value = int((query.get(key) or [str(default)])[0])
    except ValueError:
        value = default
    return max(low, min(high, value))


def _target(handler, query):
    """归档文件必须落在这个工作区里；软链也按真身判断。"""
    ws_id = (query.get("ws") or [""])[0]
    ws = handler.store.find(ws_id) if ws_id else None
    if ws is None:
        raise ValueError("没有这个工作区")
    rel = (query.get("path") or [""])[0].lstrip("/")
    root = os.path.realpath(ws["root"])
    target = os.path.realpath(os.path.join(root, rel))
    if target != root and os.path.commonpath([root, target]) != root:
        raise ValueError("路径要在工作副本里")
    if not os.path.isfile(target):
        raise ValueError("没有这个文件：%s" % (rel or "根目录"))
    return target


def _zip_time(date_time):
    try:
        return int(time.mktime(tuple(date_time) + (0, 0, -1)))
    except (OverflowError, ValueError):
        return 0


def _list_zip(target, limit):
    entries = []
    truncated = False
    with zipfile.ZipFile(target) as handle:
        for info in handle.infolist():
            name = _clean(info.filename)
            if not name:
                continue
            if len(entries) >= limit:
                truncated = True
                break
            is_dir = info.is_dir() or info.filename.endswith("/")
            entries.append(
                {
                    "name": name,
                    "dir": is_dir,
                    "size": 0 if is_dir else info.file_size,
                    "mtime": _zip_time(info.date_time),
                }
            )
    return entries, truncated


def _list_tar(target, limit):
    entries = []
    truncated = False
    with tarfile.open(target, "r:*") as handle:
        for member in handle:
            name = _clean(member.name)
            if not name:
                continue
            if len(entries) >= limit:
                truncated = True
                break
            entries.append(
                {
                    "name": name,
                    "dir": member.isdir(),
                    "size": member.size if member.isfile() else 0,
                    "mtime": int(member.mtime or 0),
                }
            )
    return entries, truncated


def _list(target, limit):
    if zipfile.is_zipfile(target):
        return _list_zip(target, limit)
    if tarfile.is_tarfile(target):
        return _list_tar(target, limit)
    raise ValueError("不是能读的 zip 或 tar 包")


def _zip_member(handle, wanted):
    try:
        return handle.getinfo(wanted)
    except KeyError:
        for info in handle.infolist():
            if _clean(info.filename) == wanted:
                return info
    raise ValueError("包里没有这个条目：%s" % wanted)


def _tar_member(handle, wanted):
    for member in handle.getmembers():
        if _clean(member.name) == wanted:
            return member
    raise ValueError("包里没有这个条目：%s" % wanted)


def _read_limited(read, cap, reported):
    """按上限多读一个字节判断超限；返回值与是否超限。"""
    if reported > cap:
        return b"", True
    data = read(cap + 1)
    return data[:cap], len(data) > cap


def _payload(name, size, data, too_large, cap):
    suffix = os.path.splitext(name)[1].lower()
    mime = IMAGE_TYPES.get(suffix)
    if too_large:
        return {"name": name, "size": size, "kind": "too-large", "limit": cap}
    if mime:
        encoded = base64.b64encode(data).decode("ascii")
        return {"name": name, "size": len(data), "kind": "image", "dataUrl": "data:%s;base64,%s" % (mime, encoded)}
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return {"name": name, "size": len(data), "kind": "binary"}
    return {"name": name, "size": len(data), "kind": "text", "text": text}


def _read_entry(target, wanted, text_cap):
    if not wanted:
        raise ValueError("要指定条目名")
    suffix = os.path.splitext(wanted)[1].lower()
    image = suffix in IMAGE_TYPES
    cap = MAX_IMAGE_BYTES if image else text_cap
    if zipfile.is_zipfile(target):
        with zipfile.ZipFile(target) as handle:
            info = _zip_member(handle, wanted)
            if info.is_dir():
                raise ValueError("这是目录")
            with handle.open(info) as stream:
                data, too_large = _read_limited(stream.read, cap, info.file_size)
            return _payload(wanted, info.file_size, data, too_large, cap)
    if tarfile.is_tarfile(target):
        with tarfile.open(target, "r:*") as handle:
            member = _tar_member(handle, wanted)
            if member.isdir():
                raise ValueError("这是目录")
            stream = handle.extractfile(member)
            if stream is None:
                return {"name": wanted, "size": 0, "kind": "binary"}
            try:
                data, too_large = _read_limited(stream.read, cap, member.size)
            finally:
                stream.close()
            return _payload(wanted, member.size, data, too_large, cap)
    raise ValueError("不是能读的 zip 或 tar 包")


def list_archive(handler, method, query, body):
    try:
        target = _target(handler, query)
        limit = _limit(query, "max", MAX_ENTRIES, 100, 20000)
        entries, truncated = _list(target, limit)
    except (ValueError, OSError, zipfile.BadZipFile, tarfile.TarError) as exc:
        return {"entries": [], "truncated": False, "error": str(exc) or "读不了这个归档"}
    return {"entries": entries, "truncated": truncated}


def read_entry(handler, method, query, body):
    try:
        target = _target(handler, query)
        text_kb = _limit(query, "text", MAX_TEXT_KB, 16, 4096)
        payload = _read_entry(target, _clean((query.get("entry") or [""])[0]), text_kb * 1024)
    except (ValueError, OSError, zipfile.BadZipFile, tarfile.TarError) as exc:
        return {"error": str(exc) or "读不了这个条目"}
    return payload


extension = {
    "id": "archive",
    "apiVersion": 3,
    "contributes": {"routes.read": {"archive/list": list_archive, "archive/entry": read_entry}},
}
