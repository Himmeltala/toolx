# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-14 00:00:00
# @FilePath: \lib\py-shared\commons\dirwatch.py
# @Description: 用 Linux inotify 按需盯目录，页面展开哪一层就盯哪一层。

import ctypes
import errno
import hashlib
import os
import select
import struct
import sys
import threading

IN_MODIFY = 0x00000002
IN_ATTRIB = 0x00000004
IN_CLOSE_WRITE = 0x00000008
IN_MOVED_FROM = 0x00000040
IN_MOVED_TO = 0x00000080
IN_CREATE = 0x00000100
IN_DELETE = 0x00000200
IN_DELETE_SELF = 0x00000400
IN_MOVE_SELF = 0x00000800
IN_Q_OVERFLOW = 0x00004000
IN_IGNORED = 0x00008000
IN_ISDIR = 0x40000000
IN_ONLYDIR = 0x01000000

WATCH_MASK = (
    IN_MODIFY
    | IN_ATTRIB
    | IN_CLOSE_WRITE
    | IN_MOVED_FROM
    | IN_MOVED_TO
    | IN_CREATE
    | IN_DELETE
    | IN_DELETE_SELF
    | IN_MOVE_SELF
    | IN_ONLYDIR
)

EVENT = struct.Struct("iIII")
BUFFER = 64 * 1024

# 一个工作副本最多盯这么多目录；到顶后新目录只是不再补 watch。
MAX_DIRS = 20000

# 退回轮询时一轮最多扫这么多项，免得几万个文件的目录每轮全量走一遍。
SCAN_MAX = 20000

# 版本库内部这两处一提交就成片变动，盯了只会白推事件。
SKIP_DIRS = (".git/objects", ".git/logs", ".git/lfs", ".git/modules")

# 这些文件系统的写入事件到不了 inotify：WSL 的 /mnt/c、网络盘。
POLL_ONLY_FS = ("9p", "drvfs", "cifs", "smb3", "nfs", "nfs4", "ceph", "glusterfs")


class WatchUnavailable(Exception):
    """这台机器或这个目录盯不了：非 Linux、网络盘、watch 用完了。"""


def tree_signature(root, max_entries=SCAN_MAX):
    """按路径、大小与修改时间算整棵树的指纹，返回 (指纹, 文件数)。"""
    sig = hashlib.sha1()
    count = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        try:
            st = os.stat(dirpath)
            rel = os.path.relpath(dirpath, root)
            sig.update(("%s\0%d\n" % (rel, st.st_mtime_ns)).encode("utf-8", "replace"))
        except OSError:
            pass
        for name in sorted(filenames):
            path = os.path.join(dirpath, name)
            try:
                st = os.stat(path)
            except OSError:
                continue
            sig.update(
                ("%s\0%d\0%d\n" % (os.path.relpath(path, root), st.st_size, st.st_mtime_ns))
                .encode("utf-8", "replace")
            )
            count += 1
            if count >= max_entries:
                return sig.hexdigest(), count
    return sig.hexdigest(), count


def _libc():
    """取 inotify 的三个入口；拿不到就说明平台不支持。"""
    try:
        lib = ctypes.CDLL(None, use_errno=True)
        init = lib.inotify_init1
        add = lib.inotify_add_watch
        rm = lib.inotify_rm_watch
    except (OSError, AttributeError):
        raise WatchUnavailable("没有 inotify")
    init.argtypes = [ctypes.c_int]
    init.restype = ctypes.c_int
    add.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
    add.restype = ctypes.c_int
    rm.argtypes = [ctypes.c_int, ctypes.c_int]
    rm.restype = ctypes.c_int
    return init, add, rm


def read_dir_entries(path):
    """某目录直属子项的轻量快照；读不到返回 None。"""
    entries = {}
    try:
        with os.scandir(path) as it:
            for entry in it:
                try:
                    st = entry.stat(follow_symlinks=False)
                    entries[entry.name] = (
                        entry.is_dir(follow_symlinks=False),
                        st.st_size,
                        st.st_mtime_ns,
                    )
                except OSError:
                    continue
    except OSError:
        return None
    return entries


