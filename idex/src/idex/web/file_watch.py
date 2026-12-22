# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-22 21:25:36
# @FilePath: \idex\src\idex\web\file_watch.py
# @Description: 浏览页的文件系统推送：按设置轮询比对展开目录的快照，直接给变动路径，不占内核 watch。

import os
import queue
import threading
import time
from collections import OrderedDict

from dirwatch import poll_dirs
from settings_schema import WATCH_DEFAULTS
from vcs_watch import VCS_WATCH

# 间隔至少是单轮耗时的这么多倍，给两轮之间留出余量。
POLL_DUTY = 4
# 关掉自动监听时线程低频等设置恢复，不退出连接。
PAUSED_INTERVAL = 1.0
# 一轮最多带这么多条路径；再多就让页面整棵展开树重读。
PATHS_MAX = 500


def _options(settings):
    """读当前监听配置；没有设置存储时用登记表默认值。"""
    values = settings.values() if settings is not None else {}

    def pick(key):
        return values.get(key, WATCH_DEFAULTS[key])

    interval = pick("explorer.watch.interval") / 1000.0
    max_interval = pick("explorer.watch.max_interval") / 1000.0
    return {
        "enabled": bool(pick("explorer.watch.enabled")),
        "interval": interval,
        "max_interval": max(interval, max_interval),
        "max_entries": pick("explorer.watch.max_entries"),
        "max_dirs": pick("explorer.watch.max_dirs"),
        "ignore": tuple(pick("explorer.watch.ignore")),
    }


class FileWatch:
    """一个工作副本一条轮询线程：页面订阅才起，最后一个页面断开就退出。"""

    def __init__(self):
        self.lock = threading.Lock()
        self.subs = {}
        self.watchers = {}
        self.stopping = {}
        self.gens = {}
        self.roots = {}
        # 页面读过哪些目录；每轮只扫这些层的直属子项。
        self.wanted = {}

    def touch(self, wid, path, settings=None):
        """页面读某一层目录时登记它；轮询会盯这一层的直属子项。"""
        path = os.path.abspath(path)
        limit = _options(settings)["max_dirs"]
        with self.lock:
            room = self.wanted.setdefault(wid, OrderedDict())
            if path in room:
                room.move_to_end(path)
            else:
                room[path] = None
                while len(room) > limit:
                    room.popitem(last=False)

    def subscribe(self, ws, settings=None):
        box = queue.Queue(maxsize=200)
        wid = ws["id"]
        with self.lock:
            self.subs.setdefault(wid, set()).add(box)
            # 上一代线程正在退出、或工作区根换了，都不能复用：它扫的可能是旧目录。
            start = (
                wid not in self.watchers
                or self.stopping.get(wid)
                or self.roots.get(wid) != ws["root"]
            )
            if start:
                self.watchers[wid] = None
                self.stopping[wid] = False
                self.roots[wid] = ws["root"]
                self.gens[wid] = object()
            gen = self.gens.get(wid)
        if start:
            thread = threading.Thread(target=self._watch, args=(ws, gen, settings), daemon=True)
            with self.lock:
                self.watchers[wid] = thread
            thread.start()
        return box

    def unsubscribe(self, wid, box):
        with self.lock:
            subs = self.subs.get(wid)
            if subs is not None:
                subs.discard(box)
                if not subs:
                    self.stopping[wid] = True

    def _alive(self, wid, gen):
        with self.lock:
            # 新订阅换了代际标记就是接替这一代，旧线程直接退。
            if self.gens.get(wid) is not gen:
                return False
            if self.subs.get(wid):
                return True
            self.subs.pop(wid, None)
            self.watchers.pop(wid, None)
            self.gens.pop(wid, None)
            self.stopping.pop(wid, None)
            self.roots.pop(wid, None)
            self.wanted.pop(wid, None)
            return False

    def _broadcast(self, wid, paths):
        with self.lock:
            boxes = list(self.subs.get(wid, ()))
        for box in boxes:
            try:
                box.put_nowait({"ws": wid, "paths": paths})
            except queue.Full:
                # 页面没跟上就丢掉这次提醒，下一次变化还会再提醒。
                pass

    def _watch(self, ws, gen, settings):
        wid = ws["id"]
        root = os.path.abspath(ws["root"])
        snapshots = {}
        overflowed = False
        paused = False
        while self._alive(wid, gen):
            options = _options(settings)
            if not options["enabled"]:
                if not paused:
                    paused = True
                    snapshots.clear()
                    overflowed = False
                time.sleep(PAUSED_INTERVAL)
                continue
            if paused:
                # 从关闭状态恢复：重读展开树，补上没监听期间的改动。
                paused = False
                snapshots.clear()
                overflowed = False
                self._broadcast(wid, [])
            with self.lock:
                wanted = list(self.wanted.get(wid, ()))
            # 根目录始终展开，第一次比对前也要有基线。
            if root not in wanted:
                wanted.insert(0, root)
            started = time.monotonic()
            changed, overflow = poll_dirs(
                root,
                wanted,
                snapshots,
                max_entries=options["max_entries"],
                ignore=options["ignore"],
            )
            if overflow:
                # 要扫的项超过上限：不知道具体哪里变了，让页面整棵展开树重读一次。
                if not overflowed:
                    self._broadcast(wid, [])
                    VCS_WATCH.check_now(wid)
                overflowed = True
            else:
                overflowed = False
                if changed:
                    # 版本状态该不该变由 VCS 自己核对；这里只发信号，不传路径。
                    VCS_WATCH.check_now(wid)
                    # 版本库内部不显示在目录树里，变动只用来叫醒版本核对。
                    visible = [
                        path
                        for path in changed
                        if path != ".git" and not path.startswith(".git/")
                    ]
                    if visible:
                        self._broadcast(wid, visible[:PATHS_MAX])
            # 大目录扫得慢就按耗时拉长间隔，别让轮询一直占着 CPU。
            spent = time.monotonic() - started
            delay = min(options["max_interval"], max(options["interval"], spent * POLL_DUTY))
            time.sleep(delay)


FILE_WATCH = FileWatch()
