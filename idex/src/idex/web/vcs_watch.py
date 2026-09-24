# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\vcs_watch.py
# @Description: 版本状态的推送：文件事件促发核对，空闲时低频兜底，页面断开就退出。

import queue
import threading
import time

from vcs_summary import (
    changes_report,
)

# 文件事件再密，版本状态最多这么久核对一次。
CHECK_MIN_SECONDS = 1
# 没有事件时也偶尔核对一次：兜住只改版本库内部、或漏掉的事件。
SAFETY_INTERVAL = 30


class VcsWatch:
    """版本状态的订阅：一个工作副本一个检查线程，最后一个页面断开就退出。"""

    def __init__(self):
        self.lock = threading.Lock()
        self.subs = {}
        self.watchers = {}
        self.stopping = {}
        self.wake = {}
        self.roots = {}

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
                # 先占位，别的订阅者这时不会重复起检查线程。
                self.watchers[wid] = None
                self.stopping[wid] = False
                self.roots[wid] = ws["root"]
                self.wake[wid] = threading.Event()
            event = self.wake.get(wid)
        if start:
            thread = threading.Thread(target=self._watch, args=(ws, event), daemon=True)
            with self.lock:
                self.watchers[wid] = thread
            thread.start()
        return box

    def unsubscribe(self, wid, box):
        with self.lock:
            subs = self.subs.get(wid)
            if subs is None:
                return
            subs.discard(box)
            if subs:
                return
            # 最后一个页面走了：标记这一代换班，并叫醒检查线程退出。
            self.stopping[wid] = True
            event = self.wake.get(wid)
        if event is not None:
            event.set()

    def check_now(self, wid):
        """文件系统报过变动：只发「该查了」信号，不传数据。"""
        with self.lock:
            event = self.wake.get(wid)
        if event is not None:
            event.set()

    def broadcast(self, wid, event, data):
        with self.lock:
            boxes = list(self.subs.get(wid, ()))
        for box in boxes:
            try:
                box.put_nowait((event, data))
            except queue.Full:
                # 页面没跟上就丢掉这次提醒，下一次变化还会再提醒。
                pass

    def _alive(self, wid, event):
        with self.lock:
            # 新订阅换了 Event 就是接替这一代，旧线程直接退。
            if self.wake.get(wid) is not event:
                return False
            if self.subs.get(wid):
                return True
            self.subs.pop(wid, None)
            self.watchers.pop(wid, None)
            self.wake.pop(wid, None)
            self.stopping.pop(wid, None)
            self.roots.pop(wid, None)
            return False

    def _report(self, ws, last):
        wid = ws["id"]
        try:
            signature, count, revision = changes_report(ws)
        except Exception:
            signature, count, revision = None, 0, None
        # 第一次也推一次：连接建立前后刚发生的改动不会漏掉，页面重载一次无妨。
        if signature is not None and signature != last[0]:
            self.broadcast(wid, "changes", {"ws": wid, "count": count})
            last[0] = signature
        # 版本变了说明外面提交或更新过，日志与同步页也要重读。
        if revision is not None and revision != last[1]:
            self.broadcast(wid, "head", {"ws": wid, "revision": revision})
        if revision is not None:
            last[1] = revision

    def _watch(self, ws, event):
        wid = ws["id"]
        last = [None, None]
        pending = True
        next_allowed = 0.0
        while self._alive(wid, event):
            if pending:
                delay = next_allowed - time.monotonic()
                if delay > 0:
                    if event is not None:
                        event.wait(delay)
                        event.clear()
                    else:
                        time.sleep(delay)
                    continue
                self._report(ws, last)
                next_allowed = time.monotonic() + CHECK_MIN_SECONDS
                pending = False
                continue
            # 安静时等事件；等满兜底间隔也核对一次。
            if event is not None:
                event.wait(SAFETY_INTERVAL)
                event.clear()
            else:
                time.sleep(SAFETY_INTERVAL)
            pending = True


VCS_WATCH = VcsWatch()
