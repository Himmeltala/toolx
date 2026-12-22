#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-06 14:40:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-22 21:25:36
# @FilePath: \idex\tests\test_browse_info.py
# @Description: 文件信息里的换行风格：LF 与 CRLF 各报各的，内容本身不被改写。

import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = HERE.parent / "src" / "idex" / "web"
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(WEB))

from browse_fs import browse_file_info
from server_common import view_options
from web import ApiError


class BrowseFileInfoTest(unittest.TestCase):
    def test_lf_file(self):
        with tempfile.TemporaryDirectory() as root:
            Path(root, "a.txt").write_text("one\ntwo\n", "utf-8")
            info = browse_file_info(root, "a.txt")
            self.assertEqual(info["newline"], "LF")
            self.assertEqual(info["text"], "one\ntwo\n")

    def test_preview_limit_can_be_configured(self):
        with tempfile.TemporaryDirectory() as root:
            Path(root, "a.txt").write_text("one\ntwo\n", "utf-8")
            with self.assertRaises(ApiError) as caught:
                browse_file_info(root, "a.txt", 4)
            self.assertEqual(caught.exception.status, 413)
            self.assertEqual(browse_file_info(root, "a.txt", 64)["text"], "one\ntwo\n")

    def test_view_options_follow_settings(self):
        class FakeSettings:
            def values(self):
                return {
                    "explorer.view.preview_max_kb": 16,
                    "explorer.view.diff_max_kb": 32,
                    "explorer.view.wide_line": 400,
                }

        self.assertEqual(
            view_options(FakeSettings()),
            {"preview_bytes": 16 * 1024, "diff_chars": 32 * 1024, "wide_line": 400},
        )
        self.assertEqual(
            view_options(None),
            {"preview_bytes": 512 * 1024, "diff_chars": 2048 * 1024, "wide_line": 2000},
        )

    def test_crlf_file(self):
        with tempfile.TemporaryDirectory() as root:
            Path(root, "b.txt").write_bytes(b"one\r\ntwo\r\n")
            info = browse_file_info(root, "b.txt")
            self.assertEqual(info["newline"], "CRLF")
            # 读取保持原样，归一化留给编辑器草稿。
            self.assertIn("\r\n", info["text"])


if __name__ == "__main__":
    unittest.main()
