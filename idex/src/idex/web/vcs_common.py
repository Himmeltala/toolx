# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\vcs_common.py
# @Description: 版本控制共用的常量与小工具：路径校验、文本截断、宽行判断。

import os
import shutil

from web import ApiError
from server_common import inside, safe_rel


FETCH_TIMEOUT = 20


LOG_DEFAULT = 50


LOG_MAX = 200


LOG_SKIP_MAX = 1000


MAX_TEXT = 2 * 1024 * 1024


STATUS_ORDER = {
    "conflicted": 0,
    "replaced": 1,
    "renamed": 1,
    "modified": 2,
    "added": 3,
    "deleted": 4,
    "missing": 5,
    "obstructed": 6,
    "incomplete": 7,
    "unversioned": 8,
    "external": 9,
    "normal": 10,
}


UNVERSIONED_MAX = 200


WIDE_LINE = 2000


COMMIT_MESSAGE_MAX = 8000


def clean_paths(root, paths):
    """接口收到的一批工作副本内相对路径：逐个校验，重复的只留一次。"""
    if not isinstance(paths, (list, tuple)):
        raise ApiError(400, "路径要是一个列表")
    clean = []
    for raw in paths:
        if not isinstance(raw, str):
            raise ApiError(400, "路径要是文本：%s" % raw)
        rel = safe_rel(raw)
        if not inside(root, os.path.join(root, rel)):
            raise ApiError(400, "路径要在工作副本里：%s" % rel)
        if rel not in clean:
            clean.append(rel)
    if not clean:
        raise ApiError(400, "没有选中要处理的路径")
    return clean


def clip(text):
    if len(text) <= MAX_TEXT:
        return text, False
    return text[:MAX_TEXT] + "\n…（差异太长，后面的没有显示）\n", True


def is_wide(text):
    """有没有一行超过 WIDE_LINE：压缩产物就是这样，按大文件对待。差异行前的 +/- 标记不算宽度。"""
    for line in text.splitlines():
        width = len(line) - 1 if line[:1] in "+- " else len(line)
        if width > WIDE_LINE:
            return True
    return False


def remove_local(root, rel):
    """删掉工作副本里的一个文件或目录；放弃未纳管的改动就是删掉它。"""
    target = os.path.join(root, rel)
    if not os.path.lexists(target):
        return
    try:
        if os.path.islink(target) or not os.path.isdir(target):
            os.remove(target)
        else:
            shutil.rmtree(target)
    except OSError as exc:
        raise ApiError(403, "删不了：%s" % exc)
