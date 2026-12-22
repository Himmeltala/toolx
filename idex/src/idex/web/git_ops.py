# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\git_ops.py
# @Description: Git 写操作的命令拼装：拉取、推送、切分支、提交、放弃改动、改名与删除。

import subprocess

from web import ApiError
from jobs import OPERATION_TIMEOUT
from vcs_cli import git

from git_query import (
    git_branch,
    git_head,
    git_op_env,
    git_prefix,
    git_ref_exists,
    git_remotes,
    git_stage_args,
    git_unstage_args,
    strip_prefix,
    git_upstream,
    parse_git_status,
)
from vcs_common import COMMIT_MESSAGE_MAX, remove_local


def git_op(root, args, label):
    """跑一条会动工作区或远端的 git 命令，输出原样带回页面；非零退出不抛接口错误，冲突与认证失败要完整可见，成功与否看 ok。"""
    try:
        cp = subprocess.run(
            ["git", "--no-pager", *args],
            cwd=root,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=OPERATION_TIMEOUT,
            env=git_op_env(),
        )
    except subprocess.TimeoutExpired:
        raise ApiError(504, "git %s 超过 %d 秒没跑完" % (label, OPERATION_TIMEOUT))
    except OSError as exc:
        raise ApiError(500, "跑不起 git：%s" % exc)
    out = cp.stdout.decode("utf-8", "replace")
    err = cp.stderr.decode("utf-8", "replace")
    text = "\n".join(part.strip() for part in (out, err) if part.strip())
    tail = err.strip().splitlines()[-1] if err.strip() else ""
    return {
        "ok": cp.returncode == 0,
        "command": "git " + " ".join(args),
        "output": text,
        "error": "" if cp.returncode == 0 else (tail or "git %s 失败，退出码 %d" % (label, cp.returncode)),
    }


def git_pull_args(root, mode="ff"):
    """拉取当前分支的远端跟踪分支；默认只快进，不擅自合并或变基。"""
    upstream = git_upstream(root)
    if not upstream:
        raise ApiError(400, "当前分支没有远端跟踪分支，先在终端里设一次再拉取")
    if mode == "ff":
        return ["pull", "--ff-only"]
    if mode == "merge":
        return ["pull", "--no-rebase", "--no-edit"]
    if mode == "rebase":
        return ["pull", "--rebase"]
    raise ApiError(400, "拉取方式不对：%s" % mode)


def git_pull(root, mode="ff"):
    return git_op(root, git_pull_args(root, mode), "pull")


def git_push_args(root, set_upstream=False):
    """把当前分支推到它的远端跟踪分支；没有上游时可以一并设置。不强制推送。"""
    branch = git_branch(root)
    if not branch or branch == "HEAD":
        raise ApiError(400, "当前是游离 HEAD，先切到一个分支再推送")
    if git_upstream(root):
        return ["push"]
    if not set_upstream:
        raise ApiError(400, "当前分支没有远端跟踪分支，勾选设置上游后再推送")
    remotes = git_remotes(root)
    if "origin" in remotes:
        remote = "origin"
    elif len(remotes) == 1:
        remote = remotes[0]
    else:
        raise ApiError(400, "没有可用的远端，先在终端里配一个 remote")
    return ["push", "-u", remote, branch]


def git_push(root, set_upstream=False):
    return git_op(root, git_push_args(root, set_upstream), "push")


def git_local_name_of(root, ref):
    """远端跟踪分支全名对应的本地分支名：origin/feature/x 对应 feature/x；不是远端跟踪分支返回空串。"""
    if "/" not in ref:
        return ""
    rc, _, _ = git(["rev-parse", "--verify", "--quiet", "refs/remotes/" + ref], cwd=root)
    return ref.split("/", 1)[1] if rc == 0 else ""


