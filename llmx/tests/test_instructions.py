# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\test_instructions.py
# @Description: 

"""通用指令文件的读取、保存与备份。
"""

import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "llmx" / "src"))

from llmx import instructions


class InstructionsTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)
        self.path = self.root / "nested" / "AGENTS.md"
        self.backups = self.root / "backups"

    def test_read_missing_returns_empty(self):
        data = instructions.read(self.path)
        self.assertEqual(data["path"], str(self.path))
        self.assertFalse(data["exists"])
        self.assertEqual(data["text"], "")
        self.assertEqual(data["size"], 0)

    def test_write_creates_file(self):
        text = "# 规则\n\n不要编译。\n"
        data = instructions.write(self.path, text, self.backups)
        self.assertEqual(self.path.read_text(encoding="utf-8"), text)
        self.assertEqual(data["size"], len(text.encode("utf-8")))
        self.assertIsNone(data["backup"])
        self.assertEqual(instructions.read(self.path)["text"], text)

    def test_write_backs_up_existing_file(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text("旧内容\n", encoding="utf-8")
        data = instructions.write(self.path, "新内容\n", self.backups)
        backup = Path(data["backup"])
        self.assertEqual(backup.read_text(encoding="utf-8"), "旧内容\n")
        self.assertEqual(self.path.read_text(encoding="utf-8"), "新内容\n")

    def test_backups_keep_latest_twenty(self):
        for index in range(25):
            instructions.write(self.path, f"内容 {index}\n", self.backups)
        backups = sorted(self.backups.glob("AGENTS.md.*.bak"))
        self.assertEqual(len(backups), 20)

    def test_write_rejects_unencodable_text_without_truncating(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text("旧内容\n", encoding="utf-8")
        with self.assertRaises(instructions.InstructionError):
            instructions.write(self.path, "\ud800", self.backups)
        self.assertEqual(self.path.read_text(encoding="utf-8"), "旧内容\n")

    def test_read_non_utf8_raises_instruction_error(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_bytes(b"\xff\xfe\n")
        with self.assertRaises(instructions.InstructionError):
            instructions.read(self.path)

    def test_write_rejects_non_text(self):
        with self.assertRaises(instructions.InstructionError):
            instructions.write(self.path, 123, self.backups)


if __name__ == "__main__":
    unittest.main(verbosity=2)
