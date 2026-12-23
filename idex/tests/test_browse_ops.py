#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\tests\test_browse_ops.py
# @Description: 资源管理器的增删改：新建、改名、删除，已纳管的要走 svn 与 git，未纳管的直接动磁盘。

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
SERVER = HERE.parent / "src" / "idex" / "web" / "server.py"

sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "services"))
from testkit import json_call, load_module, serve

web = load_module("idex_browse_ops", SERVER)

ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="Alice",
    GIT_AUTHOR_EMAIL="a@example.com",
    GIT_COMMITTER_NAME="Alice",
    GIT_COMMITTER_EMAIL="a@example.com",
)


def run(args, cwd=None):
    cp = subprocess.run(args, cwd=cwd, capture_output=True, text=True, env=ENV)
    if cp.returncode != 0:
        raise RuntimeError("%s 失败：%s" % (" ".join(args), cp.stderr.strip()))
    return cp.stdout


def open_ws(base, root):
    """起一个临时服务并把它下面的目录登记成工作区，返回 (server, 工作区 id)。"""
    store = web.Workspaces(Path(base) / "state.json")
    item = store.add(str(root))
    handler = type(
        "BrowseOpsHandler",
        (web.Handler,),
        {"store": store, "groups": web.LayoutStore(Path(base) / "groups.json")},
    )
    server = serve(handler, static=base, api_prefix="/api")
    return server, item["id"]


