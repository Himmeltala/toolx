#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-06 14:25:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-06 14:25:00
# @FilePath: \lib\exts\idex\symbols-ext\tests\test_symbols.py
# @Description: 跨文件符号扫描的回归：常见声明、查询过滤、跳过目录与结果上限。

import importlib.util
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / "backend" / "index.py"

spec = importlib.util.spec_from_file_location("symbols_ext_backend", BACKEND)
assert spec and spec.loader
symbols = importlib.util.module_from_spec(spec)
spec.loader.exec_module(symbols)


class Store:
    def __init__(self, root):
        self.root = str(root)

    def find(self, ws_id):
        return {"id": ws_id, "root": self.root} if ws_id == "w" else None


class Handler:
    def __init__(self, root):
        self.store = Store(root)


def query(**extra):
    return {key: [value] for key, value in extra.items()}


class SymbolsTest(unittest.TestCase):
    def make_tree(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "src").mkdir()
        (root / "src" / "a.js").write_text(
            "export function alpha() {}\nclass Beta {}\nconst gamma = () => {}\n",
            "utf-8",
        )
        (root / "src" / "b.py").write_text("def delta():\n    pass\nclass Echo:\n    pass\n", "utf-8")
        (root / "src" / "c.ts").write_text("export interface Zeta {}\n", "utf-8")
        skipped = root / "node_modules" / "pkg"
        skipped.mkdir(parents=True)
        (skipped / "ignored.js").write_text("function nope() {}\n", "utf-8")
        return root

    def scan(self, root, **extra):
        return symbols.scan_symbols(Handler(root), "GET", query(ws="w", **extra), None)

    def test_common_declarations_found(self):
        root = self.make_tree()
        names = {row["name"] for row in self.scan(root)["symbols"]}
        self.assertTrue({"alpha", "Beta", "gamma", "delta", "Echo", "Zeta"} <= names)
        self.assertNotIn("nope", names)

    def test_query_filters_name_and_path(self):
        root = self.make_tree()
        by_name = [row["name"] for row in self.scan(root, query="echo")["symbols"]]
        self.assertEqual(by_name, ["Echo"])
        by_path = [row["name"] for row in self.scan(root, query="b.py")["symbols"]]
        self.assertEqual(sorted(by_path), ["Echo", "delta"])

    def test_max_limits_results(self):
        root = self.make_tree()
        result = self.scan(root, max="2")
        self.assertEqual(len(result["symbols"]), 2)
        self.assertTrue(result["truncated"])

    def test_zero_based_line_and_character(self):
        root = self.make_tree()
        rows = self.scan(root, query="alpha")["symbols"]
        self.assertEqual(rows[0]["path"], "src/a.js")
        self.assertEqual(rows[0]["line"], 0)
        self.assertEqual(rows[0]["character"], len("export function "))

    def test_missing_workspace(self):
        result = symbols.scan_symbols(Handler("/tmp"), "GET", query(ws="nope"), None)
        self.assertEqual(result["symbols"], [])
        self.assertTrue(result["error"])


if __name__ == "__main__":
    unittest.main()
