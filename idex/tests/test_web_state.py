# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-22 21:25:36
# @FilePath: \idex\tests\test_web_state.py
# @Description: 网页 SSE 的回归测试：登记表一变就推一份，外面提交或更新后推一条 head。

import http.client
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVER = HERE.parent / "src" / "idex" / "web" / "server.py"

# 测试按 python3 -I 跑，共享层不在 sys.path 上，显式加进去。
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "services"))
from testkit import json_call, load_module, read_sse_event, serve

web = load_module("idex_web_server", SERVER)
hub = load_module("idex_vcs_watch", HERE.parent / "src" / "idex" / "web" / "vcs_watch.py")
file_watch = load_module("idex_file_watch", HERE.parent / "src" / "idex" / "web" / "file_watch.py")


def workspace(wid, root):
    return {"id": wid, "root": root, "vcs": "git", "url": "", "alias": "", "added": 1}


class StateSseTest(unittest.TestCase):
    def test_pushes_when_workspace_list_changes(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "state.json"
            store = web.Workspaces(str(path))
            store.save([workspace("w1", "/tmp/a")])

            stream = web.StateStream(str(path), lambda: {"workspaces": store.workspaces()})
            stream.start()
            handler = type("TestHandler", (web.Handler,), {"state_stream": stream})
            with serve(handler, static=Path(td), api_prefix="/api") as server:
                conn = http.client.HTTPConnection("127.0.0.1", server.port, timeout=10)
                conn.request("GET", "/api/state/stream")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.getheader("Content-Type"), "text/event-stream; charset=utf-8")

                event, data = read_sse_event(resp)
                self.assertEqual(event, "state")
                self.assertEqual(len(json.loads(data)["workspaces"]), 1)

                store.save([workspace("w1", "/tmp/a"), workspace("w2", "/tmp/b")])
                event, data = read_sse_event(resp)
                self.assertEqual(event, "state")
                self.assertEqual(len(json.loads(data)["workspaces"]), 2)

                resp.close()
                conn.close()