class PlainDirOps(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "root"
        self.root.mkdir()
        (self.root / "a.txt").write_text("a\n", "utf-8")
        self.server, self.ws = open_ws(self.tmp.name, self.root)
        self.base = self.server.base

    def tearDown(self):
        self.server.shutdown()
        self.tmp.cleanup()

    def call(self, route, body):
        return json_call(self.base, route, {"ws": self.ws, **body})

    def test_create_dir_and_file(self):
        status, data = self.call("/mkdir", {"dir": "", "name": "新目录"})
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "新目录")
        self.assertEqual(data["type"], "dir")
        self.assertTrue((self.root / "新目录").is_dir())

        status, data = self.call("/newfile", {"dir": "新目录", "name": "说明.md"})
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "新目录/说明.md")
        self.assertEqual((self.root / "新目录" / "说明.md").read_text("utf-8"), "")

    def test_create_rejects_bad_or_existing_names(self):
        for name in ("", ".", "..", "a/b", "a\\b"):
            status, data = self.call("/mkdir", {"dir": "", "name": name})
            self.assertEqual(status, 400, name)
        status, data = self.call("/newfile", {"dir": "", "name": "a.txt"})
        self.assertEqual(status, 409, data)
        self.assertEqual((self.root / "a.txt").read_text("utf-8"), "a\n")

    def upload(self, dir, name, data, overwrite=False, mkdirs=False):
        extra = "".join(
            flag for flag, on in (("&overwrite=1", overwrite), ("&mkdirs=1", mkdirs)) if on
        )
        url = "%s/upload?ws=%s&dir=%s&name=%s%s" % (
            self.base,
            self.ws,
            quote(dir),
            quote(name),
            extra,
        )
        req = urllib.request.Request(url, data=data, method="POST")
        try:
            with urllib.request.urlopen(req) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read().decode("utf-8"))

    def test_upload_writes_raw_bytes(self):
        payload = b"hello\x00world\xff"
        status, data = self.upload("", "a.bin", payload)
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "a.bin")
        self.assertEqual(data["size"], len(payload))
        self.assertEqual((self.root / "a.bin").read_bytes(), payload)

        status, data = self.call("/mkdir", {"dir": "", "name": "上传目录"})
        self.assertEqual(status, 200, data)
        status, data = self.upload("上传目录", "说明.md", "中文".encode("utf-8"))
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "上传目录/说明.md")
        self.assertEqual((self.root / "上传目录" / "说明.md").read_text("utf-8"), "中文")

    def test_upload_creates_missing_dirs(self):
        # 从资源管理器拖一整个目录进来：里面的层在工作副本里还没有，上传时顺手建出来。
        status, data = self.upload("资料/图/备份", "a.png", b"png", mkdirs=True)
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "资料/图/备份/a.png")
        self.assertEqual((self.root / "资料" / "图" / "备份" / "a.png").read_bytes(), b"png")

        # 不带 mkdirs 时还是老样子：目录不存在就报 404，不会凭空建出来。
        status, data = self.upload("还没建过的目录", "b.txt", b"x")
        self.assertEqual(status, 404, data)
        self.assertFalse((self.root / "还没建过的目录").exists())

    def test_upload_with_mkdirs_still_checks_the_path(self):
        status, data = self.upload("../escape", "a.txt", b"x", mkdirs=True)
        self.assertEqual(status, 400, data)
        self.assertFalse((Path(self.root).parent / "escape").exists())

        # 名字里带分隔符的照旧挡回来，即便目录是补建的。
        status, data = self.upload("资料", "a/b.txt", b"x", mkdirs=True)
        self.assertEqual(status, 400, data)
        self.assertFalse((self.root / "资料").exists())

    def test_mkdir_can_make_missing_parents(self):
        status, data = self.call("/mkdir", {"dir": "", "name": "顶层"})
        self.assertEqual(status, 200, data)

        status, data = self.call("/mkdir", {"dir": "顶层/中间", "name": "里层", "parents": 1})
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "顶层/中间/里层")
        self.assertTrue((self.root / "顶层" / "中间" / "里层").is_dir())

        # 已经有的层级不动，同名依旧拒绝。
        status, data = self.call("/mkdir", {"dir": "顶层/中间", "name": "里层", "parents": 1})
        self.assertEqual(status, 409, data)

        # 不带 parents 时缺层就是缺层：报 404，不越权建目录。
        status, data = self.call("/mkdir", {"dir": "顶层/没有的层", "name": "里层"})
        self.assertEqual(status, 404, data)
        self.assertFalse((self.root / "顶层" / "没有的层").exists())

        status, data = self.call("/mkdir", {"dir": "../escape", "name": "里层", "parents": 1})
        self.assertEqual(status, 400, data)
        self.assertFalse((Path(self.root).parent / "escape").exists())

    def test_upload_conflict_and_overwrite(self):
        (self.root / "existing.txt").write_text("old", encoding="utf-8")
        status, data = self.upload("", "existing.txt", b"new")
        self.assertEqual(status, 409, data)
        self.assertEqual((self.root / "existing.txt").read_text("utf-8"), "old")

        status, data = self.upload("", "existing.txt", b"new", overwrite=True)
        self.assertEqual(status, 200, data)
        self.assertEqual((self.root / "existing.txt").read_text("utf-8"), "new")

    def test_upload_has_no_size_cap(self):
        # 曾经有 512 MB 的硬上限，现在不设；超过旧上限的长度照样往下读，
        # 只会因为流里没那么多字节而中断，不再被大小挡回来。
        from browse_fs import save_upload
        import io

        with self.assertRaises(web.ApiError) as caught:
            save_upload(str(self.root), "", "big.bin", io.BytesIO(b""), 600 * 1024 * 1024)
        self.assertEqual(caught.exception.status, 400)
        self.assertIn("上传中断", caught.exception.message)
        self.assertFalse((self.root / "big.bin").exists())

    def test_upload_rejects_when_disk_cannot_hold_file(self):
        # 唯一的拦截条件换成"目标盘放不下"，避免把盘写满。
        from browse_fs import save_upload
        import io
        from unittest import mock

        with mock.patch("browse_fs.shutil.disk_usage", return_value=mock.Mock(free=1024)):
            with self.assertRaises(web.ApiError) as caught:
                save_upload(str(self.root), "", "big.bin", io.BytesIO(b"x"), 4096)
        self.assertEqual(caught.exception.status, 413)
        self.assertIn("放不下", caught.exception.message)
        self.assertFalse((self.root / "big.bin").exists())

    def test_upload_rejects_empty_and_bad_names(self):
        status, data = self.upload("", "empty.txt", b"")
        self.assertEqual(status, 400, data)
        self.assertFalse((self.root / "empty.txt").exists())

        for name in ("../escape.txt", "a/b.txt", "."):
            status, data = self.upload("", name, b"x")
            self.assertEqual(status, 400, data)
        self.assertFalse((Path(self.root).parent / "escape.txt").exists())

    def test_move_file_and_dir(self):
        (self.root / "a.txt").write_text("hello", encoding="utf-8")
        (self.root / "sub").mkdir()
        status, data = self.call("/move", {"path": "a.txt", "dir": "sub"})
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "sub/a.txt")
        self.assertTrue((self.root / "sub" / "a.txt").is_file())

        (self.root / "sub" / "inner").mkdir()
        status, data = self.call("/move", {"path": "sub/inner", "dir": ""})
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "inner")
        self.assertTrue((self.root / "inner").is_dir())

    def test_move_rejects_self_subtree_and_conflict(self):
        (self.root / "dir").mkdir()
        (self.root / "dir" / "inner").mkdir()
        status, data = self.call("/move", {"path": "dir", "dir": "dir"})
        self.assertEqual(status, 400, data)
        status, data = self.call("/move", {"path": "dir", "dir": "dir/inner"})
        self.assertEqual(status, 400, data)
        (self.root / "a.txt").write_text("x", encoding="utf-8")
        status, data = self.call("/move", {"path": "a.txt", "dir": "dir"})
        self.assertEqual(status, 200, data)
        (self.root / "b.txt").write_text("y", encoding="utf-8")
        (self.root / "dir" / "b.txt").write_text("old", encoding="utf-8")
        status, data = self.call("/move", {"path": "b.txt", "dir": "dir"})
        self.assertEqual(status, 409, data)
        # 根目录不能移动，原地放也不动。
        status, data = self.call("/move", {"path": "", "dir": "dir"})
        self.assertIn(status, (400, 403), data)

    def test_stat_reports_basic_metadata(self):
        target = self.root / "meta.txt"
        target.write_text("hello", encoding="utf-8")
        os.chmod(target, 0o640)
        status, data = json_call(self.base, "/stat?ws=%s&path=meta.txt" % self.ws)
        self.assertEqual(status, 200, data)
        self.assertEqual(data["name"], "meta.txt")
        self.assertEqual(data["type"], "file")
        self.assertEqual(data["size"], 5)
        self.assertEqual(data["mode"], "0640")
        self.assertEqual(data["mode_text"], "-rw-r-----")
        self.assertGreater(data["mtime"], 0)
        self.assertTrue(data["owner"])
        self.assertTrue(data["group"])

        status, data = json_call(self.base, "/stat?ws=%s" % self.ws)
        self.assertEqual(status, 200, data)
        self.assertEqual(data["type"], "dir")
        self.assertIsNone(data["size"])

        os.symlink("meta.txt", self.root / "link.txt")
        status, data = json_call(self.base, "/stat?ws=%s&path=link.txt" % self.ws)
        self.assertEqual(status, 200, data)
        self.assertEqual(data["type"], "link")
        self.assertEqual(data["link_target"], "meta.txt")
        self.assertTrue(data["mode_text"].startswith("l"))

        status, data = json_call(self.base, "/stat?ws=%s&path=../x" % self.ws)
        self.assertEqual(status, 400, data)
        status, data = json_call(self.base, "/stat?ws=%s&path=missing.txt" % self.ws)
        self.assertEqual(status, 404, data)

    def test_rename_then_delete(self):
        status, data = self.call("/rename", {"path": "a.txt", "name": "b.txt"})
        self.assertEqual(status, 200, data)
        self.assertEqual(data["path"], "b.txt")
        self.assertFalse((self.root / "a.txt").exists())
        self.assertEqual((self.root / "b.txt").read_text("utf-8"), "a\n")

        status, data = self.call("/delete", {"path": "b.txt"})
        self.assertEqual(status, 200, data)
        self.assertFalse((self.root / "b.txt").exists())

    def test_rename_rejects_existing_target(self):
        (self.root / "b.txt").write_text("b\n", "utf-8")
        status, data = self.call("/rename", {"path": "a.txt", "name": "b.txt"})
        self.assertEqual(status, 409, data)
        self.assertTrue((self.root / "a.txt").exists())

    def test_delete_dir_removes_contents(self):
        (self.root / "d").mkdir()
        (self.root / "d" / "x.txt").write_text("x\n", "utf-8")
        status, data = self.call("/delete", {"path": "d"})
        self.assertEqual(status, 200, data)
        self.assertFalse((self.root / "d").exists())

    def test_refuses_root_and_missing_targets(self):
        status, _ = self.call("/delete", {"path": ""})
        self.assertEqual(status, 400)
        status, _ = self.call("/rename", {"path": "", "name": "x"})
        self.assertEqual(status, 400)
        status, _ = self.call("/newfile", {"dir": "nope", "name": "x"})
        self.assertEqual(status, 404)