def poll_dirs(root, paths, snapshots, max_entries=SCAN_MAX):
    """比较已展开目录的直属子项，返回 (变化路径, 是否超出扫描上限)。"""
    root = os.path.abspath(root)
    if not os.path.isdir(root):
        return [], True
    wanted = set(paths)
    for stale in [path for path in snapshots if path not in wanted]:
        snapshots.pop(stale, None)
    changed = []
    seen = 0
    for path in paths:
        current = read_dir_entries(path)
        if current is None:
            previous = snapshots.pop(path, None)
            if previous is not None:
                rel = os.path.relpath(path, root).replace(os.sep, "/")
                if rel != ".":
                    changed.append(rel)
            continue
        seen += len(current)
        if seen > max_entries:
            return [], True
        previous = snapshots.get(path)
        snapshots[path] = current
        if previous is None:
            continue
        for name in set(previous) | set(current):
            if previous.get(name) != current.get(name):
                rel = os.path.relpath(os.path.join(path, name), root).replace(os.sep, "/")
                changed.append(rel)
    return list(dict.fromkeys(changed)), False


def _fstype(path):
    """取 path 所在挂载点的文件系统类型；读不到返回空串。"""
    best = ""
    kind = ""
    try:
        with open("/proc/mounts", "r", encoding="utf-8") as handle:
            for line in handle:
                parts = line.split()
                if len(parts) < 3:
                    continue
                point = parts[1].replace("\\040", " ")
                if path == point or path.startswith(point.rstrip("/") + "/"):
                    if len(point) >= len(best):
                        best = point
                        kind = parts[2]
    except OSError:
        return ""
    return kind


