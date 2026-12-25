# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\test_dsh.py
# @Description: 

"""DSH 会话扫描、回收与 AGENTS.md 读写。
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "llmx" / "src"))

from llmx import config as llmx_config
from llmx import dsh


class DshTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.home = Path(self._tmp.name)
        env = {key: value for key, value in os.environ.items() if not key.startswith("LLMX_")}
        env.pop("DSH_HOME", None)
        env.update({"HOME": str(self.home), "XDG_CACHE_HOME": str(self.home / "cache")})
        patcher = mock.patch.dict(os.environ, env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.config = llmx_config.load()
        self.sessions = self.home / ".dsh" / "sessions"

    def write_session(self, project, session, cwd, compress=False, nested=False):
        directory = self.sessions / project / session
        directory.mkdir(parents=True, exist_ok=True)
        header = {"id": session, "cwd": cwd}
        if nested:
            header = {"data": header}
        line = json.dumps({"type": "session", **header})
        path = directory / "session.v4.jsonl"
        path.write_text(line + "\n", encoding="utf-8")
        (directory / "session.lock").write_text("", encoding="utf-8")
        if compress:
            subprocess.run(["zstd", "-q", "-f", str(path)], check=True)
            path.unlink()
            return directory
        return directory

    def test_list_reads_project_from_header_and_ignores_lock(self):
        self.write_session("p1", "session-a", "/work/demo")
        body = dsh.list_sessions(self.config)
        self.assertEqual(len(body["sessions"]), 1)
        row = body["sessions"][0]
        self.assertEqual(row["id"], "session-a")
        self.assertEqual(row["project"], "/work/demo")
        self.assertEqual(row["files"], 1)
        self.assertGreater(row["size"], 0)

    def test_list_reads_nested_header(self):
        self.write_session("p1", "session-a", "/work/demo", nested=True)
        body = dsh.list_sessions(self.config)
        self.assertEqual(body["sessions"][0]["project"], "/work/demo")

    @unittest.skipUnless(shutil.which("zstd"), "需要 zstd")
    def test_list_reads_compressed_header(self):
        self.write_session("p1", "session-a", "/work/demo", compress=True)
        body = dsh.list_sessions(self.config)
        self.assertEqual(body["sessions"][0]["project"], "/work/demo")

    def test_missing_zstd_keeps_listing(self):
        self.write_session("p1", "session-a", "/work/demo", compress=True)
        with mock.patch.object(dsh.subprocess, "Popen", side_effect=FileNotFoundError):
            body = dsh.list_sessions(self.config)
        self.assertEqual(len(body["sessions"]), 1)
        self.assertEqual(body["sessions"][0]["project"], "")

    def test_trash_restore_and_purge(self):
        self.write_session("p1", "session-a", "/work/demo")
        dsh.trash(self.config, ["session-a"])
        self.assertEqual(dsh.list_sessions(self.config)["sessions"], [])
        rows = dsh.garbage_list(self.config)["files"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["name"], "session-a")

        dsh.garbage_restore(self.config, [rows[0]["id"]])
        self.assertEqual(len(dsh.list_sessions(self.config)["sessions"]), 1)

        dsh.trash(self.config, ["session-a"])
        row = dsh.garbage_list(self.config)["files"][0]
        dsh.garbage_purge(self.config, [row["id"]])
        self.assertEqual(dsh.garbage_list(self.config)["files"], [])

    def test_trash_unknown_id_moves_nothing(self):
        with self.assertRaises(dsh.DshError):
            dsh.trash(self.config, ["nope"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