def git_switch_blockers(root, target):
    """切到 target 会被 git 挡下来的路径：工作区有未提交改动，target 上这个路径的内容又和 HEAD 不同。"""
    if not git_head(root)[0]:
        return []
    rc, out, _ = git(["status", "--porcelain", "-z", "-uall", "--", "."], cwd=root)
    if rc != 0:
        return []
    files, _ = parse_git_status(out, git_prefix(root))
    # 合并、变基还没走完时，git 自己会说清楚卡在哪，这里不抢着把话改成「改动会被覆盖」。
    if any(item["item"] == "conflicted" for item in files):
        return []
    dirty = {item["path"] for item in files}
    if not dirty:
        return []
    # HEAD 到 target 的差异连 target 上新增的路径一起给出，未纳管文件撞上同名文件也算在内。
    rc, out, _ = git(["diff", "--name-only", "-z", "HEAD", target], cwd=root)
    if rc != 0:
        return []
    # 两条命令给的都是仓库根相对的路径，统一换成工作区相对的再比。
    prefix = git_prefix(root)
    changed = {
        strip_prefix(item, prefix)
        for item in out.decode("utf-8", "replace").split("\0")
        if item
    }
    return sorted(dirty & changed)


def git_switch_guard(root, branch, target):
    """切过去会覆盖未提交改动就先报错，把路径列清楚；没这个问题返回 None。"""
    blocked = git_switch_blockers(root, target)
    if not blocked:
        return
    shown = "、".join(blocked[:10])
    if len(blocked) > 10:
        shown += " 等"
    raise ApiError(
        409,
        "切到 %s 会覆盖 %d 个有未提交改动的文件：%s。先提交或放弃这些改动，要留着就用 git stash 暂存后再切。"
        % (branch, len(blocked), shown),
    )


def git_checkout_args(root, body):
    """切分支参数：本地分支直接切，远端分支建跟踪分支，新建分支从当前提交起；会被覆盖的改动先挡住，其余交给 git 判。"""
    branch = str(body.get("branch", "")).strip()
    if not branch:
        raise ApiError(400, "没给分支名")
    if branch.startswith("-"):
        raise ApiError(400, "分支名不合法：%s" % branch)
    # 名字再交给 git 校验，规则与终端里 git branch 一致。
    rc, _, _ = git(["check-ref-format", "--branch", branch], cwd=root)
    if rc != 0:
        raise ApiError(400, "分支名不合法：%s" % branch)
    start = str(body.get("start_point", "")).strip()
    if start or body.get("create"):
        if start:
            if not git_ref_exists(root, start):
                raise ApiError(400, "没有这个分支：%s" % start)
            # 远端跟踪分支的全名不能当本地分支名：origin/feature/x 要建成 feature/x，
            # 不然多出一条 refs/heads/origin/feature/x，分支列表跟着乱。
            if branch == start:
                local = git_local_name_of(root, start)
                if local:
                    branch = local
            git_switch_guard(root, branch, start)
            return ["switch", "--track", "-c", branch, start]
        if not git_head(root)[0]:
            raise ApiError(400, "仓库还没有提交，先切到一个已有分支或做一次提交")
        # 从当前提交起建新分支，工作区的文件一个都不换，不会被改动挡住。
        return ["switch", "-c", branch]
    if not git_ref_exists(root, "refs/heads/" + branch):
        raise ApiError(404, "没有这个本地分支：%s" % branch)
    git_switch_guard(root, branch, "refs/heads/" + branch)
    return ["switch", branch]


def git_commit_commands(root, message, stage_all=False):
    """只提交索引里的暂存内容；页面勾选即暂存，提交不再接受路径，stage_all 时先 git add -A，有冲突一律拒绝。"""
    message = (message or "").strip()
    if not message:
        raise ApiError(400, "提交说明不能为空")
    if len(message) > COMMIT_MESSAGE_MAX:
        raise ApiError(400, "提交说明太长，最多 %d 字" % COMMIT_MESSAGE_MAX)
    rc, out, err = git(["status", "--porcelain", "-z", "-uall", "--", "."], cwd=root)
    if rc != 0:
        raise ApiError(500, err or "git status 失败")
    files, _ = parse_git_status(out, git_prefix(root))
    conflicts = [item["path"] for item in files if item["item"] == "conflicted"]
    if conflicts:
        raise ApiError(400, "这些路径还有冲突，先解决再提交：%s" % "、".join(conflicts[:10]))
    commands = []
    if stage_all:
        commands.append(["git", "--no-pager", "add", "-A", "--", "."])
    else:
        rc, out, err = git(["diff", "--cached", "--name-only", "-z"], cwd=root)
        if rc != 0:
            raise ApiError(500, err or "git diff --cached 失败")
        staged = [item for item in out.decode("utf-8", "replace").split("\0") if item]
        if not staged:
            raise ApiError(400, "索引里没有暂存内容")
    commands.append(["git", "--no-pager", "commit", "-m", message])
    return commands


