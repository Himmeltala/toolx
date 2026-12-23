# @Author: Himmeltala
# @Date: 2026-12-20 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-23 22:45:00
# @FilePath: \lib\exts\idex\workspace-watch-ext\backend\workspace_checks.py
# @Description: 检查 Git 与 SVN 工作副本的未提交改动与未推送提交，应用忽略规则。

import os
import subprocess
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor


TIMEOUT = 15
MAX_WORKERS = 4
MAX_UNVERSIONED = 200
SVN_SKIP_DIRS = {".svn", ".git", ".hg", "node_modules", "__pycache__", "dist", "build"}
COUNT_KEYS = ("added", "modified", "deleted", "renamed", "conflicted", "unversioned")


class CheckError(Exception):
    pass


class MissingError(CheckError):
    pass


def _empty_counts():
    return {key: 0 for key in COUNT_KEYS}


def _decode(raw):
    return raw.decode("utf-8", "replace")


def _git_env():
    env = dict(os.environ)
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GIT_OPTIONAL_LOCKS"] = "0"
    return env


def _run_git(root, args):
    try:
        return subprocess.run(
            ["git", *args],
            cwd=root,
            capture_output=True,
            timeout=TIMEOUT,
            env=_git_env(),
        )
    except FileNotFoundError:
        raise CheckError("找不到 git 命令")
    except subprocess.TimeoutExpired:
        raise CheckError("git 命令超时")
    except OSError as exc:
        raise CheckError("git 跑不起来：%s" % exc)


def _run_svn(root, args):
    try:
        return subprocess.run(
            ["svn", "--non-interactive", *args],
            cwd=root,
            capture_output=True,
            timeout=TIMEOUT,
        )
    except FileNotFoundError:
        raise CheckError("找不到 svn 命令")
    except subprocess.TimeoutExpired:
        raise CheckError("svn 命令超时")
    except OSError as exc:
        raise CheckError("svn 跑不起来：%s" % exc)


def _git_text(root, args):
    result = _run_git(root, args)
    return _decode(result.stdout).strip() if result.returncode == 0 else ""


def _count_of(root, args):
    result = _run_git(root, args)
    if result.returncode != 0:
        return 0
    text = _decode(result.stdout).strip()
    try:
        return max(0, int(text.split()[0]))
    except (ValueError, IndexError):
        return 0


def _strip_prefix(path, prefix):
    text = str(path or "").replace("\\", "/")
    if prefix and text.startswith(prefix):
        return text[len(prefix):]
    return text


def _git_kind(code):
    first = code[0]
    both = code
    if "U" in both or both in ("AA", "DD"):
        return "conflicted"
    if first == "?":
        return "unversioned"
    if "R" in both:
        return "renamed"
    if "C" in both:
        return "added"
    if "D" in both:
        return "deleted"
    if "A" in both:
        return "added"
    return "modified"


def _git_branch(root):
    result = _run_git(root, ["rev-parse", "--abbrev-ref", "HEAD"])
    return _decode(result.stdout).strip() if result.returncode == 0 else ""


