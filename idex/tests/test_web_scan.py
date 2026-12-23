# @Author: Himmeltala
# @Date: 2026-12-14 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-23 23:59:00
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

    def test_groups_record_real_directory_and_reuse_when_scanning_subdir(self):
        scan = self.root / "A"
        git_init(scan / "B" / "C" / "工程一")
        web._scan_workspaces(self.handler, {"root": str(scan)})
        nodes = self.groups.nodes()
        group_b = group_id(nodes, "B")
        group_c = group_id(nodes, "C", group_b)
        by_id = {node["id"]: node for node in nodes}
        self.assertEqual(by_id[group_b]["path"], str(scan / "B"))
        self.assertEqual(by_id[group_c]["path"], str(scan / "B" / "C"))

        git_init(scan / "B" / "C" / "工程二")
        git_init(scan / "B" / "C" / "D" / "工程三")
        result = web._scan_workspaces(self.handler, {"root": str(scan / "B" / "C")})
        self.assertEqual(result["added"], 2)
        self.assertEqual(result["existing"], 1)
        nodes = self.groups.nodes()
        self.assertEqual(len([n for n in nodes if n["kind"] == "group" and n["name"] == "C"]), 1)
        by_id = {node["id"]: node for node in nodes}
        group_d = group_id(nodes, "D", group_c)
        self.assertEqual(by_id[group_d]["path"], str(scan / "B" / "C" / "D"))
        roots_by_id = {item["id"]: item["root"] for item in self.store.load()}
        parents = {
            roots_by_id[node["id"]]: node["parent"]
            for node in nodes if node["kind"] == "ws"
        }
        self.assertEqual(parents[str(scan / "B" / "C" / "工程一")], group_c)
        self.assertEqual(parents[str(scan / "B" / "C" / "工程二")], group_c)
        self.assertEqual(parents[str(scan / "B" / "C" / "D" / "工程三")], group_d)

    def test_rescan_directory_keeps_real_directory_hierarchy(self):
        parent = self.root / "上层"
        scan = parent / "A"
        git_init(scan / "B" / "C" / "工程一")
        web._scan_workspaces(self.handler, {"root": str(parent)})
        nodes = self.groups.nodes()
        group_a = group_id(nodes, "A")
        group_b = group_id(nodes, "B", group_a)
        group_c = group_id(nodes, "C", group_b)
        by_root = {item["root"]: item["id"] for item in self.store.load()}
        first_id = by_root[str(scan / "B" / "C" / "工程一")]
        next(node for node in nodes if node["kind"] == "ws" and node["id"] == first_id)["parent"] = group_a

        git_init(scan / "B" / "C" / "工程二")
        result = web._scan_workspaces(self.handler, {"root": str(scan)})
        self.assertEqual(result["added"], 1)
        self.assertEqual(result["existing"], 1)
        nodes = self.groups.nodes()
        self.assertEqual(len([n for n in nodes if n["kind"] == "group" and n["name"] == "C"]), 1)
        by_root = {item["root"]: item["id"] for item in self.store.load()}
        parents = {
            roots: next(node["parent"] for node in nodes if node["kind"] == "ws" and node["id"] == ws_id)
            for roots, ws_id in by_root.items()
        }
        self.assertEqual(parents[str(scan / "B" / "C" / "工程一")], group_c)
        self.assertEqual(parents[str(scan / "B" / "C" / "工程二")], group_c)

    def test_manual_group_without_path_is_not_bound_by_scan(self):
        scan = self.root / "A"
        git_init(scan / "C" / "工程")
        self.groups.set([{"kind": "group", "id": "manual", "name": "C", "parent": ""}])
        web._scan_workspaces(self.handler, {"root": str(scan)})
        nodes = self.groups.nodes()
        manual = next(node for node in nodes if node["id"] == "manual")
        self.assertNotIn("path", manual)
        groups_c = [node for node in nodes if node["kind"] == "group" and node["name"] == "C"]
        self.assertEqual(len(groups_c), 2)


if __name__ == "__main__":
    unittest.main()
