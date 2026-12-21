# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-11-26 09:29:54
# @FilePath: \idex\tests\test_web_tools.py
# @Description: 工作区记录的回归：工具映射的登记、读取、删除，以及移出列表后记录留给还开着的终端用。

import sys, tempfile, unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path[:0] = [
    str(REPO / "lib" / "py-shared" / "commons"),
    str(REPO / "lib" / "py-shared" / "services"),
    str(REPO / "idex" / "src" / "idex" / "web"),
]
from server_stores import FORGOTTEN_MAX, Workspaces
from web import ApiError

class ToolsMapTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.store = Workspaces(Path(self.tmp.name) / "state.json")

    def test_tools_round_trip(self):
        root = self.tmp.name
        item = self.store.add(root, tools={"node": {"root": root, "id": "abc123"}})
        self.assertEqual(self.store.tools(item["id"])["node"]["id"], "abc123")
        self.assertEqual(
            self.store.workspaces()[0]["tools"],
            {"node": {"root": root, "id": "abc123"}},
        )

    def test_missing_tools_is_null_for_legacy(self):
        item = self.store.add(self.tmp.name)
        self.assertEqual(self.store.tools(item["id"]), {})
        self.assertIsNone(self.store.workspaces()[0]["tools"])

    def test_add_existing_with_tools_replaces(self):
        root = self.tmp.name
        item = self.store.add(root, tools={"node": {"root": root, "id": "old"}})
        self.store.add(root, tools={"node": {"root": root, "id": "new"}})
        self.assertEqual(self.store.tools(item["id"])["node"]["id"], "new")

    def test_add_existing_without_tools_keeps(self):
        root = self.tmp.name
        item = self.store.add(root, tools={"node": {"root": root, "id": "keep"}})
        self.store.add(root)
        self.assertEqual(self.store.tools(item["id"])["node"]["id"], "keep")

    def test_set_tools_replaces_whole_block(self):
        item = self.store.add(self.tmp.name)
        first = {
            "node": {"root": "/n", "id": "n1"},
            "jvm": {"root": "/j", "kind": "maven", "id": "j1"},
        }
        self.store.set_tools(item["id"], first)
        self.assertEqual(self.store.tools(item["id"]), first)
        second = {"jvm": {"root": "/j2", "kind": "gradle", "id": "j2"}}
        self.store.set_tools(item["id"], second)
        self.assertEqual(self.store.tools(item["id"]), second)

    def test_set_tools_empty_clears(self):
        item = self.store.add(self.tmp.name)
        self.store.set_tools(item["id"], {"node": {"root": "/n", "id": "n1"}})
        self.store.set_tools(item["id"], {})
        self.assertEqual(self.store.tools(item["id"]), {})
        self.assertEqual(self.store.workspaces()[0]["tools"], {})

    def test_set_tools_unknown_workspace_is_404(self):
        with self.assertRaises(ApiError) as ctx:
            self.store.set_tools("nope", {})
        self.assertEqual(ctx.exception.status, 404)

    def test_remove_returns_item(self):
        item = self.store.add(self.tmp.name)
        self.assertEqual(self.store.remove(item["id"])["id"], item["id"])


class RemovedWorkspaceTest(unittest.TestCase):
    """移出列表：只从列表里撤掉，记录挪进已移出的，目录本身不动。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.store = Workspaces(Path(self.tmp.name) / "state.json")

    def test_remove_keeps_record_for_terminals(self):
        """移出列表只是不显示：目录还在，终端还要靠这条记录接着开。"""
        item = self.store.add(self.tmp.name)
        self.store.remove(item["id"])
        self.assertEqual(self.store.workspaces(), [])
        self.assertIsNone(self.store.find(item["id"]))
        known = self.store.known(item["id"])
        self.assertIsNotNone(known)
        self.assertEqual(known["root"], self.tmp.name)
        # 已移出的记录不进列表，也不带工具映射。
        self.assertNotIn("tools", known)

    def test_readd_same_dir_clears_forgotten_record(self):
        item = self.store.add(self.tmp.name)
        self.store.remove(item["id"])
        again = self.store.add(self.tmp.name)
        # 同一个目录加回来还是同一个 id，已移出的那条不再留着。
        self.assertEqual(again["id"], item["id"])
        self.assertEqual(self.store.forgotten(), [])
        self.assertEqual(len(self.store.workspaces()), 1)

    def test_forgotten_records_are_capped(self):
        ids = []
        for index in range(FORGOTTEN_MAX + 5):
            root = Path(self.tmp.name, "ws%02d" % index)
            root.mkdir()
            ids.append(self.store.remove(self.store.add(str(root))["id"])["id"])
        kept = self.store.forgotten()
        # 太旧的先掉，最近移出的留在里面。
        self.assertEqual([item["id"] for item in kept], ids[5:])
        self.assertIsNone(self.store.known(ids[0]))
        self.assertIsNotNone(self.store.known(ids[-1]))


if __name__ == "__main__":
    unittest.main()
