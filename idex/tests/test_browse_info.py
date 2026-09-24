#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-06 14:40:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-06 14:40:00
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


class BrowseFileInfoTest(unittest.TestCase):
    def test_lf_file(self):
        with tempfile.TemporaryDirectory() as root:
            Path(root, "a.txt").write_text("one\ntwo\n", "utf-8")
            info = browse_file_info(root, "a.txt")
            self.assertEqual(info["newline"], "LF")
            self.assertEqual(info["text"], "one\ntwo\n")

    def test_crlf_file(self):
        with tempfile.TemporaryDirectory() as root:
            Path(root, "b.txt").write_bytes(b"one\r\ntwo\r\n")
            info = browse_file_info(root, "b.txt")
            self.assertEqual(info["newline"], "CRLF")
            # 读取保持原样，归一化留给编辑器草稿。
            self.assertIn("\r\n", info["text"])


if __name__ == "__main__":
    unittest.main()
