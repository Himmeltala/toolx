# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-24 05:30:00
# @FilePath: \idex\src\idex\web\browse_fs.py
# @Description: 浏览目录的读写：列目录、取文件、保存，以及新建、改名、删除。

import grp
import os
import pwd
import shutil
import stat
import subprocess
import threading
import time
from pathlib import Path

from web import ApiError
from fileio import PreviewError, read_text_preview, write_stream_atomic, write_text_preserve_newlines

from search import ignored_path
from server_common import MAX_FILE, inside, safe_rel
from vcs_ops import tracked_files, vcs_move, vcs_remove

# 一层最多列这么多条，再多就分页看。
BROWSE_MAX = 500
# 快速打开的文件清单上限。
FILES_MAX = 20000


def browse_rel(rel):
    """浏览接口的路径：空串表示登记的目录本身，其余按工作副本内相对路径校验。"""
    rel = (rel or "").strip()
    if not rel:
        return ""
    return safe_rel(rel)


def browse_list(root, rel):
    """列一层目录，目录在前、文件在后；先收名字排序，只给真正显示的那段取大小，大目录不必逐个 stat。"""
    rel = browse_rel(rel).rstrip("/")
    target = os.path.join(root, rel) if rel else root
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if not os.path.isdir(target):
        raise ApiError(404, "目录不存在：%s" % (rel or "根目录"))
    entries = []
    try:
        with os.scandir(target) as it:
            for entry in it:
                try:
                    is_dir = entry.is_dir(follow_symlinks=True)
                except OSError:
                    is_dir = False
                entries.append(
                    {
                        "name": entry.name,
                        "path": (rel + "/" + entry.name) if rel else entry.name,
                        "type": "dir" if is_dir else "file",
                    }
                )
    except OSError as exc:
        raise ApiError(403, "读不了目录：%s" % exc)
    entries.sort(key=lambda e: (e["type"] != "dir", e["name"].lower()))
    truncated = len(entries) > BROWSE_MAX
    shown = entries[:BROWSE_MAX]
    for item in shown:
        if item["type"] == "file":
            try:
                item["size"] = os.stat(os.path.join(target, item["name"]), follow_symlinks=True).st_size
            except OSError:
                item["size"] = 0
    return {"path": rel, "entries": shown, "truncated": truncated}


# 快速打开的文件清单缓存：同一工作区连续用不必每次全量扫。
FILES_CACHE_TTL = 30
FILES_CACHE_MAX = 32
_FILES_CACHE = {}
_FILES_LOCK = threading.Lock()


def browse_files(root, ignore=(), vcs="none"):
    """快速打开用的文件清单：跳过 ignore 目录，按路径排序，到上限就停；Git 工作区用 git ls-files，结果缓存一小段时间。"""
    skip = {str(name) for name in ignore if name}
    key = (root, tuple(sorted(skip)), vcs)
    now = time.time()
    with _FILES_LOCK:
        hit = _FILES_CACHE.get(key)
        if hit is not None and now - hit[0] < FILES_CACHE_TTL:
            return hit[1]
    result = None
    real_root = os.path.realpath(root)
    if vcs == "git":
        files = tracked_files(root, vcs)
        if files is not None:
            files = sorted(item for item in files if not ignored_path(item, skip))
            result = (files[:FILES_MAX], len(files) > FILES_MAX)
    if result is None:
        out = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = sorted(name for name in dirnames if name not in skip)
            for name in sorted(filenames):
                path = os.path.join(dirpath, name)
                if os.path.islink(path) and not os.path.realpath(path).startswith(real_root + os.sep):
                    continue
                out.append(os.path.relpath(path, root).replace(os.sep, "/"))
                if len(out) >= FILES_MAX:
                    result = (out, True)
                    break
            if result is not None:
                break
        if result is None:
            result = (out, False)
    with _FILES_LOCK:
        if len(_FILES_CACHE) >= FILES_CACHE_MAX:
            oldest = min(_FILES_CACHE, key=lambda item: _FILES_CACHE[item][0])
            _FILES_CACHE.pop(oldest, None)
        _FILES_CACHE[key] = (now, result)
    return result


