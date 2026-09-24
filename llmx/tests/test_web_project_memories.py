# @Author: Himmeltala
# @Date: 2026-12-01 09:36:49
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\test_web_project_memories.py
# @Description: 

"""项目持久记忆的回收站：移进、清单、撤回与彻底删除。
"""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "llmx" / "src"))

import testkit

from llmx import config as llmx_config
from llmx import memories as llmx_memories
from llmx import web as llmx_web

TITLE = "# 记忆\n"


class ProjectMemoryApiTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.home = Path(self._tmp.name)
        env = {key: value for key, value in os.environ.items() if not key.startswith("LLMX_")}
        env.update({"HOME": str(self.home), "XDG_CACHE_HOME": str(self.home / "cache")})
        patcher = mock.patch.dict(os.environ, env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.config = llmx_config.load()
        self.server = testkit.serve(llmx_web._make_handler(self.config), api_prefix="/api")
        self.addCleanup(self.server.shutdown)

    @property
    def memory_dir(self):
        return self.home / ".claude" / "projects"

    def write(self, project, name, text=TITLE):
        path = self.memory_dir / project / "memory" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def test_delete_moves_one_markdown_file(self):
        gone = self.write("p1", "MEMORY.md")
        kept = self.write("p1", "topic.md")

        status, body = testkit.json_call(
            self.server.base,
            "/claude/memories/delete",
            {"items": [{"project": "p1", "name": "MEMORY.md"}]},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["moved"], 1)
        self.assertFalse(gone.exists())
        self.assertTrue(kept.exists())

        garbage = Path(body["garbage"])
        self.assertEqual(garbage.name, "claude-memory")
        target = Path(body["files"][0]["to"])
        batch = target.relative_to(garbage).parts[0]
        self.assertRegex(batch, r"^\d{8}-\d{6}(-\d+)?$")
        rel = target.relative_to(garbage).as_posix().split("/", 1)[1]
        self.assertEqual(rel, "p1/memory/MEMORY.md")

    def test_missing_file_is_ignored_and_empty_selection_rejected(self):
        status, body = testkit.json_call(
            self.server.base,
            "/claude/memories/delete",
            {"items": [{"project": "p1", "name": "gone.md"}]},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["moved"], 0)

        status, _ = testkit.json_call(
            self.server.base, "/claude/memories/delete", {"items": []}
        )
        self.assertEqual(status, 400)

    def test_garbage_lists_memory_files(self):
        text = "# 记忆\n\n内容\n"
        self.write("p1", "MEMORY.md", text=text)
        testkit.json_call(
            self.server.base,
            "/claude/memories/delete",
            {"items": [{"project": "p1", "name": "MEMORY.md"}]},
        )

        status, body = testkit.json_call(self.server.base, "/claude/memories/garbage")
        self.assertEqual(status, 200, body)
        self.assertEqual(len(body["files"]), 1)
        row = body["files"][0]
        self.assertEqual(row["name"], "MEMORY.md")
        self.assertEqual(row["project"], "p1")
        self.assertEqual(row["files"], 1)
        self.assertEqual(row["size"], len(text.encode("utf-8")))
        self.assertRegex(row["moved"], r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$")
        self.assertTrue(row["restorable"])
        self.assertTrue(body["dir"].endswith("claude-memory"))

    def test_restore_moves_file_back(self):
        path = self.write("p1", "MEMORY.md")
        testkit.json_call(
            self.server.base,
            "/claude/memories/delete",
            {"items": [{"project": "p1", "name": "MEMORY.md"}]},
        )
        _, body = testkit.json_call(self.server.base, "/claude/memories/garbage")
        key = body["files"][0]["id"]

        status, data = testkit.json_call(
            self.server.base, "/claude/memories/restore", {"ids": [key]}
        )
        self.assertEqual(status, 200, data)
        self.assertEqual(data["restored"], 1)
        self.assertTrue(path.exists())

        _, body = testkit.json_call(self.server.base, "/claude/memories/garbage")
        self.assertEqual(body["files"], [])

    def test_restore_refuses_to_overwrite(self):
        path = self.write("p1", "MEMORY.md")
        testkit.json_call(
            self.server.base,
            "/claude/memories/delete",
            {"items": [{"project": "p1", "name": "MEMORY.md"}]},
        )
        _, body = testkit.json_call(self.server.base, "/claude/memories/garbage")
        key = body["files"][0]["id"]
        path.write_text("# 新内容\n", encoding="utf-8")

        status, _ = testkit.json_call(
            self.server.base, "/claude/memories/restore", {"ids": [key]}
        )
        self.assertEqual(status, 400)
        self.assertEqual(path.read_text(encoding="utf-8"), "# 新内容\n")
        _, body = testkit.json_call(self.server.base, "/claude/memories/garbage")
        self.assertEqual(len(body["files"]), 1)

    def test_purge_removes_file_for_good(self):
        path = self.write("p1", "MEMORY.md")
        testkit.json_call(
            self.server.base,
            "/claude/memories/delete",
            {"items": [{"project": "p1", "name": "MEMORY.md"}]},
        )
        _, body = testkit.json_call(self.server.base, "/claude/memories/garbage")
        key = body["files"][0]["id"]

        status, data = testkit.json_call(
            self.server.base, "/claude/memories/purge", {"ids": [key]}
        )
        self.assertEqual(status, 200, data)
        self.assertEqual(data["removed"], 1)
        self.assertFalse(path.exists())
        _, body = testkit.json_call(self.server.base, "/claude/memories/garbage")
        self.assertEqual(body["files"], [])

    def test_path_traversal_is_refused(self):
        kept = self.write("p1", "keep.md")
        for items in (
            [{"project": "../outside", "name": "a.md"}],
            [{"project": "p1", "name": "a/b.md"}],
        ):
            status, _ = testkit.json_call(
                self.server.base, "/claude/memories/delete", {"items": items}
            )
            self.assertEqual(status, 400)
        self.assertTrue(kept.exists())
        garbage = self.home / "cache" / "llmx" / "garbage" / "claude-memory"
        self.assertFalse(garbage.is_dir() and list(garbage.rglob("*.md")))

    def test_symlink_outside_projects_is_refused(self):
        outside = self.home / "outside.md"
        outside.write_text(TITLE, encoding="utf-8")
        link = self.memory_dir / "p1" / "memory" / "link.md"
        link.parent.mkdir(parents=True)
        link.symlink_to(outside)

        with self.assertRaises(llmx_memories.MemoryError):
            llmx_memories.trash(self.config, [{"project": "p1", "name": "link.md"}])
        self.assertTrue(outside.is_file())


if __name__ == "__main__":
    unittest.main(verbosity=2)