def _git_unpushed(root, branch):
    if not branch or branch == "HEAD":
        return "", 0
    upstream = _git_text(root, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"])
    if upstream:
        return upstream, _count_of(root, ["rev-list", "--count", "@{upstream}..HEAD"])
    if not _git_text(root, ["remote"]):
        return "", 0
    if not _git_text(root, ["for-each-ref", "--format=%(refname)", "refs/remotes"]):
        return "", 0
    return "", _count_of(root, ["rev-list", "--count", "HEAD", "--not", "--remotes"])


def _git_changes(root, rules):
    prefix = _git_text(root, ["rev-parse", "--show-prefix"])
    result = _run_git(root, ["status", "--porcelain=v1", "-z", "-uall", "--", "."])
    if result.returncode != 0:
        message = _decode(result.stderr).strip()
        raise CheckError(message or "git status 失败")
    fields = _decode(result.stdout).split("\0")
    counts = _empty_counts()
    truncated = False
    untracked = 0
    index = 0
    while index < len(fields):
        raw = fields[index]
        index += 1
        if len(raw) < 4:
            continue
        code = raw[:2]
        path = _strip_prefix(raw[3:], prefix)
        if code[0] in "RC" and index < len(fields):
            index += 1
        if not path:
            continue
        kind = _git_kind(code)
        if rules.ignored(path, False):
            continue
        if kind == "unversioned":
            untracked += 1
            if untracked > MAX_UNVERSIONED:
                truncated = True
                continue
        counts[kind] += 1
    return counts, truncated


def _svn_kind(item):
    mapping = {
        "added": "added",
        "replaced": "modified",
        "deleted": "deleted",
        "missing": "deleted",
        "conflicted": "conflicted",
        "unversioned": "unversioned",
    }
    return mapping.get(item, "modified")


def _relative(root, path):
    return os.path.relpath(path, root).replace(os.sep, "/")


def _svn_entry_path(root, raw):
    path = str(raw or "").replace("\\", "/")
    if os.path.isabs(path):
        try:
            path = _relative(root, path)
        except ValueError:
            return ""
    while path.startswith("./"):
        path = path[2:]
    return path.strip("/")


def _walk_unversioned(root, rel, rules, limit):
    if limit <= 0:
        return [], True
    base = os.path.join(root, rel)
    found = []
    for dirpath, dirnames, filenames in os.walk(base):
        kept = []
        for name in sorted(dirnames):
            if name in SVN_SKIP_DIRS:
                continue
            child = _relative(root, os.path.join(dirpath, name))
            if rules.ignored(child, True):
                continue
            kept.append(name)
        dirnames[:] = kept
        for name in sorted(filenames):
            path = os.path.join(dirpath, name)
            child = _relative(root, path)
            if rules.ignored(child, False):
                continue
            if len(found) >= limit:
                return found, True
            found.append(child)
    return found, False


def _svn_changes(root, rules):
    result = _run_svn(root, ["status", "--xml"])
    if result.returncode != 0:
        message = _decode(result.stderr).strip()
        raise CheckError(message or "svn status 失败")
    try:
        document = ET.fromstring(result.stdout)
    except ET.ParseError as exc:
        raise CheckError("svn status 的 XML 读不懂：%s" % exc)
    counts = _empty_counts()
    truncated = False
    untracked = 0

    def add(kind):
        nonlocal truncated, untracked
        if kind == "unversioned":
            if untracked >= MAX_UNVERSIONED:
                truncated = True
                return
            untracked += 1
        counts[kind] += 1

    for entry in document.iter("entry"):
        status = entry.find("wc-status")
        if status is None:
            continue
        item = status.get("item", "normal")
        props = status.get("props", "none")
        if item == "normal" and props != "modified":
            continue
        rel = _svn_entry_path(root, entry.get("path", ""))
        if not rel:
            continue
        target = os.path.join(root, rel)
        is_dir = os.path.isdir(target) and not os.path.islink(target)
        if item == "unversioned":
            if is_dir:
                if rules.ignored(rel, True):
                    continue
                files, more = _walk_unversioned(root, rel, rules, MAX_UNVERSIONED - untracked)
                if files:
                    for _ in files:
                        add("unversioned")
                elif not rules.ignored(rel, True):
                    add("unversioned")
                if more:
                    truncated = True
            elif not rules.ignored(rel, False):
                add("unversioned")
            continue
        if rules.ignored(rel, is_dir):
            continue
        counts[_svn_kind(item)] += 1
    return counts, truncated


def _inspect(ws, rules):
    root = str(ws.get("root") or "")
    vcs = ws.get("vcs")
    if vcs not in ("git", "svn"):
        return None
    name = ws.get("alias") or (os.path.basename(os.path.normpath(root)) if root else "") or root
    if not root or not os.path.isdir(root):
        raise MissingError("目录不存在：%s" % root)
    if vcs == "git":
        branch = _git_branch(root)
        upstream, unpushed = _git_unpushed(root, branch)
        counts, truncated = _git_changes(root, rules)
    else:
        branch, upstream, unpushed = "", "", 0
        counts, truncated = _svn_changes(root, rules)
    uncommitted = sum(counts.values())
    if not uncommitted and not unpushed:
        return None
    return {
        "id": str(ws.get("id") or ""),
        "root": root,
        "alias": ws.get("alias") or "",
        "name": name,
        "vcs": vcs,
        "branch": branch,
        "upstream": upstream,
        "uncommitted": uncommitted,
        "unpushed": unpushed,
        "counts": counts,
        "truncated": truncated,
    }


def _check_one(ws, rules):
    missing = False
    try:
        return _inspect(ws, rules), None
    except MissingError as exc:
        missing = True
        message = str(exc)
    except CheckError as exc:
        message = str(exc)
    except Exception as exc:
        message = str(exc) or exc.__class__.__name__
    root = str(ws.get("root") or "")
    return None, {
        "id": str(ws.get("id") or ""),
        "root": root,
        "alias": ws.get("alias") or "",
        "name": ws.get("alias") or os.path.basename(os.path.normpath(root)) or root,
        "error": message,
        "missing": missing,
    }


def check_workspaces(workspaces, rules):
    targets = [ws for ws in (workspaces or []) if isinstance(ws, dict) and ws.get("vcs") in ("git", "svn")]
    items = []
    errors = []
    if targets:
        workers = min(MAX_WORKERS, len(targets))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(lambda ws: _check_one(ws, rules), targets))
        for item, error in results:
            if item is not None:
                items.append(item)
            if error is not None:
                errors.append(error)
    return {
        "checkedAt": int(time.time() * 1000),
        "items": items,
        "errors": errors,
    }