class DirWatch:
    """按需盯目录：开始时只盯根，页面展开哪一层再由调用方补哪一层。"""

    def __init__(self, root, max_dirs=MAX_DIRS, skip=SKIP_DIRS):
        self.root = os.path.abspath(root)
        self.max_dirs = max_dirs
        self.skip = tuple(skip)
        self.fd = -1
        self.by_wd = {}
        self.by_path = {}
        self.count = 0
        self.exhausted = False
        self.lock = threading.Lock()

    def start(self):
        """只登记根目录；失败抛 WatchUnavailable，调用方退回轮询。"""
        if not sys.platform.startswith("linux"):
            raise WatchUnavailable("inotify 只在 Linux 上可用")
        if _fstype(self.root) in POLL_ONLY_FS:
            raise WatchUnavailable("这个文件系统不产生 inotify 事件")
        init, add, rm = _libc()
        fd = init(os.O_NONBLOCK | os.O_CLOEXEC)
        if fd < 0:
            raise WatchUnavailable("inotify_init1 失败：%s" % os.strerror(ctypes.get_errno()))
        self.fd = fd
        self._add = add
        self._rm = rm
        try:
            if not self._add_dir(self.root, strict=True):
                raise WatchUnavailable("根目录挂不上 watch：%s" % self.root)
        except BaseException:
            self.close()
            raise
        return self

    def watch_dir(self, path):
        """页面展开某一层时补挂 watch；超出上限或路径不可用就返回 False。"""
        path = os.path.abspath(path)
        with self.lock:
            if path in self.by_path:
                return True
        rel = self._rel(path)
        if rel == os.pardir or rel.startswith(os.pardir + "/"):
            return False
        if not os.path.isdir(path):
            return False
        return self._add_dir(path)

    def unwatch(self, path):
        """解除某个目录的 watch；目录折叠或超出登记上限时调用。"""
        path = os.path.abspath(path)
        with self.lock:
            wd = self.by_path.pop(path, None)
            if wd is None:
                return False
            self.by_wd.pop(wd, None)
            self.count = max(0, self.count - 1)
            fd = self.fd
            rm = getattr(self, "_rm", None)
        if rm is not None and fd >= 0:
            try:
                rm(fd, wd)
            except OSError:
                pass
        return True

    def close(self):
        """关掉 fd；内核会顺带清掉所有 watch。"""
        with self.lock:
            fd = self.fd
            self.fd = -1
            self.by_wd = {}
            self.by_path = {}
            self.count = 0
            self._rm = None
        if fd >= 0:
            try:
                os.close(fd)
            except OSError:
                pass

    def _rel(self, path):
        rel = os.path.relpath(path, self.root)
        return "" if rel == "." else rel.replace(os.sep, "/")

    def _skipped(self, rel):
        for item in self.skip:
            if rel == item or rel.startswith(item + "/"):
                return True
        return False

    def _add_dir(self, path, strict=False):
        """挂上一个目录；同路径只挂一次，超过上限或挂不上就返回 False。"""
        rel = self._rel(path)
        if rel and self._skipped(rel):
            return False
        with self.lock:
            if self.fd < 0 or path in self.by_path:
                return self.fd >= 0
            if self.count >= self.max_dirs:
                self.exhausted = True
                return False
            wd = self._add(self.fd, os.fsencode(path), WATCH_MASK)
            if wd < 0:
                err = ctypes.get_errno()
                if err in (errno.ENOSPC, errno.EMFILE):
                    self.exhausted = True
                    if strict:
                        raise WatchUnavailable("inotify watch 用完了：%s" % os.strerror(err))
                return False
            old_path = self.by_wd.get(wd)
            if old_path is None:
                self.count += 1
            elif old_path != path:
                self.by_path.pop(old_path, None)
            self.by_wd[wd] = path
            self.by_path[path] = wd
            return True

    def _read(self):
        """把内核里排着的事件全读出来；返回 (wd, mask, name) 列表。"""
        items = []
        while True:
            try:
                data = os.read(self.fd, BUFFER)
            except OSError as exc:
                if exc.errno in (errno.EAGAIN, errno.EWOULDBLOCK):
                    break
                raise WatchUnavailable("读 inotify 失败：%s" % exc)
            if not data:
                break
            offset = 0
            while offset + EVENT.size <= len(data):
                wd, mask, _, length = EVENT.unpack_from(data, offset)
                offset += EVENT.size
                name = data[offset : offset + max(length, 0)].split(b"\0", 1)[0]
                offset += max(length, 0)
                items.append((wd, mask, os.fsdecode(name) if name else ""))
            if len(data) < BUFFER:
                break
        return items

    def wait(self, timeout=30):
        """等一批事件；超时返回 None。

        返回 (paths, overflow)：paths 是相对路径，overflow 表示内核队列溢出、
        这一批变动已经不完整，调用方应让页面整棵展开树重读。
        """
        ready, _, _ = select.select([self.fd], [], [], timeout)
        if not ready:
            return None
        paths = []
        overflow = False
        for wd, mask, name in self._read():
            if mask & IN_Q_OVERFLOW:
                overflow = True
                continue
            with self.lock:
                base = self.by_wd.get(wd)
            if base is None:
                continue
            if mask & IN_IGNORED:
                with self.lock:
                    gone = self.by_wd.pop(wd, None)
                    if gone is not None:
                        self.by_path.pop(gone, None)
                        self.count = max(0, self.count - 1)
                continue
            if mask & (IN_DELETE_SELF | IN_MOVE_SELF):
                rel = self._rel(base)
            else:
                rel = self._rel(os.path.join(base, name))
                if not rel:
                    continue
            if mask & IN_ISDIR and mask & (IN_CREATE | IN_MOVED_TO):
                # 新目录只盯它自己；里面还有哪些层等页面展开时再补。
                self._add_dir(os.path.join(base, name))
            if rel == ".git" or rel.startswith(".git/"):
                # 版本库内部的变化用来唤醒核对，但目录树不显示这些。
                continue
            paths.append(rel)
        return paths, overflow
