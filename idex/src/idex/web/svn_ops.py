# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\svn_ops.py
# @Description: SVN 写操作的命令拼装：更新、提交、放弃改动、改名与删除。

import os

from web import ApiError
from jobs import OPERATION_TIMEOUT
from server_common import inside, safe_rel
from vcs_cli import svn

from svn_query import (
    parse_status,
    svn_add_args,
    svn_add_paths,
    svn_status_state,
    svn_unadd_args,
    svn_unadd_paths,
)
from vcs_common import COMMIT_MESSAGE_MAX, clean_paths, remove_local


def svn_op(root, args, label):
    """跑一条会动工作副本或远端的 svn 命令，输出原样带回页面。"""
    rc, out, err = svn(args, cwd=root, timeout=OPERATION_TIMEOUT)
    text = "\n".join(
        part.strip()
        for part in (out.decode("utf-8", "replace"), err)
        if part.strip()
    )
    return {
        "ok": rc == 0,
        "command": "svn --non-interactive " + " ".join(args),
        "output": text,
        "error": "" if rc == 0 else (err.splitlines()[-1] if err else "svn %s 失败，退出码 %d" % (label, rc)),
    }


def svn_update_args():
    return ["update", "--accept", "postpone"]


def svn_update(root):
    """更新工作副本；冲突照默认的 postpone 留着，不替用户取舍。"""
    return svn_op(root, svn_update_args(), "update")


def svn_commit_args(root, message, paths):
    """校验提交参数并给出 svn 子命令；冲突或未纳管的路径先挡住。"""
    message = (message or "").strip()
    if not message:
        raise ApiError(400, "提交说明不能为空")
    if len(message) > COMMIT_MESSAGE_MAX:
        raise ApiError(400, "提交说明太长，最多 %d 字" % COMMIT_MESSAGE_MAX)
    if not isinstance(paths, list) or not paths:
        raise ApiError(400, "没有选中要提交的路径")
    clean = []
    for rel in paths:
        rel = safe_rel(str(rel))
        if not inside(root, os.path.join(root, rel)):
            raise ApiError(400, "路径要在工作副本里：%s" % rel)
        clean.append(rel)
    # 冲突与未纳管的路径先挡住，让页面给出明确原因，而不是一串 svn 报错。
    rc, out, err = svn(["status", "--xml"], cwd=root)
    if rc != 0:
        raise ApiError(500, err or "svn status 失败")
    state = {item["path"]: item["item"] for item in parse_status(out)}
    blocked = []
    for rel in clean:
        item = state.get(rel)
        if item == "conflicted":
            blocked.append("%s（有冲突）" % rel)
        elif item == "unversioned":
            blocked.append("%s（未纳入版本控制）" % rel)
        elif item == "missing":
            blocked.append("%s（本地缺失，先 svn delete）" % rel)
    if blocked:
        raise ApiError(400, "这些路径不能提交：%s" % "、".join(blocked))
    return ["commit", "-m", message, "--", *clean]


def svn_commit(root, message, paths):
    return svn_op(root, svn_commit_args(root, message, paths), "commit")


def svn_discard(root, paths):
    """把选中的路径还原成版本库里的样子；未纳管的直接删掉。"""
    state = svn_status_state(root)
    revert = []
    for rel in paths:
        item = state.get(rel)
        if item is None:
            continue
        if item == "unversioned":
            remove_local(root, rel)
        else:
            revert.append(rel)
    if revert:
        rc, _, err = svn(["revert", "--depth", "infinity", "--", *revert], cwd=root)
        if rc != 0:
            raise ApiError(400, err or "svn revert 失败")


def svn_add(root, paths):
    """把未纳管的路径纳入版本控制。"""
    clean = clean_paths(root, paths)
    state = svn_status_state(root)
    rc, _, err = svn(svn_add_args(root, svn_add_paths(state, clean)), cwd=root)
    if rc != 0:
        raise ApiError(400, err or "svn add 失败")


def svn_unadd(root, paths):
    """撤掉一次纳入：svn revert 让路径回到未纳管。"""
    clean = clean_paths(root, paths)
    state = svn_status_state(root)
    rc, _, err = svn(svn_unadd_args(root, svn_unadd_paths(state, clean)), cwd=root)
    if rc != 0:
        raise ApiError(400, err or "svn revert 失败")


def svn_tracks(root, rel):
    rc, _, _ = svn(["info", "--", rel], cwd=root)
    return rc == 0


def svn_move(root, src_rel, dest_rel):
    """已纳管的移动走 svn mv；未纳管的交给调用方直接动磁盘。"""
    if not svn_tracks(root, src_rel):
        return False
    rc, _, err = svn(["mv", "--", src_rel, dest_rel], cwd=root)
    if rc != 0:
        raise ApiError(400, err or "svn mv 失败")
    return True


def svn_remove(root, rel):
    """已纳管的删除走 svn rm；未纳管的交给调用方直接删磁盘。"""
    if not svn_tracks(root, rel):
        return False
    rc, _, err = svn(["rm", "--force", "--", rel], cwd=root)
    if rc != 0:
        raise ApiError(400, err or "svn rm 失败")
    return True