@unittest.skipUnless(shutil.which("git"), "没装 git")
class GitOps(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.repo = base / "repo"
        run(["git", "init", "-q", "-b", "main", str(self.repo)])
        (self.repo / "a.txt").write_text("a\n", "utf-8")
        (self.repo / "d").mkdir()
        (self.repo / "d" / "x.txt").write_text("x\n", "utf-8")
        run(["git", "add", "-A"], cwd=self.repo)
        run(["git", "commit", "-qm", "init"], cwd=self.repo)
        (self.repo / "u.txt").write_text("u\n", "utf-8")
        (self.repo / "d" / "untracked.txt").write_text("n\n", "utf-8")
        self.server, self.ws = open_ws(self.tmp.name, self.repo)
        self.base = self.server.base

    def tearDown(self):
        self.server.shutdown()
        self.tmp.cleanup()

    def call(self, route, body):
        return json_call(self.base, route, {"ws": self.ws, **body})

    def status(self):
        return run(["git", "status", "--porcelain"], cwd=self.repo)

    def test_rename_tracked_uses_git_mv(self):
        status, data = self.call("/rename", {"path": "a.txt", "name": "b.txt"})
        self.assertEqual(status, 200, data)
        self.assertIn("R  a.txt -> b.txt", self.status())

    def test_rename_untracked_stays_untracked(self):
        status, data = self.call("/rename", {"path": "u.txt", "name": "v.txt"})
        self.assertEqual(status, 200, data)
        self.assertTrue((self.repo / "v.txt").exists())
        self.assertIn("?? v.txt", self.status())

    def test_delete_tracked_file_stages_removal(self):
        status, data = self.call("/delete", {"path": "a.txt"})
        self.assertEqual(status, 200, data)
        self.assertFalse((self.repo / "a.txt").exists())
        self.assertIn("D  a.txt", self.status())

    def test_delete_dir_takes_tracked_and_untracked(self):
        status, data = self.call("/delete", {"path": "d"})
        self.assertEqual(status, 200, data)
        self.assertFalse((self.repo / "d").exists())
        self.assertIn("D  d/x.txt", self.status())

    def test_new_file_is_not_added(self):
        status, data = self.call("/newfile", {"dir": "", "name": "n.md"})
        self.assertEqual(status, 200, data)
        self.assertIn("?? n.md", self.status())


class CopyOps(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.src = self.base / "src"
        self.dst = self.base / "dst"
        self.src.mkdir()
        self.dst.mkdir()
        (self.src / "a.txt").write_text("a\n", "utf-8")
        (self.src / "dir").mkdir()
        (self.src / "dir" / "b.txt").write_text("b\n", "utf-8")
        (self.dst / "out").mkdir()
        store = web.Workspaces(self.base / "state.json")
        self.src_ws = store.add(str(self.src))
        self.dst_ws = store.add(str(self.dst))
        handler = type(
            "BrowseCopyHandler",
            (web.Handler,),
            {"store": store, "groups": web.LayoutStore(self.base / "groups.json")},
        )
        self.server = serve(handler, static=self.tmp.name, api_prefix="/api")
        self.url = self.server.base

    def tearDown(self):
        self.server.shutdown()
        self.tmp.cleanup()

    def copy(self, paths, dir="", from_ws=None, to_ws=None):
        return json_call(
            self.url,
            "/copy",
            {
                "ws": (to_ws or self.dst_ws)["id"],
                "from_ws": (from_ws or self.src_ws)["id"],
                "paths": paths,
                "dir": dir,
            },
        )

    def test_copy_file_and_directory_across_workspaces(self):
        status, data = self.copy(["a.txt", "dir"], "out")
        self.assertEqual(status, 200, data)
        self.assertEqual([item["path"] for item in data["copied"]], ["out/a.txt", "out/dir"])
        self.assertEqual((self.dst / "out" / "a.txt").read_text("utf-8"), "a\n")
        self.assertEqual((self.dst / "out" / "dir" / "b.txt").read_text("utf-8"), "b\n")
        self.assertTrue((self.src / "a.txt").exists())

    def test_copy_rejects_conflict_and_self_copy(self):
        status, data = self.copy(["a.txt"], "out")
        self.assertEqual(status, 200, data)
        status, data = self.copy(["a.txt"], "out")
        self.assertEqual(status, 409, data)
        self.assertEqual((self.dst / "out" / "a.txt").read_text("utf-8"), "a\n")

        (self.src / "dir" / "inner").mkdir()
        status, data = self.copy(["dir"], "dir/inner", from_ws=self.src_ws, to_ws=self.src_ws)
        self.assertEqual(status, 400, data)
        self.assertFalse((self.src / "dir" / "inner" / "dir").exists())

    def test_copy_rejects_missing_source_and_bad_dir(self):
        status, data = self.copy(["missing.txt"], "out")
        self.assertEqual(status, 404, data)
        status, data = self.copy(["a.txt"], "../escape")
        self.assertEqual(status, 400, data)
        self.assertFalse((self.base / "escape").exists())


@unittest.skipUnless(shutil.which("svn") and shutil.which("svnadmin"), "没装 svn")
class SvnOps(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.repo = base / "repo"
        self.wc = base / "wc"
        run(["svnadmin", "create", str(self.repo)])
        self.url = "file://" + str(self.repo)
        run(["svn", "checkout", "-q", self.url, str(self.wc)])
        (self.wc / "a.txt").write_text("a\n", "utf-8")
        (self.wc / "d").mkdir()
        (self.wc / "d" / "x.txt").write_text("x\n", "utf-8")
        run(["svn", "add", "-q", "a.txt", "d"], cwd=self.wc)
        run(["svn", "commit", "-q", "-m", "init", "."], cwd=self.wc)
        (self.wc / "d" / "untracked.txt").write_text("n\n", "utf-8")
        self.server, self.ws = open_ws(self.tmp.name, self.wc)
        self.base = self.server.base

    def tearDown(self):
        self.server.shutdown()
        self.tmp.cleanup()

    def call(self, route, body):
        return json_call(self.base, route, {"ws": self.ws, **body})

    def status(self):
        return run(["svn", "status"], cwd=self.wc)

    def test_rename_tracked_uses_svn_mv(self):
        status, data = self.call("/rename", {"path": "a.txt", "name": "b.txt"})
        self.assertEqual(status, 200, data)
        self.assertFalse((self.wc / "a.txt").exists())
        self.assertTrue((self.wc / "b.txt").is_file())
        # svn mv 在 status 里表现为删一个、加一个带历史的，靠这两行确认历史跟过去了。
        text = self.status()
        self.assertIn("D       a.txt", text)
        self.assertIn("> moved from a.txt", text)

    def test_delete_tracked_uses_svn_rm(self):
        status, data = self.call("/delete", {"path": "a.txt"})
        self.assertEqual(status, 200, data)
        self.assertFalse((self.wc / "a.txt").exists())
        self.assertIn("D       a.txt", self.status())

    def test_delete_dir_takes_untracked_too(self):
        status, data = self.call("/delete", {"path": "d"})
        self.assertEqual(status, 200, data)
        self.assertFalse((self.wc / "d").exists())

    def test_new_file_stays_unversioned(self):
        status, data = self.call("/newfile", {"dir": "", "name": "n.md"})
        self.assertEqual(status, 200, data)
        self.assertIn("?       n.md", self.status())


if __name__ == "__main__":
    unittest.main(verbosity=2)
