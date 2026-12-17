# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-17 00:00:00
# @FilePath: \lib\py-shared\commons\dirwatch.py
# @Description: 目录快照比对：按直属子项的大小、修改时间与 inode 找变化，可按名字忽略目录。

import hashlib
import os

# 一轮轮询最多扫这么多项，免得几万个文件的目录每轮全量走一遍。
SCAN_MAX = 20000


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


def _read_entries(path, skip=()):
    """某目录直属子项的轻量快照；读不到返回 None，skip 里的名字不读。"""
    entries = {}
    try:
        with os.scandir(path) as it:
            for entry in it:
                if skip and entry.name in skip:
                    continue
                try:
                    st = entry.stat(follow_symlinks=False)
                    entries[entry.name] = (
                        entry.is_dir(follow_symlinks=False),
                        st.st_size,
                        st.st_mtime_ns,
                        st.st_ino,
                    )
                except OSError:
                    continue
    except OSError:
        return None
    return entries


def poll_dirs(root, paths, snapshots, max_entries=SCAN_MAX, ignore=()):
    """比较已登记目录的直属子项，返回 (变化路径, 是否超出扫描上限)。

    snapshots 跨轮复用，键是目录绝对路径，值是上一轮的子项快照；
    新登记的目录先只记基线，下一轮才参与比对。ignore 里的目录名
    按任意层级跳过，既不看它的内容，也不把它的变动报出来。
    """
    root = os.path.abspath(root)
    if not os.path.isdir(root):
        return [], True
    skip = {str(name) for name in ignore if name}
    wanted = set(paths)
    for stale in [path for path in snapshots if path not in wanted]:
        snapshots.pop(stale, None)
    changed = []
    seen = 0
    for path in paths:
        if skip:
            rel = os.path.relpath(path, root)
            if rel != os.curdir and any(part in skip for part in rel.split(os.sep)):
                snapshots.pop(path, None)
                continue
        current = _read_entries(path, skip)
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
            if name in skip:
                continue
            if previous.get(name) != current.get(name):
                rel = os.path.relpath(os.path.join(path, name), root).replace(os.sep, "/")
                changed.append(rel)
    return list(dict.fromkeys(changed)), False
