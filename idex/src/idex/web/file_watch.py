# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-14 00:00:00
# @FilePath: \idex\src\idex\web\file_watch.py
# @Description: 浏览页的文件系统推送：inotify 直接给变动路径，与版本库无关；盯不住时退回轮询。

import os
import queue
import threading
import time
from collections import OrderedDict

from dirwatch import DirWatch, WatchUnavailable, poll_dirs
from vcs_watch import VCS_WATCH

# 连续变化（构建、批量生成）合并成一窗再推，别一条事件推一次。
COALESCE_SECONDS = 0.2
# 一轮最多带这么多条路径；再多就让页面整棵展开树重读。
PATHS_MAX = 500
# 盯不住目录时（网络盘、超上限）按这个间隔比整棵树的指纹。
FALLBACK_INTERVAL = 3
# inotify 没有事件时等待的上限；页面断开后线程最多再撑这么久。
IDLE_WAIT = 6
# 一个工作副本登记过多少层要补 watch；页面翻过的目录再多也只记这么多。
WANTED_MAX = 2000


class FileWatch:
    """一个工作副本一条监听线程：页面订阅才起，最后一个页面断开就退出。"""

    def __init__(self):
        self.lock = threading.Lock()
        self.subs = {}
        self.watchers = {}
        self.stopping = {}
        self.gens = {}
        self.roots = {}
        # 页面读过哪些目录、当前活着的 watcher；按需盯就靠这两张表。
        self.wanted = {}
        self.live = {}

    def touch(self, wid, path):
        """页面读某一层目录时登记它；watcher 在跑就顺手挂上 watch。"""
        path = os.path.abspath(path)
        evicted = []
        with self.lock:
            room = self.wanted.setdefault(wid, OrderedDict())
            if path in room:
                room.move_to_end(path)
            else:
                room[path] = None
                while len(room) > WANTED_MAX:
                    old, _ = room.popitem(last=False)
                    evicted.append(old)
            watch = self.live.get(wid)
        if watch is not None:
            for old in evicted:
                watch.unwatch(old)
            watch.watch_dir(path)

    def subscribe(self, ws):
        box = queue.Queue(maxsize=200)
        wid = ws["id"]
        with self.lock:
            self.subs.setdefault(wid, set()).add(box)
            # 上一代线程正在退出、或工作区根换了，都不能复用：它盯的可能是旧目录。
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
            thread = threading.Thread(target=self._watch, args=(ws, gen), daemon=True)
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

    def _collect(self, watch, paths, overflow):
        """把窗口内继续到达的事件并进来；返回去重后的路径。"""
        deadline = time.monotonic() + COALESCE_SECONDS
        while True:
            remain = deadline - time.monotonic()
            if remain <= 0:
                break
            more = watch.wait(remain)
            if more is None:
                break
            paths.extend(more[0])
            overflow = overflow or more[1]
        return list(dict.fromkeys(paths)), overflow

    def _watch(self, ws, gen):
        wid = ws["id"]
        watch = None
        try:
            watch = DirWatch(ws["root"]).start()
            with self.lock:
                self.live[wid] = watch
                wanted = list(self.wanted.get(wid, ()))
            # 线程启动前页面已经读过的目录补挂 watch。
            for path in wanted:
                watch.watch_dir(path)
        except WatchUnavailable:
            watch = None
        snapshots = {}
        overflowed = False
        try:
            while self._alive(wid, gen):
                if watch is not None and watch.exhausted:
                    watch.close()
                    with self.lock:
                        if self.live.get(wid) is watch:
                            self.live.pop(wid, None)
                    watch = None
                    snapshots = {}
                    overflowed = False
                    self._broadcast(wid, [])
                if watch is not None:
                    paths, overflow = [], False
                    try:
                        batch = watch.wait(IDLE_WAIT)
                        if batch is not None:
                            paths, overflow = self._collect(watch, batch[0], batch[1])
                    except WatchUnavailable:
                        watch.close()
                        with self.lock:
                            if self.live.get(wid) is watch:
                                self.live.pop(wid, None)
                        watch = None
                        snapshots = {}
                        overflowed = False
                        self._broadcast(wid, [])
                        continue
                    if batch is None:
                        continue
                    # 版本状态该不该变由 VCS 自己核对；这里只发信号，不传路径。
                    VCS_WATCH.check_now(wid)
                    if overflow:
                        # 内核队列溢出：具体路径不知道，页面整棵展开树重读。
                        self._broadcast(wid, [])
                    elif paths:
                        self._broadcast(wid, paths[:PATHS_MAX])
                    continue
                # 盯不住目录：只轮询页面实际展开过的目录，比较直属子项。
                with self.lock:
                    wanted = list(self.wanted.get(wid, ()))
                changed, overflow = poll_dirs(ws["root"], wanted, snapshots)
                if overflow:
                    if not overflowed:
                        self._broadcast(wid, [])
                        VCS_WATCH.check_now(wid)
                    overflowed = True
                else:
                    overflowed = False
                    if changed:
                        self._broadcast(wid, changed[:PATHS_MAX])
                        VCS_WATCH.check_now(wid)
                time.sleep(FALLBACK_INTERVAL)
        finally:
            with self.lock:
                # 新的一代可能已经接管了 live，别把它的顶掉。
                if watch is not None and self.live.get(wid) is watch:
                    self.live.pop(wid, None)


FILE_WATCH = FileWatch()
