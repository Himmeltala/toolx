# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\test_web_dsh.py
# @Description: 

"""DSH 指令与会话的 HTTP 接口。
"""

import json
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
from llmx import web as llmx_web

TEXT = "# 规则\n\n不要编译。\n"


class DshApiTest(unittest.TestCase):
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
        self.server = testkit.serve(llmx_web._make_handler(self.config), api_prefix="/api")
        self.addCleanup(self.server.shutdown)

    def write_session(self, project, session, cwd="/work/demo"):
        directory = self.home / ".dsh" / "sessions" / project / session
        directory.mkdir(parents=True, exist_ok=True)
        line = json.dumps({"type": "session", "data": {"id": session, "cwd": cwd}})
        (directory / "session.v4.jsonl").write_text(line + "\n", encoding="utf-8")

    def test_instructions_missing_then_save(self):
        status, body = testkit.json_call(self.server.base, "/dsh/instructions")
        self.assertEqual(status, 200)
        self.assertFalse(body["exists"])
        self.assertTrue(body["writable"])
        self.assertEqual(Path(body["path"]), self.home / ".dsh" / "AGENTS.md")

        status, body = testkit.json_call(self.server.base, "/dsh/instructions", {"text": TEXT})
        self.assertEqual(status, 200)
        self.assertEqual(body["size"], len(TEXT.encode("utf-8")))
        self.assertEqual(
            (self.home / ".dsh" / "AGENTS.md").read_text(encoding="utf-8"), TEXT
        )

    def test_sessions_list_and_trash(self):
        self.write_session("p1", "session-a")
        status, body = testkit.json_call(self.server.base, "/dsh/sessions")
        self.assertEqual(status, 200)
        self.assertEqual([row["id"] for row in body["sessions"]], ["session-a"])
        self.assertEqual(body["sessions"][0]["project"], "/work/demo")
        self.assertTrue(body["garbage"].endswith("garbage/dsh-sessions"))

        status, _ = testkit.json_call(
            self.server.base, "/dsh/sessions/delete", {"ids": ["session-a"]}
        )
        self.assertEqual(status, 200)
        status, body = testkit.json_call(self.server.base, "/dsh/sessions")
        self.assertEqual(body["sessions"], [])

        status, body = testkit.json_call(self.server.base, "/dsh/sessions/garbage")
        self.assertEqual(status, 200)
        self.assertEqual(len(body["files"]), 1)
        group_id = body["files"][0]["id"]

        status, _ = testkit.json_call(
            self.server.base, "/dsh/sessions/restore", {"ids": [group_id]}
        )
        self.assertEqual(status, 200)
        status, body = testkit.json_call(self.server.base, "/dsh/sessions")
        self.assertEqual(len(body["sessions"]), 1)

        status, _ = testkit.json_call(
            self.server.base, "/dsh/sessions/delete", {"ids": ["session-a"]}
        )
        status, body = testkit.json_call(self.server.base, "/dsh/sessions/garbage")
        status, _ = testkit.json_call(
            self.server.base, "/dsh/sessions/purge", {"ids": [body["files"][0]["id"]]}
        )
        self.assertEqual(status, 200)
        status, body = testkit.json_call(self.server.base, "/dsh/sessions/garbage")
        self.assertEqual(body["files"], [])

    def test_other_machines_are_refused(self):
        with mock.patch.object(
            llmx_web.netutil, "is_loopback_address", lambda address: False
        ):
            status, body = testkit.json_call(self.server.base, "/dsh/instructions")
            self.assertEqual(status, 403)
            self.assertIn("--allow-write", body["error"])
            status, _ = testkit.json_call(
                self.server.base, "/dsh/instructions", {"text": TEXT}
            )
            self.assertEqual(status, 403)
            status, _ = testkit.json_call(self.server.base, "/dsh/sessions")
            self.assertEqual(status, 403)
        self.assertFalse((self.home / ".dsh" / "AGENTS.md").exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
