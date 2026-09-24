# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\test_recycle.py
# @Description: 

"""通用目录回收站：移入、列出、还原、彻底删除。
"""

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "llmx" / "src"))

from llmx import recycle

STAMP = "20261203-120000-000000"


def entry(rel, group=None, name=None, project="p1"):
    return {
        "rel": rel,
        "group": group or rel,
        "name": name or Path(rel).name,
        "project": project,
    }


class RecycleTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        base = Path(self._tmp.name)
        self.root = base / "sessions"
        self.garbage = base / "garbage"
        (self.root / "p1" / "session-a").mkdir(parents=True)
        (self.root / "p1" / "session-a" / "log.jsonl").write_text("x" * 10, encoding="utf-8")
        (self.root / "p1" / "session-b").mkdir()
        (self.root / "p1" / "session-b" / "log.jsonl").write_text("y" * 5, encoding="utf-8")

    def test_trash_moves_session_directory(self):
        data = recycle.trash(
            self.root, self.garbage, [entry("p1/session-a")], stamp=STAMP
        )
        self.assertEqual(data["moved"], 1)
        self.assertFalse((self.root / "p1" / "session-a").exists())
        self.assertTrue((self.garbage / STAMP / "p1" / "session-a" / "log.jsonl").is_file())

    def test_groups_report_session_metadata(self):
        recycle.trash(self.root, self.garbage, [entry("p1/session-a")], stamp=STAMP)
        groups = recycle.groups(self.garbage)
        self.assertEqual(len(groups), 1)
        group = next(iter(groups.values()))
        self.assertEqual(group["name"], "session-a")
        self.assertEqual(group["project"], "p1")
        self.assertEqual(group["files"], 1)
        self.assertEqual(group["size"], 10)
        self.assertTrue(group["restorable"])

    def test_multiple_rels_group_into_one_session(self):
        (self.root / "p1" / "session-c").mkdir()
        (self.root / "p1" / "session-c" / "agent.jsonl").write_text("a" * 4, encoding="utf-8")
        (self.root / "p1" / "session-c.jsonl").write_text("m" * 3, encoding="utf-8")
        items = [
            entry("p1/session-c", group="p1/session-c", name="session-c"),
            entry("p1/session-c.jsonl", group="p1/session-c", name="session-c"),
        ]
        recycle.trash(self.root, self.garbage, items, stamp=STAMP)
        groups = recycle.groups(self.garbage)
        self.assertEqual(list(groups), [f"{STAMP}/p1/session-c"])
        group = groups[f"{STAMP}/p1/session-c"]
        self.assertEqual(len(group["rels"]), 2)
        self.assertEqual(group["files"], 2)
        self.assertEqual(group["size"], 7)

        data = recycle.restore(self.garbage, self.root, [group["id"]])
        self.assertEqual(data["restored"], 2)
        self.assertTrue((self.root / "p1" / "session-c" / "agent.jsonl").is_file())
        self.assertTrue((self.root / "p1" / "session-c.jsonl").is_file())

    def test_restore_returns_to_original_path(self):
        recycle.trash(self.root, self.garbage, [entry("p1/session-a")], stamp=STAMP)
        group_id = next(iter(recycle.groups(self.garbage)))
        data = recycle.restore(self.garbage, self.root, [group_id])
        self.assertEqual(data["restored"], 1)
        self.assertTrue((self.root / "p1" / "session-a" / "log.jsonl").is_file())
        self.assertEqual(recycle.groups(self.garbage), {})

    def test_restore_refuses_when_target_exists(self):
        recycle.trash(self.root, self.garbage, [entry("p1/session-a")], stamp=STAMP)
        group_id = next(iter(recycle.groups(self.garbage)))
        (self.root / "p1" / "session-a").mkdir()
        with self.assertRaises(recycle.RecycleError):
            recycle.restore(self.garbage, self.root, [group_id])
        self.assertTrue((self.root / "p1" / "session-a").is_dir())
        self.assertTrue((self.garbage / STAMP / "p1" / "session-a").is_dir())

    def test_trash_rejects_path_outside_root(self):
        with self.assertRaises(recycle.RecycleError):
            recycle.trash(self.root, self.garbage, [entry("../outside")], stamp=STAMP)

    def test_restore_refuses_duplicate_targets(self):
        recycle.trash(self.root, self.garbage, [entry("p1/session-a")], stamp="batch-a")
        (self.root / "p1" / "session-a").mkdir(parents=True)
        (self.root / "p1" / "session-a" / "log.jsonl").write_text("z", encoding="utf-8")
        recycle.trash(self.root, self.garbage, [entry("p1/session-a")], stamp="batch-b")
        ids = list(recycle.groups(self.garbage))
        self.assertEqual(len(ids), 2)
        with self.assertRaises(recycle.RecycleError):
            recycle.restore(self.garbage, self.root, ids)
        self.assertFalse((self.root / "p1" / "session-a").exists())
        self.assertTrue((self.garbage / "batch-a" / "p1" / "session-a").is_dir())
        self.assertTrue((self.garbage / "batch-b" / "p1" / "session-a").is_dir())

    def test_trash_records_progress_before_a_later_move_fails(self):
        real_move = recycle.shutil.move
        calls = []

        def flaky(source, target):
            if calls:
                raise OSError("disk full")
            calls.append(1)
            real_move(source, target)

        with mock.patch.object(recycle.shutil, "move", side_effect=flaky):
            with self.assertRaises(recycle.RecycleError):
                recycle.trash(
                    self.root,
                    self.garbage,
                    [entry("p1/session-a"), entry("p1/session-b")],
                    stamp=STAMP,
                )
        groups = recycle.groups(self.garbage)
        self.assertEqual([group["name"] for group in groups.values()], ["session-a"])

    def test_purge_removes_and_cleans_batch(self):
        recycle.trash(self.root, self.garbage, [entry("p1/session-a")], stamp=STAMP)
        group_id = next(iter(recycle.groups(self.garbage)))
        data = recycle.purge(self.garbage, [group_id])
        self.assertEqual(data["removed"], 1)
        self.assertFalse((self.garbage / STAMP).exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