def browse_file(root, rel, max_bytes=MAX_FILE):
    """读工作副本里的一个文件，大小、编码与二进制的限制跟未纳管文件预览一致。"""
    rel = browse_rel(rel)
    if not rel:
        raise ApiError(400, "没给文件路径")
    return read_unversioned(root, rel, max_bytes)


def browse_file_info(root, rel, max_bytes=MAX_FILE):
    """读文件内容并带上修改时间、大小与换行风格，页面据此判断磁盘上那份换没换。"""
    rel = browse_rel(rel)
    text = browse_file(root, rel, max_bytes)
    info = os.stat(os.path.join(root, rel))
    return {
        "text": text,
        "size": info.st_size,
        "mtime_ns": info.st_mtime_ns,
        # 编辑器内部统一按 \n 处理，原始风格留一份给状态栏。
        "newline": "CRLF" if "\r\n" in text else "LF",
    }


def read_unversioned(root, rel, max_bytes=MAX_FILE):
    """未纳入版本控制的文件没有差异，读内容当整份新增显示。"""
    target = os.path.join(root, rel)
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if os.path.isdir(target):
        raise ApiError(400, "这是目录，里面没有可直接预览的文件")
    if not os.path.isfile(target):
        raise ApiError(404, "文件不存在：%s" % rel)
    try:
        return read_text_preview(target, max_bytes)
    except PreviewError as exc:
        if exc.kind == "too_large":
            raise ApiError(413, "文件有 %d 字节，超过预览上限 %d" % (exc.size, exc.max_bytes))
        if exc.kind == "binary":
            raise ApiError(415, "这是二进制文件，看不了内容")
        raise ApiError(415, "这个文件的编码不是 UTF-8，看不了内容")


def save_file(root, rel, text):
    """把浏览目录里改过的文件按 UTF-8 写回，换行风格跟原来保持一致。"""
    rel = browse_rel(rel)
    if not rel:
        raise ApiError(400, "没给文件路径")
    target = os.path.join(root, rel)
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if os.path.isdir(target):
        raise ApiError(400, "这是目录，不能按文件保存")
    if not os.path.isfile(target):
        raise ApiError(404, "文件不存在：%s" % rel)
    try:
        old = Path(target).read_bytes()
    except OSError as exc:
        raise ApiError(403, "读不了这个文件：%s" % exc)
    # 只覆盖能被预览的文本，二进制与别的编码不碰。
    if b"\x00" in old:
        raise ApiError(415, "这是二进制文件，不能按文本保存")
    try:
        old.decode("utf-8")
    except UnicodeDecodeError:
        raise ApiError(415, "这个文件的编码不是 UTF-8，不能按文本保存")
    try:
        size = write_text_preserve_newlines(target, text, old=old)
    except OSError as exc:
        raise ApiError(403, "写不了这个文件：%s" % exc)
    return {"path": rel, "size": size}


def entry_name(name):
    """新建与改名只认单个名字：不能带路径分隔符，不能是 . 或 ..。"""
    name = (name or "").strip()
    if not name:
        raise ApiError(400, "没给名字")
    if name in (".", "..") or "/" in name or "\\" in name or "\x00" in name:
        raise ApiError(400, "名字里不能带路径分隔符：%s" % name)
    return name


def join_rel(parent, name):
    return "%s/%s" % (parent, name) if parent else name


