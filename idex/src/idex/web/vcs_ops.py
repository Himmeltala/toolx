# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\vcs_ops.py
# @Description: 版本控制写操作的统一入口：按工作副本的类型分给 git_ops 或 svn_ops。

import os
import shlex

from web import ApiError

from git_ops import (
    git_checkout_args,
    git_commit_commands,
    git_move,
    git_op_env,
    git_pull_args,
    git_push_args,
    git_remove,
    git_tracked_files,
)
from svn_ops import svn_commit_args, svn_move, svn_remove, svn_update_args


def operation_plan(ws, body):
    """把页面发来的操作变成一串可执行命令，参数与超时都在这里定。"""
    action = str(body.get("action", "")).strip()
    if ws.get("vcs") == "git":
        if action == "pull":
            commands = [
                ["git", "--no-pager", *git_pull_args(ws["root"], str(body.get("mode", "ff")))]
            ]
        elif action == "push":
            commands = [
                ["git", "--no-pager", *git_push_args(ws["root"], bool(body.get("set_upstream")))]
            ]
        elif action == "checkout":
            commands = [["git", "--no-pager", *git_checkout_args(ws["root"], body)]]
        elif action == "commit":
            commands = git_commit_commands(
                ws["root"],
                str(body.get("message", "")),
                bool(body.get("stage_all")),
            )
        else:
            raise ApiError(400, "Git 工作区不支持这个操作：%s" % action)
        env = git_op_env()
    else:
        if action == "update":
            commands = [["svn", "--non-interactive", *svn_update_args()]]
        elif action == "commit":
            commands = [
                [
                    "svn",
                    "--non-interactive",
                    *svn_commit_args(
                        ws["root"],
                        str(body.get("message", "")),
                        body.get("paths") or [],
                    ),
                ]
            ]
        else:
            raise ApiError(400, "SVN 工作区不支持这个操作：%s" % action)
        env = dict(os.environ)
    return {
        "action": action,
        "commands": commands,
        "cwd": ws["root"],
        "env": env,
        "command": " && ".join(shlex.join(argv) for argv in commands),
    }


def tracked_files(root, vcs):
    """工作区的文件清单：Git 走索引；其它版本库返回 None，由调用方遍历目录。"""
    if vcs == "git":
        return git_tracked_files(root)
    return None


def vcs_move(root, vcs, src_rel, dest_rel):
    """已纳管的移动交给版本控制；返回是否处理，未纳管的由调用方直接动磁盘。"""
    if vcs == "git":
        return git_move(root, src_rel, dest_rel)
    if vcs == "svn":
        return svn_move(root, src_rel, dest_rel)
    return False


def vcs_remove(root, vcs, rel):
    """已纳管的删除交给版本控制；返回是否处理，未纳管的由调用方直接删磁盘。"""
    if vcs == "git":
        return git_remove(root, rel)
    if vcs == "svn":
        return svn_remove(root, rel)
    return False