def git_discard(root, paths):
    """把选中的路径还原成 HEAD：索引与工作区的改动一起丢，未纳管的直接删掉。"""
    rc, out, err = git(["status", "--porcelain", "-z", "-uall", "--", *paths], cwd=root)
    if rc != 0:
        raise ApiError(400, err or "git status 失败")
    files, _ = parse_git_status(out, git_prefix(root))
    entries = {entry["path"]: entry for entry in files}
    pending = [entries[rel] for rel in paths if rel in entries]
    for entry in pending:
        if entry["item"] == "conflicted":
            raise ApiError(409, "有冲突的路径不能直接放弃：%s" % entry["path"])
    has_head, _ = git_head(root)
    for entry in pending:
        rel = entry["path"]
        orig = entry.get("orig", "")
        if entry["item"] == "unversioned":
            remove_local(root, rel)
            continue
        if entry["item"] == "added":
            # 新加的文件撤出索引后工作区里就多出一个未纳管文件，放弃得连它一起删。
            rc, _, err = git(["rm", "-f", "--cached", "--", rel], cwd=root)
            if rc != 0:
                raise ApiError(400, err or "git rm 失败")
            remove_local(root, rel)
            continue
        if orig:
            # 改名、复制：索引还原到 HEAD，再把原路径还原出来、删掉新路径。
            rc, _, err = git(["reset", "-q", "HEAD", "--", rel, orig], cwd=root)
            if rc != 0:
                raise ApiError(400, err or "git reset 失败")
            git(["checkout", "HEAD", "--", orig], cwd=root)
            remove_local(root, rel)
            continue
        if has_head:
            rc, _, err = git(["restore", "--staged", "--worktree", "--", rel], cwd=root)
        else:
            rc, _, err = git(["rm", "-r", "--cached", "--", rel], cwd=root)
        if rc != 0:
            raise ApiError(400, err or "git restore 失败")


def git_stage(root, paths):
    """把选中的路径放进索引。"""
    rc, _, err = git(git_stage_args(root, paths), cwd=root)
    if rc != 0:
        raise ApiError(400, err or "git add 失败")


def git_unstage(root, paths):
    """把选中的路径撤出索引，工作区内容不动。"""
    rc, _, err = git(git_unstage_args(root, paths), cwd=root)
    if rc != 0:
        raise ApiError(400, err or "git restore 失败")


def git_restore_hunk(root, patch):
    """把一段反向补丁应用到工作区：还原单块改动。"""
    rc, _, err = git(["apply", "-R", "--whitespace=nowarn", "-"], cwd=root, data=patch)
    if rc != 0:
        raise ApiError(400, err or "git apply 失败")


def git_tracks(root, rel):
    """Git 认得这个路径下的文件就算纳管；目录只要里面有已跟踪的文件也算。"""
    rc, out, _ = git(["ls-files", "-z", "--", ":(literal)" + rel], cwd=root)
    return rc == 0 and bool(out.strip(b"\0"))


def git_tracked_files(root):
    """Git 工作区的文件清单：索引里的加未忽略的未跟踪文件。"""
    rc, out, _ = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=root)
    if rc != 0:
        return None
    return [item for item in out.decode("utf-8", "replace").split("\0") if item]


def git_move(root, src_rel, dest_rel):
    """已纳管的移动走 git mv；未纳管的交给调用方直接动磁盘。"""
    if not git_tracks(root, src_rel):
        return False
    rc, _, err = git(["mv", "--", src_rel, dest_rel], cwd=root)
    if rc != 0:
        raise ApiError(400, err or "git mv 失败")
    return True


def git_remove(root, rel):
    """已纳管的删除走 git rm；未纳管的交给调用方直接删磁盘。"""
    if not git_tracks(root, rel):
        return False
    rc, _, err = git(["rm", "-r", "-f", "--", rel], cwd=root)
    if rc != 0:
        raise ApiError(400, err or "git rm 失败")
    return True