def browse_parent(root, rel, mkdirs=False):
    """取一个要在里面新建东西的目录，空串表示登记的目录本身。

    mkdirs 为真时缺的层级顺手补建：从资源管理器拖一整个目录进来，
    里面的子目录在传第一个文件之前还不存在，逐个先建再传太啰嗦。
    """
    rel = browse_rel(rel).rstrip("/")
    target = os.path.join(root, rel) if rel else root
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if not os.path.isdir(target):
        if not mkdirs:
            raise ApiError(404, "目录不存在：%s" % (rel or "根目录"))
        try:
            os.makedirs(target, exist_ok=True)
        except OSError as exc:
            raise ApiError(403, "建不了目录：%s" % exc)
        # 建完还是目录才认：这里立着一份同名文件时，别把它当目录用。
        if not os.path.isdir(target):
            raise ApiError(409, "这里已经有同名的文件，当不了目录：%s" % rel)
    return rel, target


def browse_target(root, rel):
    """取一个要改名或删除的条目；不允许动登记的目录本身。"""
    rel = browse_rel(rel)
    if not rel:
        raise ApiError(400, "不能对工作副本的根目录做这个操作")
    target = os.path.join(root, rel)
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if not os.path.lexists(target):
        raise ApiError(404, "文件或目录不存在：%s" % rel)
    return rel, target


def entry_kind(target):
    return "dir" if os.path.isdir(target) else "file"


def make_entry(root, rel, name, kind, mkdirs=False):
    """在指定目录下新建目录或空文件；同名已存在时拒绝，不覆盖。

    mkdirs 为真时把 rel 里缺的上级一并补建，给"一次建出一条路径"用。
    """
    parent_rel, parent = browse_parent(root, rel, mkdirs=mkdirs)
    name = entry_name(name)
    target = os.path.join(parent, name)
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % join_rel(parent_rel, name))
    if os.path.lexists(target):
        raise ApiError(409, "已经有同名的文件或目录：%s" % name)
    try:
        if kind == "dir":
            os.mkdir(target)
        else:
            # x 模式带排他性：检查与创建之间被别人抢建也只会报错，不会覆盖。
            with open(target, "x", encoding="utf-8"):
                pass
    except FileExistsError:
        raise ApiError(409, "已经有同名的文件或目录：%s" % name)
    except OSError as exc:
        raise ApiError(403, "建不了：%s" % exc)
    return {"path": join_rel(parent_rel, name), "name": name, "type": kind}


# 上传按块从连接里读，边收边写，多大都不占内存；单个文件不设大小上限。
UPLOAD_CHUNK = 64 * 1024


def _owner_name(uid):
    try:
        return pwd.getpwuid(uid).pw_name
    except KeyError:
        return str(uid)


def _group_name(gid):
    try:
        return grp.getgrgid(gid).gr_name
    except KeyError:
        return str(gid)


def entry_stat(root, rel):
    """右键属性要的基础信息：类型、大小、修改时间、权限与所有者。"""
    rel = browse_rel(rel).rstrip("/") if rel else ""
    target = os.path.join(root, rel) if rel else root
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if not os.path.lexists(target):
        raise ApiError(404, "文件或目录不存在：%s" % (rel or "根目录"))
    info = os.lstat(target)
    if os.path.islink(target):
        kind = "link"
    elif os.path.isdir(target):
        kind = "dir"
    else:
        kind = "file"
    return {
        "path": rel,
        "name": os.path.basename(target) if rel else os.path.basename(os.path.abspath(root)),
        "abs": os.path.abspath(target),
        "type": kind,
        "size": None if kind == "dir" else info.st_size,
        "mtime": info.st_mtime,
        "mtime_ns": info.st_mtime_ns,
        "mode": "%04o" % stat.S_IMODE(info.st_mode),
        "mode_text": stat.filemode(info.st_mode),
        "owner": _owner_name(info.st_uid),
        "group": _group_name(info.st_gid),
        "link_target": os.readlink(target) if kind == "link" else "",
    }