class WorkspaceSseTest(unittest.TestCase):
    """工作副本的事件流：外面提交或更新后推一条 head，日志与同步页据此重读。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="idex-events-")
        base = Path(self.tmp.name)
        self.repo = base / "repo"
        # 临时仓库里的提交要作者信息，本机的全局配置不一定有。
        self.env = dict(
            os.environ,
            GIT_AUTHOR_NAME="Alice",
            GIT_AUTHOR_EMAIL="a@example.com",
            GIT_COMMITTER_NAME="Alice",
            GIT_COMMITTER_EMAIL="a@example.com",
        )
        self.git("init", "-q", "-b", "main", str(self.repo), cwd=None)
        (self.repo / "a.txt").write_text("one\n", "utf-8")
        self.git("add", "-A", cwd=self.repo)
        self.git("commit", "-qm", "first", cwd=self.repo)
        self.first = self.revision()

        self.store = web.Workspaces(str(base / "state.json"))
        self.store.save([workspace("w1", str(self.repo))])

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args, cwd):
        cp = subprocess.run(
            ["git", *args], cwd=cwd, capture_output=True, text=True, env=self.env
        )
        if cp.returncode != 0:
            raise RuntimeError("%s 失败：%s" % (" ".join(args), cp.stderr.strip()))
        return cp.stdout

    def revision(self):
        return self.git("rev-parse", "HEAD", cwd=self.repo).strip()

    def next_head(self, resp):
        while True:
            event, data = read_sse_event(resp)
            self.assertTrue(event, "事件流断了")
            if event == "head":
                return json.loads(data)

    def test_pushes_head_after_external_commit(self):
        handler = type("TestHandler", (web.Handler,), {"store": self.store})
        with serve(handler, api_prefix="/api") as server:
            conn = http.client.HTTPConnection("127.0.0.1", server.port, timeout=10)
            conn.request("GET", "/api/events?ws=w1")
            resp = conn.getresponse()
            self.assertEqual(resp.status, 200)
            event, _ = read_sse_event(resp)
            self.assertEqual(event, "ready")
            # 连上先补一份当前版本，断线期间发生的提交不会漏掉。
            self.assertEqual(self.next_head(resp)["revision"], self.first)

            # 页面同时连着文件流；版本核对由文件事件促发。
            files_conn = http.client.HTTPConnection("127.0.0.1", server.port, timeout=10)
            files_conn.request("GET", "/api/files/events?ws=w1")
            files_resp = files_conn.getresponse()
            self.assertEqual(files_resp.status, 200)
            read_sse_event(files_resp)
            # 给轮询线程一点时间落好第一轮目录快照。
            time.sleep(1.2)

            (self.repo / "a.txt").write_text("one\ntwo\n", "utf-8")
            self.git("commit", "-qam", "second", cwd=self.repo)
            self.assertEqual(self.next_head(resp)["revision"], self.revision())

            files_resp.close()
            files_conn.close()
            resp.close()
            conn.close()


class FilesSseTest(unittest.TestCase):
    """浏览页的文件流：轮询目录快照后直接报变化路径，不经过版本库。"""

    def test_pushes_created_path(self):
        with tempfile.TemporaryDirectory(prefix="idex-files-") as td:
            root = Path(td) / "tree"
            root.mkdir()
            store = web.Workspaces(str(Path(td) / "state.json"))
            store.save([{"id": "w1", "root": str(root), "vcs": "none", "url": "", "alias": "", "added": 1}])

            handler = type("TestHandler", (web.Handler,), {"store": store})
            with serve(handler, api_prefix="/api") as server:
                conn = http.client.HTTPConnection("127.0.0.1", server.port, timeout=10)
                conn.request("GET", "/api/files/events?ws=w1")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                event, _ = read_sse_event(resp)
                self.assertEqual(event, "ready")
                # 连上先收到一次空路径，表示把展开的层重读一遍。
                event, data = read_sse_event(resp)
                self.assertEqual(event, "files")
                self.assertEqual(json.loads(data)["paths"], [])
                # 给轮询线程一点时间落好第一轮目录快照。
                time.sleep(1.2)
                (root / "new.txt").write_text("x\n", "utf-8")
                while True:
                    event, data = read_sse_event(resp)
                    self.assertTrue(event, "事件流断了")
                    if event == "files" and "new.txt" in json.loads(data)["paths"]:
                        break

                resp.close()
                conn.close()

    def test_pushes_change_in_touched_directory(self):
        with tempfile.TemporaryDirectory(prefix="idex-files-") as td:
            root = Path(td) / "tree"
            sub = root / "sub"
            sub.mkdir(parents=True)
            (sub / "a.txt").write_text("one\n", "utf-8")
            store = web.Workspaces(str(Path(td) / "state.json"))
            store.save([{"id": "w1", "root": str(root), "vcs": "none", "url": "", "alias": "", "added": 1}])

            handler = type("TestHandler", (web.Handler,), {"store": store})
            with serve(handler, api_prefix="/api") as server:
                conn = http.client.HTTPConnection("127.0.0.1", server.port, timeout=10)
                conn.request("GET", "/api/files/events?ws=w1")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                self.assertEqual(read_sse_event(resp)[0], "ready")
                self.assertEqual(read_sse_event(resp)[0], "files")
                # 页面展开这一层才会登记它参与比对。
                response = json_call(server.base, "tree?ws=w1&path=sub")
                self.assertEqual(response[0], 200)
                time.sleep(1.2)
                (sub / "a.txt").write_text("two\n", "utf-8")
                while True:
                    event, data = read_sse_event(resp)
                    self.assertTrue(event, "事件流断了")
                    if event == "files" and "sub/a.txt" in json.loads(data)["paths"]:
                        break

                resp.close()
                conn.close()


class FilesWatchConfigTest(unittest.TestCase):
    """轮询监听读设置：忽略目录、开关与恢复后的重读。"""

    def test_ignore_change_takes_effect(self):
        with tempfile.TemporaryDirectory(prefix="idex-watch-") as td:
            root = Path(td) / "tree"
            sub = root / "sub"
            sub.mkdir(parents=True)
            (sub / "a.txt").write_text("one\n", "utf-8")
            settings = web.Settings(str(Path(td) / "settings.json"))
            settings.update({
                "values": {
                    "explorer.watch.interval": 200,
                    "explorer.watch.max_interval": 200,
                    "explorer.watch.ignore": ["sub"],
                }
            })
            watch = file_watch.FileWatch()
            box = watch.subscribe({"id": "w1", "root": str(root)}, settings)
            try:
                watch.touch("w1", sub, settings)
                time.sleep(0.5)
                (sub / "a.txt").write_text("two\n", "utf-8")
                time.sleep(0.5)
                self.assertTrue(box.empty())

                settings.update({"values": {"explorer.watch.ignore": []}})
                event = box.get(timeout=3)
                self.assertEqual(event["paths"], ["sub"])
            finally:
                watch.unsubscribe("w1", box)

    def test_disabled_watch_pauses_and_resumes_with_reload(self):
        with tempfile.TemporaryDirectory(prefix="idex-watch-") as td:
            root = Path(td) / "tree"
            root.mkdir()
            settings = web.Settings(str(Path(td) / "settings.json"))
            settings.update({
                "values": {
                    "explorer.watch.enabled": False,
                    "explorer.watch.interval": 200,
                    "explorer.watch.max_interval": 200,
                }
            })
            watch = file_watch.FileWatch()
            box = watch.subscribe({"id": "w1", "root": str(root)}, settings)
            try:
                (root / "a.txt").write_text("one\n", "utf-8")
                time.sleep(0.4)
                self.assertTrue(box.empty())

                settings.update({"values": {"explorer.watch.enabled": True}})
                self.assertEqual(box.get(timeout=3)["paths"], [])
                time.sleep(0.4)
                (root / "b.txt").write_text("two\n", "utf-8")
                event = box.get(timeout=3)
                self.assertEqual(event["paths"], ["b.txt"])
            finally:
                watch.unsubscribe("w1", box)


if __name__ == "__main__":
    unittest.main()
