# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\vcs_summary.py
# @Description: 变更清单与状态指纹：把 git 与 svn 的结果合成页面要的形状。

import hashlib
import shutil

from dirwatch import tree_signature
from web import ApiError

from vcs_query import (
    git_changes,
    git_info,
    git_snapshot,
    split_status,
    svn_info,
    svn_revision,
    svn_status,
)


def changes_payload(ws):
    """工作副本的变更清单：Git 附带索引与工作区分组，SVN 按原样给。"""
    if ws.get("vcs") == "git":
        # 分组直接用这次 git status 的结果，不再跑第二遍。
        data = git_changes(ws["root"])
        data["status"] = split_status(data["files"])
        return data
    info = svn_info(ws["root"])
    _out, files, truncated = svn_status(ws["root"])
    return {"info": info, "files": files, "truncated": truncated}


def changes_report(ws):
    """工作副本的指纹、变更数与当前版本；指纹变了才提醒变更页，版本变了说明外面提交或更新过。"""
    # 普通目录没有版本控制可查：按目录项的名字、大小与修改时间做指纹。
    if ws.get("vcs") == "none":
        signature, count = tree_signature(ws["root"])
        return signature, count, None
    if ws.get("vcs") == "git":
        snapshot = git_snapshot(ws["root"])
        if snapshot is None:
            return None, 0, None
        signature, count, head = snapshot
        return signature, count, head or ""
    try:
        out, files, _truncated = svn_status(ws["root"])
    except ApiError:
        return None, 0, None
    return hashlib.sha1(out).hexdigest(), len(files), svn_revision(ws["root"])


def detect_vcs(root):
    """认工作副本：先按 SVN 看，不是再看 Git；都不是就当普通目录收下，只给浏览目录。"""
    if shutil.which("svn"):
        try:
            return "svn", svn_info(root)
        except ApiError:
            pass
    if shutil.which("git"):
        try:
            return "git", git_info(root)
        except ApiError:
            pass
    return "none", {"url": ""}


def workspace_paths(ws):
    """查文件内容用的根：Git 的路径相对仓库根，SVN 相对登记目录。"""
    if ws.get("vcs") == "git":
        return git_info(ws["root"])["top"]
    return ws["root"]

