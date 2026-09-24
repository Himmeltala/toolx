#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-05 23:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 23:30:00
# @FilePath: \lib\exts\idex\archive-ext\tests\test_archive.py
# @Description: 归档后端接口的回归：列目录、读条目、越界拒绝与上限截断。

import importlib.util
import io
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / "backend" / "index.py"

spec = importlib.util.spec_from_file_location("archive_ext_backend", BACKEND)
assert spec and spec.loader
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)


class Store:
    def __init__(self, root):
        self.root = str(root)

    def find(self, ws_id):
        return {"root": self.root} if ws_id == "w" else None


class Handler:
    def __init__(self, root):
        self.store = Store(root)


def query(**items):
    return {key: [str(value)] for key, value in items.items()}


class ArchiveTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.handler = Handler(self.root)

    def make_zip(self, name="a.zip"):
        path = self.root / name
        with zipfile.ZipFile(path, "w") as handle:
            handle.writestr("dir/", b"")
            handle.writestr("dir/hello.txt", "第一行\n第二行\n")
            handle.writestr("raw.bin", b"\xff\xfe\x00\x01")
            handle.writestr("pic.png", b"\x89PNG\r\n\x1a\n" + b"0" * 16)
        return path

    def make_tar(self, name="a.tar"):
        path = self.root / name
        with tarfile.open(path, "w") as handle:
            text = "tar text\n".encode("utf-8")
            info = tarfile.TarInfo("logs/app.log")
            info.size = len(text)
            info.mtime = 1700000000
            handle.addfile(info, io.BytesIO(text))
        return path

    def test_lists_zip_entries_with_flags(self):
        self.make_zip()
        data = archive.list_archive(self.handler, "GET", query(ws="w", path="a.zip"), {})
        self.assertNotIn("error", data)
        by_name = {item["name"]: item for item in data["entries"]}
        self.assertTrue(by_name["dir"]["dir"])
        self.assertFalse(by_name["dir/hello.txt"]["dir"])
        self.assertEqual(by_name["dir/hello.txt"]["size"], len("第一行\n第二行\n".encode("utf-8")))
        self.assertFalse(data["truncated"])

    def test_lists_tar_entries(self):
        self.make_tar()
        data = archive.list_archive(self.handler, "GET", query(ws="w", path="a.tar"), {})
        self.assertEqual([item["name"] for item in data["entries"]], ["logs/app.log"])
        self.assertEqual(data["entries"][0]["mtime"], 1700000000)

    def test_limit_marks_truncated(self):
        path = self.make_zip()
        entries, truncated = archive._list_zip(path, 2)
        self.assertEqual(len(entries), 2)
        self.assertTrue(truncated)

    def test_reads_text_and_image_entries(self):
        self.make_zip()
        text = archive.read_entry(
            self.handler, "GET", query(ws="w", path="a.zip", entry="dir/hello.txt"), {}
        )
        self.assertEqual(text["kind"], "text")
        self.assertIn("第二行", text["text"])

        image = archive.read_entry(self.handler, "GET", query(ws="w", path="a.zip", entry="pic.png"), {})
        self.assertEqual(image["kind"], "image")
        self.assertTrue(image["dataUrl"].startswith("data:image/png;base64,"))

        binary = archive.read_entry(self.handler, "GET", query(ws="w", path="a.zip", entry="raw.bin"), {})
        self.assertEqual(binary["kind"], "binary")

    def test_reads_tar_entry(self):
        self.make_tar()
        data = archive.read_entry(self.handler, "GET", query(ws="w", path="a.tar", entry="logs/app.log"), {})
        self.assertEqual(data["kind"], "text")
        self.assertEqual(data["text"], "tar text\n")

    def test_large_text_returns_too_large(self):
        path = self.root / "big.zip"
        with zipfile.ZipFile(path, "w") as handle:
            handle.writestr("big.txt", "x" * (16 * 1024 + 1))
        data = archive.read_entry(self.handler, "GET", query(ws="w", path="big.zip", entry="big.txt", text=16), {})
        self.assertEqual(data["kind"], "too-large")
        self.assertEqual(data["limit"], 16 * 1024)

    def test_rejects_path_outside_workspace(self):
        outside = Path(tempfile.gettempdir()) / "archive-ext-outside.zip"
        outside.write_bytes(b"PK\x05\x06" + b"\x00" * 18)
        self.addCleanup(lambda: outside.unlink(missing_ok=True))
        data = archive.list_archive(self.handler, "GET", query(ws="w", path="../archive-ext-outside.zip"), {})
        self.assertIn("error", data)
        self.assertIn("工作副本", data["error"])

    def test_missing_entry_reports_error(self):
        self.make_zip()
        data = archive.read_entry(self.handler, "GET", query(ws="w", path="a.zip", entry="nope.txt"), {})
        self.assertIn("error", data)
        self.assertIn("没有这个条目", data["error"])

    def test_unknown_workspace_reports_error(self):
        data = archive.list_archive(self.handler, "GET", query(ws="gone", path="a.zip"), {})
        self.assertIn("error", data)
        self.assertIn("工作区", data["error"])


if __name__ == "__main__":
    unittest.main()
