# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-11-26 09:29:54
# @FilePath: \idex\tests\test_jvm_store.py
# @Description: JVM 分组与状态文件缓存：忘记工作区时清分组，外部改文件后缓存失效。

import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "idex" / "src" / "idex"))

from fileio import write_json
from engines.jvm.engine import App
from engines.jvm.store import KIND_MVN, Store


class GroupTest(unittest.TestCase):
    def test_forget_workspace_drops_its_group_node(self):
        with tempfile.TemporaryDirectory() as td:
            app = App(Path(td))
            ws = app.store.add(str(Path(td)), KIND_MVN)
            app.groups.set(
                [
                    {"kind": "group", "id": "g1", "name": "组", "parent": ""},
                    {"kind": "ws", "id": ws["id"], "parent": "g1"},
                ]
            )
            app.forget_workspace(ws["id"])
            self.assertEqual([node["id"] for node in app.groups.nodes()], ["g1"])


class StoreMemoTest(unittest.TestCase):
    def test_external_write_invalidates_cache(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "state.json"
            store = Store(path)
            write_json(path, {"workspaces": [{"id": "w1", "root": "/a", "alias": "旧"}]})
            self.assertEqual(store.find("w1")["alias"], "旧")

            # 模拟命令行另写一份：原子替换后 mtime 变，缓存要跟着失效。
            write_json(path, {"workspaces": [{"id": "w1", "root": "/a", "alias": "新"}]})
            os.utime(path, (time.time() + 1, time.time() + 1))
            self.assertEqual(store.find("w1")["alias"], "新")
            self.assertEqual(store.workspaces()[0]["alias"], "新")


if __name__ == "__main__":
    unittest.main()
