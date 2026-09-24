# @Author: Himmeltala
# @Date: 2026-11-14 00:32:22
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\py-shared\services\homedirs.py
# @Description: 家目录内的目录选择：只列子目录，给本地目录选择框用。

import os
from pathlib import Path

from web import ApiError

# 一次最多回多少子目录：家目录之外也可能有几千项的目录，超过就截断并告诉页面。
MAX_DIRS = 1000


def inside(path, home):
    return path == home or home in path.parents


def is_dir_entry(entry, home, follow_links=True):
    """这一项算不算能进的家目录子目录：符号链接要落到家目录里面才算。"""
    try:
        if not follow_links:
            return entry.is_dir(follow_symlinks=False)
        if entry.is_symlink():
            real = Path(entry.path).resolve()
            return inside(real, home) and real.is_dir()
        return entry.is_dir(follow_symlinks=False)
    except OSError:
        return False


def list_dirs(raw, include_hidden=False, follow_links=True, limit=MAX_DIRS):
    """列家目录内某一层的子目录；空路径就是家目录本身。

    include_hidden 控制是否列隐藏目录，follow_links 控制是否收家目录内的符号链接；
    limit 为 None 时不截断。
    """
    home = Path.home().resolve()
    text = (raw or "").strip()
    target = Path(os.path.expanduser(text)) if text else home
    if not target.is_absolute():
        target = home / target
    try:
        target = target.resolve()
    except OSError as exc:
        raise ApiError(400, "解析目录失败：%s" % exc)
    if not inside(target, home):
        raise ApiError(400, "只能浏览家目录内的目录：%s" % home)
    if not target.is_dir():
        raise ApiError(400, "不是目录：%s" % text)

    entries = []
    truncated = False
    try:
        with os.scandir(target) as it:
            for entry in it:
                if not include_hidden and entry.name.startswith("."):
                    continue
                if not is_dir_entry(entry, home, follow_links=follow_links):
                    continue
                entries.append({"name": entry.name, "path": str(Path(entry.path))})
                if limit is not None and len(entries) >= limit:
                    truncated = True
                    break
    except PermissionError:
        raise ApiError(403, "没有权限读取：%s" % target)
    except OSError as exc:
        raise ApiError(400, "读取目录失败：%s" % exc)
    entries.sort(key=lambda item: item["name"].casefold())

    return {
        "home": str(home),
        "path": str(target),
        "parent": None if target == home else str(target.parent),
        "entries": entries,
        "truncated": truncated,
    }