def save_upload(root, rel, name, stream, length, overwrite=False, mkdirs=False):
    """先写同目录临时文件，收全了再原子改名；断网、取消、写盘失败都不会在目标位置留下半截文件。

    mkdirs 为真时目标目录缺几层就补几层：拖进来的目录在工作副本里还是空的。
    """
    # 先把名字看住再决定建不建目录：名字不合法时不该在工作副本里留下空目录。
    name = entry_name(name)
    parent_rel, parent = browse_parent(root, rel, mkdirs=mkdirs)
    target = os.path.join(parent, name)
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % join_rel(parent_rel, name))
    if os.path.isdir(target):
        raise ApiError(409, "这里是目录，不能覆盖：%s" % name)
    if os.path.lexists(target) and not overwrite:
        raise ApiError(409, "已经有同名的文件或目录：%s" % name)
    if length <= 0:
        raise ApiError(400, "上传内容为空")
    # 大小不限；只在目标盘真放不下时才拒绝——写满盘会把这台机器上的别的东西一起拖死。
    free = shutil.disk_usage(parent).free
    if length > free:
        raise ApiError(413, "目标盘放不下：%s，只剩 %d MB" % (join_rel(parent_rel, name), free // (1024 * 1024)))
    try:
        total = write_stream_atomic(
            target,
            stream,
            length,
            overwrite=overwrite,
            chunk_size=UPLOAD_CHUNK,
        )
    except EOFError as exc:
        raise ApiError(400, "上传中断：%s" % exc)
    except FileExistsError:
        raise ApiError(409, "已经有同名的文件或目录：%s" % name)
    except OSError as exc:
        raise ApiError(403, "写不了：%s" % exc)
    return {"path": join_rel(parent_rel, name), "name": name, "size": total}


def rename_entry(root, vcs, rel, name):
    """同目录改名：已纳管的走 git mv / svn mv，未纳管的直接改名。"""
    rel, src = browse_target(root, rel)
    name = entry_name(name)
    dest_rel = join_rel(os.path.dirname(rel), name)
    dest = os.path.join(root, dest_rel)
    if not inside(root, dest):
        raise ApiError(400, "路径要在工作副本里：%s" % dest_rel)
    if src == dest:
        return {"path": rel, "name": os.path.basename(rel), "type": entry_kind(src)}
    if os.path.lexists(dest):
        raise ApiError(409, "已经有同名的文件或目录：%s" % name)
    try:
        if not vcs_move(root, vcs, rel, dest_rel):
            os.rename(src, dest)
    except OSError as exc:
        raise ApiError(403, "改名失败：%s" % exc)
    return {"path": dest_rel, "name": name, "type": entry_kind(dest)}


def move_entry(root, vcs, rel, dest_dir):
    """把文件或目录移到另一层目录；已纳管的走 git mv / svn mv，未纳管的直接改名。"""
    rel, src = browse_target(root, rel)
    parent_rel, parent = browse_parent(root, dest_dir)
    name = os.path.basename(rel)
    dest_rel = join_rel(parent_rel, name)
    if dest_rel == rel:
        return {"path": rel, "name": name, "type": entry_kind(src)}
    dest = os.path.join(root, dest_rel)
    if not inside(root, dest):
        raise ApiError(400, "路径要在工作副本里：%s" % dest_rel)
    # 目录不能移进自己或自己的子目录里。
    real_src = os.path.realpath(src)
    real_parent = os.path.realpath(parent)
    if real_parent == real_src or real_parent.startswith(real_src + os.sep):
        raise ApiError(400, "不能把目录移动到它自己里面")
    if os.path.lexists(dest):
        raise ApiError(409, "目标目录里已经有同名文件或目录：%s" % name)
    try:
        if not vcs_move(root, vcs, rel, dest_rel):
            os.rename(src, dest)
    except OSError as exc:
        raise ApiError(403, "移动失败：%s" % exc)
    return {"path": dest_rel, "name": name, "type": entry_kind(dest)}


def remove_tree(path):
    """删除目录：Linux 优先交给系统 rm -rf，层级很深时比 Python 逐层遍历快。"""
    rm = shutil.which("rm") if os.name == "posix" else None
    if rm:
        try:
            cp = subprocess.run([rm, "-rf", "--", path], capture_output=True, text=True)
        except OSError:
            cp = None
        if cp is not None:
            if cp.returncode != 0:
                lines = (cp.stderr or "").strip().splitlines()
                raise OSError(lines[-1] if lines else "rm -rf 失败")
            if os.path.lexists(path):
                raise OSError("删除后仍存在：%s" % path)
            return
    shutil.rmtree(path)


def _remove_copied(path):
    try:
        if os.path.islink(path) or not os.path.isdir(path):
            os.remove(path)
        else:
            remove_tree(path)
    except OSError:
        pass


def copy_tree(src, dest):
    """复制目录：Linux 优先交给系统 cp -a，深层目录比 Python 逐层遍历快。"""
    cp = shutil.which("cp") if os.name == "posix" else None
    if cp:
        try:
            proc = subprocess.run([cp, "-a", "--", src, dest], capture_output=True, text=True)
        except OSError:
            proc = None
        if proc is not None:
            if proc.returncode != 0:
                lines = (proc.stderr or "").strip().splitlines()
                raise OSError(lines[-1] if lines else "cp 失败")
            if not os.path.lexists(dest):
                raise OSError("复制后没有目标目录：%s" % dest)
            return
    shutil.copytree(src, dest, symlinks=True)


def copy_entries(from_root, rels, to_root, dest_dir):
    """把源工作副本里的条目复制到另一份工作副本的目录；目标重名直接拒绝。"""
    parent_rel, parent = browse_parent(to_root, dest_dir)
    plan = []
    names = set()
    for raw in rels:
        rel, src = browse_target(from_root, raw)
        name = os.path.basename(rel)
        if name in names:
            raise ApiError(409, "目标目录里会重名：%s" % name)
        names.add(name)
        dest_rel = join_rel(parent_rel, name)
        dest = os.path.join(to_root, dest_rel)
        if not inside(to_root, dest):
            raise ApiError(400, "路径要在工作副本里：%s" % dest_rel)
        if os.path.lexists(dest):
            raise ApiError(409, "目标目录里已经有同名文件或目录：%s" % name)
        if os.path.isdir(src) and not os.path.islink(src):
            real_src = os.path.realpath(src)
            real_parent = os.path.realpath(parent)
            if real_parent == real_src or real_parent.startswith(real_src + os.sep):
                raise ApiError(400, "不能把目录复制到它自己里面")
        plan.append((src, name, dest_rel, dest))
    targets = []
    try:
        for src, name, dest_rel, dest in plan:
            targets.append(dest)
            if os.path.isdir(src) and not os.path.islink(src):
                copy_tree(src, dest)
            else:
                shutil.copy2(src, dest, follow_symlinks=False)
    except OSError as exc:
        for path in reversed(targets):
            if os.path.lexists(path):
                _remove_copied(path)
        raise ApiError(403, "复制失败：%s" % exc)
    return [
        {"path": dest_rel, "name": name, "type": entry_kind(dest)}
        for _, name, dest_rel, dest in plan
    ]


def delete_entry(root, vcs, rel):
    """删除文件或整个目录：已纳管的走 git rm / svn rm，未纳管的直接删磁盘。"""
    rel, target = browse_target(root, rel)
    tracked = vcs_remove(root, vcs, rel)
    if not tracked:
        try:
            if os.path.islink(target) or not os.path.isdir(target):
                os.remove(target)
            else:
                remove_tree(target)
        except OSError as exc:
            raise ApiError(403, "删不了：%s" % exc)
        return {"path": rel, "removed": True, "tracked": False}
    # git 只删已跟踪的文件，目录里剩下的未纳管内容按整目录删除一并清掉。
    if os.path.lexists(target):
        try:
            if os.path.islink(target) or not os.path.isdir(target):
                os.remove(target)
            else:
                remove_tree(target)
        except OSError as exc:
            raise ApiError(403, "删不了剩下的内容：%s" % exc)
    return {"path": rel, "removed": True, "tracked": tracked}

