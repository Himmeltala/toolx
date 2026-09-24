#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-06 14:20:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-06 14:20:00
# @FilePath: \lib\exts\idex\blame-ext\tests\test_blame.py
# @Description: Git blame 后端的回归：逐行解析、越界路径与被跟踪状态。

import importlib.util
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / "backend" / "index.py"

spec = importlib.util.spec_from_file_location("blame_ext_backend", BACKEND)
assert spec and spec.loader
blame = importlib.util.module_from_spec(spec)
spec.loader.exec_module(blame)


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


class BlameTest(unittest.TestCase):
    def make_repo(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "a.js").write_text("const a = 1\nconst b = 2\n", "utf-8")
        env = dict(os.environ)
        env.update({
            "GIT_AUTHOR_NAME": "Alice",
            "GIT_AUTHOR_EMAIL": "alice@example.com",
            "GIT_COMMITTER_NAME": "Alice",
            "GIT_COMMITTER_EMAIL": "alice@example.com",
            "GIT_AUTHOR_DATE": "2024-01-02T03:04:05+0800",
            "GIT_COMMITTER_DATE": "2024-01-02T03:04:05+0800",
        })
        subprocess.run(["git", "init", "-q"], cwd=root, env=env, check=True)
        subprocess.run(["git", "add", "a.js"], cwd=root, env=env, check=True)
        subprocess.run(["git", "commit", "-qm", "init"], cwd=root, env=env, check=True)
        return root

    def test_lines_carry_author_and_number(self):
        root = self.make_repo()
        result = blame.blame(Handler(root), "GET", query(ws="w", path="a.js"), None)
        self.assertEqual(result.get("error", ""), "")
        rows = result["lines"]
        self.assertEqual([row["line"] for row in rows], [1, 2])
        self.assertEqual(rows[0]["author"], "Alice")
        self.assertEqual(len(rows[0]["hash"]), 40)
        self.assertGreater(rows[0]["time"], 0)

    def test_path_outside_workspace_rejected(self):
        root = self.make_repo()
        result = blame.blame(Handler(root), "GET", query(ws="w", path="../escape.js"), None)
        self.assertTrue(result["error"])
        self.assertEqual(result["lines"], [])

    def test_untracked_file_reports_error(self):
        root = self.make_repo()
        (root / "new.js").write_text("x\n", "utf-8")
        result = blame.blame(Handler(root), "GET", query(ws="w", path="new.js"), None)
        self.assertTrue(result["error"])

    def test_missing_workspace(self):
        result = blame.blame(Handler("/tmp"), "GET", query(ws="nope", path="a.js"), None)
        self.assertEqual(result["lines"], [])
        self.assertEqual(result["error"], "没有这个工作区")


if __name__ == "__main__":
    unittest.main()
