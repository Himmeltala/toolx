#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-20 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-20 00:00:00
# @FilePath: \lib\exts\idex\workspace-watch-ext\tests\test_watch.py
# @Description: 工作副本巡检后端回归：忽略规则、Git 与 SVN 状态、未推送提交与错误隔离。

import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / "backend" / "index.py"
spec = importlib.util.spec_from_file_location("workspace_watch_backend", BACKEND)
assert spec and spec.loader
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)
IgnoreRules = watch.IgnoreRules

ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="Alice",
    GIT_AUTHOR_EMAIL="a@example.com",
    GIT_COMMITTER_NAME="Alice",
    GIT_COMMITTER_EMAIL="a@example.com",
)


def run(args, cwd=None):
    done = subprocess.run(args, cwd=cwd, capture_output=True, text=True, env=ENV)
    if done.returncode != 0:
        raise RuntimeError("%s 失败：%s" % (" ".join(args), done.stderr.strip()))
    return done.stdout


class Store:
    def __init__(self, workspaces):
        self._items = list(workspaces)

    def workspaces(self):
        return list(self._items)


class Handler:
    def __init__(self, workspaces):
        self.store = Store(workspaces)


def query(ignore=""):
    return {"ignore": [ignore]}


def item_of(result, ws_id="w"):
    return next((item for item in result["items"] if item["id"] == ws_id), None)


class IgnoreRulesTest(unittest.TestCase):
    def test_gitignore_style_matching(self):
        rules = IgnoreRules(
            "\n".join(
                [
                    "# 注释",
                    "*.log",
                    "!keep.log",
                    "build/",
                    "/root.txt",
                    "docs/**",
                    "a/**/b",
                ]
            )
        )
        self.assertTrue(rules.ignored("x.log"))
        self.assertTrue(rules.ignored("sub/x.log"))
        self.assertFalse(rules.ignored("keep.log"))
        self.assertFalse(rules.ignored("sub/keep.log"))
        self.assertTrue(rules.ignored("build", True))
        self.assertTrue(rules.ignored("build/out.txt"))
        self.assertTrue(rules.ignored("root.txt"))
        self.assertFalse(rules.ignored("sub/root.txt"))
        self.assertTrue(rules.ignored("docs/a/b.md"))
        self.assertFalse(rules.ignored("docs"))
        self.assertTrue(rules.ignored("a/b"))
        self.assertTrue(rules.ignored("a/x/y/b"))
        self.assertFalse(rules.ignored("docs.txt"))

    def test_ignored_parent_cannot_be_reincluded(self):
        rules = IgnoreRules("build/\n!build/keep.txt")
        self.assertTrue(rules.ignored("build/keep.txt"))

    def test_negating_parent_restores_children(self):
        rules = IgnoreRules("build/\n!build/")
        self.assertFalse(rules.ignored("build/out.txt"))


