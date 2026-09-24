# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\py-shared\commons\dirwatch.py
# @Description: 用 Linux inotify 递归盯目录变化，给页面实时刷新用。

import ctypes
import errno
import hashlib
import os
import select
import struct
import sys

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

# 一个工作副本最多盯这么多目录；再多就交给调用方退回轮询。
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
    except (OSError, AttributeError):
        raise WatchUnavailable("没有 inotify")
    init.argtypes = [ctypes.c_int]
    init.restype = ctypes.c_int
    add.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
    add.restype = ctypes.c_int
    return init, add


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
    """递归盯住一棵目录树；wait 返回这一批变动的相对路径。"""

    def __init__(self, root, max_dirs=MAX_DIRS, skip=SKIP_DIRS):
        self.root = os.path.abspath(root)
        self.max_dirs = max_dirs
        self.skip = tuple(skip)
        self.fd = -1
        self.by_wd = {}
        self.count = 0

    def start(self):
        """登记整棵树；失败抛 WatchUnavailable，调用方退回轮询。"""
        if not sys.platform.startswith("linux"):
            raise WatchUnavailable("inotify 只在 Linux 上可用")
        if _fstype(self.root) in POLL_ONLY_FS:
            raise WatchUnavailable("这个文件系统不产生 inotify 事件")
        init, add = _libc()
        fd = init(os.O_NONBLOCK | os.O_CLOEXEC)
        if fd < 0:
            raise WatchUnavailable("inotify_init1 失败：%s" % os.strerror(ctypes.get_errno()))
        self.fd = fd
        self._add = add
        try:
            self._walk(self.root)
        except BaseException:
            self.close()
            raise
        return self

    def close(self):
        """关掉 fd；内核会顺带清掉所有 watch。"""
        if self.fd >= 0:
            try:
                os.close(self.fd)
            except OSError:
                pass
        self.fd = -1
        self.by_wd = {}

    def _rel(self, path):
        rel = os.path.relpath(path, self.root)
        return "" if rel == "." else rel.replace(os.sep, "/")

    def _skipped(self, rel):
        for item in self.skip:
            if rel == item or rel.startswith(item + "/"):
                return True
        return False

    def _add_dir(self, path):
        wd = self._add(self.fd, os.fsencode(path), WATCH_MASK)
        if wd < 0:
            err = ctypes.get_errno()
            if err in (errno.ENOSPC, errno.EMFILE):
                raise WatchUnavailable("inotify watch 用完了：%s" % os.strerror(err))
            if err in (errno.EACCES, errno.ENOENT, errno.ENOTDIR):
                return
            raise WatchUnavailable("inotify_add_watch 失败：%s" % os.strerror(err))
        self.by_wd[wd] = path
        self.count += 1
        if self.count > self.max_dirs:
            raise WatchUnavailable("目录太多，超过 %d 个" % self.max_dirs)

    def _walk(self, base):
        """从 base 往下逐目录登记；符号链接不跟。"""
        stack = [base]
        while stack:
            current = stack.pop()
            rel = self._rel(current)
            if rel and self._skipped(rel):
                continue
            self._add_dir(current)
            try:
                with os.scandir(current) as it:
                    for entry in it:
                        try:
                            if entry.is_dir(follow_symlinks=False):
                                stack.append(entry.path)
                        except OSError:
                            continue
            except OSError:
                continue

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
            base = self.by_wd.get(wd)
            if base is None:
                continue
            if mask & IN_IGNORED:
                self.by_wd.pop(wd, None)
                continue
            if mask & (IN_DELETE_SELF | IN_MOVE_SELF):
                rel = self._rel(base)
            else:
                rel = self._rel(os.path.join(base, name))
                if not rel:
                    continue
            if mask & IN_ISDIR and mask & (IN_CREATE | IN_MOVED_TO):
                # 新目录先把 watch 挂上，再把它自己报给页面重读这一层。
                self._walk(os.path.join(base, name))
            if rel == ".git" or rel.startswith(".git/"):
                # 版本库内部的变化用来唤醒核对，但目录树不显示这些。
                continue
            paths.append(rel)
        return paths, overflow
