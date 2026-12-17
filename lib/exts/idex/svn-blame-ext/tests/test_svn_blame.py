#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-18 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-18 00:00:00
# @FilePath: \lib\exts\idex\svn-blame-ext\tests\test_svn_blame.py
# @Description: SVN blame 后端的回归：逐行解析、本地未提交行、越界路径与工作区类型。

import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[3] / "py-shared" / "commons"))
BACKEND = HERE.parent / "backend" / "index.py"

spec = importlib.util.spec_from_file_location("svn_blame_ext_backend", BACKEND)
assert spec and spec.loader
blame = importlib.util.module_from_spec(spec)
spec.loader.exec_module(blame)


class Store:
    def __init__(self, root, vcs="svn"):
        self.root = str(root)
        self.vcs = vcs

    def find(self, ws_id):
        return {"id": ws_id, "root": self.root, "vcs": self.vcs} if ws_id == "w" else None


class Handler:
    def __init__(self, root, vcs="svn"):
        self.store = Store(root, vcs)


def query(**extra):
    return {key: [value] for key, value in extra.items()}


class BlameTest(unittest.TestCase):
    def make_workcopy(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        repo = base / "repo"
        wc = base / "wc"
        subprocess.run(["svnadmin", "create", str(repo)], check=True)
        subprocess.run(["svn", "checkout", "-q", "file://" + str(repo), str(wc)], check=True)
        (wc / "a.txt").write_text("one\ntwo\n", "utf-8")
        subprocess.run(["svn", "add", "-q", "a.txt"], cwd=wc, check=True)
        subprocess.run(
            ["svn", "commit", "-q", "--username", "Alice", "-m", "init", "."],
            cwd=wc,
            check=True,
        )
        return wc

    def test_lines_carry_revision_author_and_time(self):
        wc = self.make_workcopy()
        result = blame.blame(Handler(wc), "GET", query(ws="w", path="a.txt"), None)
        self.assertEqual(result.get("error", ""), "")
        rows = result["lines"]
        self.assertEqual([row["line"] for row in rows], [1, 2])
        self.assertEqual([row["revision"] for row in rows], ["1", "1"])
        self.assertEqual(rows[0]["author"], "Alice")
        self.assertGreater(rows[0]["time"], 0)

    def test_local_uncommitted_line_has_no_revision(self):
        wc = self.make_workcopy()
        (wc / "a.txt").write_text("one\nTWO local\n", "utf-8")
        result = blame.blame(Handler(wc), "GET", query(ws="w", path="a.txt"), None)
        self.assertEqual(result.get("error", ""), "")
        rows = result["lines"]
        self.assertEqual(rows[1]["revision"], "")
        self.assertEqual(rows[1]["author"], "")
        self.assertEqual(rows[1]["time"], 0)

    def test_path_outside_workspace_rejected(self):
        wc = self.make_workcopy()
        result = blame.blame(Handler(wc), "GET", query(ws="w", path="../escape.txt"), None)
        self.assertTrue(result["error"])
        self.assertEqual(result["lines"], [])

    def test_git_workspace_rejected(self):
        result = blame.blame(Handler("/tmp", vcs="git"), "GET", query(ws="w", path="a.txt"), None)
        self.assertIn("SVN", result["error"])
        self.assertEqual(result["lines"], [])

    def test_missing_workspace(self):
        result = blame.blame(Handler("/tmp"), "GET", query(ws="nope", path="a.txt"), None)
        self.assertEqual(result["lines"], [])
        self.assertEqual(result["error"], "没有这个工作区")

    def test_extension_declares_route(self):
        self.assertEqual(blame.extension["id"], "svn-blame")
        self.assertEqual(blame.extension["apiVersion"], 3)
        self.assertIn("svn-blame/lines", blame.extension["contributes"]["routes.read"])


if __name__ == "__main__":
    unittest.main()