class GitWatchTest(unittest.TestCase):
    def make_repo(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        repo = Path(tmp.name) / "repo"
        run(["git", "init", "-q", "-b", "main", str(repo)])
        (repo / "a.txt").write_text("one\n", "utf-8")
        (repo / "b.txt").write_text("two\n", "utf-8")
        run(["git", "add", "-A"], cwd=repo)
        run(["git", "commit", "-qm", "first"], cwd=repo)
        return repo

    def test_clean_repo_not_listed(self):
        repo = self.make_repo()
        result = watch.check(Handler([{"id": "w", "root": str(repo), "vcs": "git", "alias": "演示"}]), "GET", query(), None)
        self.assertEqual(result["items"], [])
        self.assertEqual(result["errors"], [])
        self.assertGreater(result["checkedAt"], 0)

    def test_modified_and_untracked_with_ignore(self):
        repo = self.make_repo()
        (repo / "a.txt").write_text("one\nchanged\n", "utf-8")
        (repo / "new.txt").write_text("new\n", "utf-8")
        (repo / "debug.log").write_text("log\n", "utf-8")
        workspace = {"id": "w", "root": str(repo), "vcs": "git", "alias": "演示"}
        result = watch.check(Handler([workspace]), "GET", query("*.log"), None)
        self.assertEqual(result["errors"], [])
        item = item_of(result)
        self.assertIsNotNone(item)
        self.assertEqual(item["name"], "演示")
        self.assertEqual(item["uncommitted"], 2)
        self.assertEqual(item["counts"]["modified"], 1)
        self.assertEqual(item["counts"]["unversioned"], 1)
        self.assertEqual(item["unpushed"], 0)

        with_log = watch.check(Handler([workspace]), "GET", query(""), None)
        self.assertEqual(item_of(with_log)["uncommitted"], 3)

        kept_log = watch.check(Handler([workspace]), "GET", query("*.log\n!debug.log"), None)
        self.assertEqual(item_of(kept_log)["uncommitted"], 3)

    def test_ignore_directory(self):
        repo = self.make_repo()
        out = repo / "build"
        out.mkdir()
        (out / "gen.txt").write_text("x\n", "utf-8")
        workspace = {"id": "w", "root": str(repo), "vcs": "git"}
        ignored = watch.check(Handler([workspace]), "GET", query("build/"), None)
        self.assertEqual(ignored["items"], [])
        plain = watch.check(Handler([workspace]), "GET", query(""), None)
        self.assertEqual(item_of(plain)["uncommitted"], 1)

    def test_unpushed_commits_counted(self):
        repo = self.make_repo()
        remote = repo.parent / "remote.git"
        run(["git", "init", "--bare", "-q", str(remote)])
        run(["git", "remote", "add", "origin", str(remote)], cwd=repo)
        run(["git", "push", "-q", "-u", "origin", "main"], cwd=repo)
        (repo / "a.txt").write_text("one\ntwo\n", "utf-8")
        run(["git", "commit", "-qam", "second"], cwd=repo)
        workspace = {"id": "w", "root": str(repo), "vcs": "git"}
        result = watch.check(Handler([workspace]), "GET", query(), None)
        item = item_of(result)
        self.assertIsNotNone(item)
        self.assertEqual(item["uncommitted"], 0)
        self.assertEqual(item["unpushed"], 1)
        self.assertEqual(item["branch"], "main")
        self.assertEqual(item["upstream"], "origin/main")

    def test_workspace_subdirectory_uses_workspace_relative_path(self):
        repo = self.make_repo()
        sub = repo / "sub"
        sub.mkdir()
        (sub / "c.txt").write_text("c\n", "utf-8")
        run(["git", "add", "-A"], cwd=repo)
        run(["git", "commit", "-qm", "sub"], cwd=repo)
        (sub / "c.txt").write_text("c changed\n", "utf-8")
        workspace = {"id": "w", "root": str(sub), "vcs": "git"}
        result = watch.check(Handler([workspace]), "GET", query("c.txt"), None)
        self.assertEqual(result["items"], [])
        plain = watch.check(Handler([workspace]), "GET", query(""), None)
        self.assertEqual(item_of(plain)["uncommitted"], 1)


@unittest.skipUnless(shutil.which("svn") and shutil.which("svnadmin"), "需要 svn 与 svnadmin")
class SvnWatchTest(unittest.TestCase):
    def test_modified_and_unversioned_with_ignore(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        repo = base / "repo"
        wc = base / "wc"
        run(["svnadmin", "create", str(repo)])
        run(["svn", "checkout", "-q", "file://" + str(repo), str(wc)])
        (wc / "a.txt").write_text("one\n", "utf-8")
        run(["svn", "add", "-q", "a.txt"], cwd=wc)
        run(["svn", "commit", "-q", "--username", "Alice", "-m", "init", "."], cwd=wc)
        (wc / "a.txt").write_text("one\ntwo\n", "utf-8")
        (wc / "new.txt").write_text("new\n", "utf-8")
        extra = wc / "extra"
        extra.mkdir()
        (extra / "one.txt").write_text("one\n", "utf-8")
        workspace = {"id": "w", "root": str(wc), "vcs": "svn", "alias": "SVN 工程"}
        result = watch.check(Handler([workspace]), "GET", query("extra/"), None)
        self.assertEqual(result["errors"], [])
        item = item_of(result)
        self.assertIsNotNone(item)
        self.assertEqual(item["vcs"], "svn")
        self.assertEqual(item["counts"]["modified"], 1)
        self.assertEqual(item["counts"]["unversioned"], 1)
        self.assertEqual(item["uncommitted"], 2)

        plain = watch.check(Handler([workspace]), "GET", query(""), None)
        self.assertEqual(item_of(plain)["counts"]["unversioned"], 2)


class CheckRouteTest(unittest.TestCase):
    def test_missing_directory_reports_error_without_blocking_others(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        repo = Path(tmp.name) / "repo"
        run(["git", "init", "-q", "-b", "main", str(repo)])
        (repo / "a.txt").write_text("one\n", "utf-8")
        run(["git", "add", "-A"], cwd=repo)
        run(["git", "commit", "-qm", "first"], cwd=repo)
        (repo / "a.txt").write_text("one\ntwo\n", "utf-8")
        workspaces = [
            {"id": "gone", "root": str(Path(tmp.name) / "missing"), "vcs": "git"},
            {"id": "ok", "root": str(repo), "vcs": "git"},
            {"id": "plain", "root": str(tmp.name), "vcs": "none"},
        ]
        result = watch.check(Handler(workspaces), "GET", query(), None)
        self.assertEqual([item["id"] for item in result["items"]], ["ok"])
        self.assertEqual([item["id"] for item in result["errors"]], ["gone"])
        self.assertEqual(result["errors"][0]["error"].split("：")[0], "目录不存在")
        self.assertTrue(result["errors"][0]["missing"])

    def test_extension_declares_route(self):
        self.assertEqual(watch.extension["id"], "workspace-watch")
        self.assertEqual(watch.extension["apiVersion"], 3)
        self.assertIn("workspace-watch/check", watch.extension["contributes"]["routes.read"])


if __name__ == "__main__":
    unittest.main()
