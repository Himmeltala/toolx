# @Author: Himmeltala
# @Date: 2026-12-14 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-14 00:00:00
# @FilePath: \idex\tests\test_web_scan.py
# @Description: 扫描目录批量登记工作副本：找到工作副本就停下，父目录逐层建成分组。

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVER = HERE.parent / "src" / "idex" / "web" / "server.py"

sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "services"))
from testkit import load_module

web = load_module("idex_web_server_scan", SERVER)


class FakeHandler:
    def __init__(self, store, groups):
        self.store = store
        self.groups = groups

    def _check_write(self):
        pass


def git_init(path):
    path.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "init", "-q", str(path)], check=True, capture_output=True)


def group_id(nodes, name, parent=""):
    for node in nodes:
        if node["kind"] == "group" and node["name"] == name and node["parent"] == parent:
            return node["id"]
    return ""


class ScanRouteTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.store = web.Workspaces(self.root / "state.json")
        self.groups = web.LayoutStore(self.root / "groups.json")
        self.handler = FakeHandler(self.store, self.groups)

    def test_groups_follow_every_parent_directory(self):
        scan = self.root / "扫描根"
        git_init(scan / "省" / "项目" / "后端")
        result = web._scan_workspaces(self.handler, {"root": str(scan)})
        self.assertEqual(result["added"], 1)
        self.assertEqual(result["existing"], 0)

        nodes = self.groups.nodes()
        province = group_id(nodes, "省")
        project = group_id(nodes, "项目", province)
        self.assertTrue(province and project)
        ws = [node for node in nodes if node["kind"] == "ws"]
        self.assertEqual(len(ws), 1)
        self.assertEqual(ws[0]["parent"], project)

    def test_stops_at_working_copy(self):
        scan = self.root / "根"
        git_init(scan / "工程")
        git_init(scan / "工程" / "inner")
        web._scan_workspaces(self.handler, {"root": str(scan)})
        roots = [item["root"] for item in self.store.load()]
        self.assertEqual(roots, [str(scan / "工程")])

    def test_scan_root_itself_is_a_working_copy(self):
        git_init(self.root / "单独")
        web._scan_workspaces(self.handler, {"root": str(self.root / "单独")})
        nodes = self.groups.nodes()
        ws = [node for node in nodes if node["kind"] == "ws"]
        self.assertEqual(len(ws), 1)
        self.assertEqual(ws[0]["parent"], "")

    def test_second_scan_keeps_existing_entries(self):
        scan = self.root / "扫描根"
        git_init(scan / "工程")
        web._scan_workspaces(self.handler, {"root": str(scan)})
        before = self.groups.nodes()
        result = web._scan_workspaces(self.handler, {"root": str(scan)})
        self.assertEqual(result["added"], 0)
        self.assertEqual(result["existing"], 1)
        self.assertEqual(self.groups.nodes(), before)


if __name__ == "__main__":
    unittest.main()
