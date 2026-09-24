# @Author: Himmeltala
# @Date: 2026-11-16 11:32:33
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\test_web_sessions.py
# @Description: 

"""会话清单、账本聚合与移进回收目录。
"""

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock
from urllib.parse import quote
from zoneinfo import ZoneInfo

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "llmx" / "src"))

import testkit

from llmx import config as llmx_config
from llmx import sessions as llmx_sessions
from llmx import web as llmx_web
from llmx.model import Record, Usage
from llmx.store import Store

AT = datetime(2026, 1, 1, 3, 0, tzinfo=ZoneInfo("Asia/Shanghai"))


class SessionApiTest(unittest.TestCase):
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
    def projects(self):
        return self.home / ".claude" / "projects"

    def write(self, *parts, text="{}\n", size=None):
        path = self.projects.joinpath(*parts)
        path.parent.mkdir(parents=True, exist_ok=True)
        if size is None:
            path.write_text(text, encoding="utf-8")
        else:
            path.write_text("x" * size, encoding="utf-8")
        return path

    def seed(self, rows):
        batches: dict[str, dict[str, list[Record]]] = {"claude": {}}
        for index, (session, project, tokens) in enumerate(rows):
            batches["claude"].setdefault(session, []).append(
                Record(
                    source="claude",
                    session=session,
                    at=AT,
                    model="deepseek-flash",
                    project=project,
                    usage=Usage(input=tokens),
                    key=f"k{index}",
                )
            )
        with Store(self.config.store.db, self.config.book.tz) as store:
            store.insert(batches)

    def list(self):
        status, body = testkit.json_call(self.server.base, "/claude/sessions")
        self.assertEqual(status, 200)
        return body, {row["id"]: row for row in body["sessions"]}

    def test_list_groups_subagent_files_and_joins_ledger(self):
        self.write("p1", "sess-a.jsonl", size=10)
        self.write("p1", "sess-a", "subagents", "agent-1.jsonl", size=20)
        self.write("p2", "sess-b.jsonl", size=5)
        self.seed([("sess-a", "/home/debian/demo", 1_000_000), ("sess-b", "/home/debian/demo", 2)])

        body, rows = self.list()
        self.assertEqual(sorted(rows), ["sess-a", "sess-b"])
        a = rows["sess-a"]
        self.assertEqual(len(a["files"]), 2)
        self.assertEqual(a["size"], 30)
        self.assertEqual(a["requests"], 1)
        self.assertEqual(a["total_tokens"], 1_000_000)
        self.assertGreater(a["cost"], 0)
        self.assertEqual(a["project"], "demo")
        self.assertTrue(a["started"])
        self.assertTrue(body["garbage"].endswith("garbage/claude"))

    def test_detail_lists_model_rows(self):
        self.write("p1", "sess-a.jsonl")
        self.seed([("sess-a", "/home/debian/demo", 1_000_000)])
        status, body = testkit.json_call(
            self.server.base, "/claude/sessions/detail?id=sess-a"
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(body["rows"]), 1)
        self.assertEqual(body["rows"][0]["model"], "deepseek-flash")
        self.assertEqual(body["rows"][0]["total_tokens"], 1_000_000)
        self.assertEqual(body["files"], [str(self.projects / "p1" / "sess-a.jsonl")])

        status, body = testkit.json_call(
            self.server.base, "/claude/sessions/detail?id=nope"
        )
        self.assertEqual(status, 400)

    def test_delete_moves_files_to_garbage_and_keeps_ledger(self):
        first = self.write("p1", "sess-a.jsonl")
        second = self.write("p1", "sess-a", "subagents", "agent-1.jsonl")
        self.write("p2", "sess-b.jsonl")
        self.seed([("sess-a", "/home/debian/demo", 10), ("sess-b", "/home/debian/demo", 10)])

        status, body = testkit.json_call(
            self.server.base, "/claude/sessions/delete", {"ids": ["sess-a"]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["moved"], 2)
        self.assertFalse(first.exists())
        self.assertFalse(second.exists())
        garbage = Path(body["garbage"])
        # 一批一个时间戳目录，里面保持原来的项目/会话相对路径。
        moved = sorted(str(path.relative_to(garbage)) for path in garbage.rglob("*.jsonl"))
        self.assertEqual(len(moved), 2)
        self.assertEqual({Path(rel).parts[0] for rel in moved}, {moved[0].split("/")[0]})
        self.assertRegex(moved[0].split("/")[0], r"^\d{8}-\d{6}-\d+$")
        self.assertEqual(
            sorted(rel.split("/", 1)[1] for rel in moved),
            ["p1/sess-a.jsonl", "p1/sess-a/subagents/agent-1.jsonl"],
        )

        body, rows = self.list()
        self.assertEqual(sorted(rows), ["sess-b"])

        with Store(self.config.store.db, self.config.book.tz) as store:
            self.assertEqual(store.stats()["requests"], 2)

    def test_garbage_lists_moved_files(self):
        self.write("p1", "sess-a.jsonl", size=12)
        # 还没移走时回收站是空的。
        status, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        self.assertEqual(status, 200)
        self.assertEqual(body["files"], [])

        testkit.json_call(self.server.base, "/claude/sessions/delete", {"ids": ["sess-a"]})
        status, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        self.assertEqual(status, 200)
        self.assertEqual(len(body["files"]), 1)
        row = body["files"][0]
        self.assertEqual(row["name"], "sess-a")
        self.assertEqual(row["project"], "p1")
        self.assertEqual(row["files"], 1)
        self.assertTrue(row["restorable"])
        self.assertEqual(row["size"], 12)
        self.assertRegex(row["moved"], r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$")
        self.assertEqual(Path(body["dir"]).name, "claude")

    def test_missing_session_is_ignored(self):
        status, body = testkit.json_call(
            self.server.base, "/claude/sessions/delete", {"ids": ["gone"]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["moved"], 0)
        status, _ = testkit.json_call(self.server.base, "/claude/sessions/delete", {"ids": []})
        self.assertEqual(status, 400)

    def test_same_name_files_stay_separate_groups(self):
        first = self.write("p1", "sess-x.jsonl")
        second = self.write("p2", "sess-x.jsonl")
        status, body = testkit.json_call(
            self.server.base, "/claude/sessions/delete", {"ids": ["sess-x"]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["moved"], 2)
        _, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        rows = body["files"]
        self.assertEqual(len(rows), 2)
        self.assertEqual({row["project"] for row in rows}, {"p1", "p2"})
        self.assertEqual({row["name"] for row in rows}, {"sess-x"})
        self.assertFalse(first.exists())
        self.assertFalse(second.exists())

    def test_restore_moves_files_back(self):
        first = self.write("p1", "sess-a.jsonl")
        second = self.write("p1", "sess-a", "subagents", "agent-1.jsonl")
        testkit.json_call(self.server.base, "/claude/sessions/delete", {"ids": ["sess-a"]})
        _, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        key = body["files"][0]["id"]

        status, data = testkit.json_call(
            self.server.base, "/claude/sessions/restore", {"ids": [key]}
        )
        self.assertEqual(status, 200, data)
        self.assertEqual(data["restored"], 2)
        self.assertTrue(first.exists())
        self.assertTrue(second.exists())
        _, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        self.assertEqual(body["files"], [])

    def test_restore_refuses_to_overwrite(self):
        path = self.write("p1", "sess-a.jsonl")
        testkit.json_call(self.server.base, "/claude/sessions/delete", {"ids": ["sess-a"]})
        _, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        key = body["files"][0]["id"]
        # 原位置又出现了同名文件，撤回要整批拒绝。
        path.write_text("{}\n", encoding="utf-8")
        status, data = testkit.json_call(
            self.server.base, "/claude/sessions/restore", {"ids": [key]}
        )
        self.assertEqual(status, 400)
        self.assertTrue(path.exists())
        _, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        self.assertEqual(len(body["files"]), 1)

    def test_purge_removes_files_for_good(self):
        path = self.write("p1", "sess-a.jsonl")
        testkit.json_call(self.server.base, "/claude/sessions/delete", {"ids": ["sess-a"]})
        _, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        key = body["files"][0]["id"]

        status, data = testkit.json_call(
            self.server.base, "/claude/sessions/purge", {"ids": [key]}
        )
        self.assertEqual(status, 200, data)
        self.assertEqual(data["removed"], 1)
        self.assertFalse(path.exists())
        _, body = testkit.json_call(self.server.base, "/claude/sessions/garbage")
        self.assertEqual(body["files"], [])

    def test_symlink_outside_projects_is_refused(self):
        outside = self.home / "outside.jsonl"
        outside.write_text("{}\n", encoding="utf-8")
        link = self.projects / "p1" / "sess-link.jsonl"
        link.parent.mkdir(parents=True)
        link.symlink_to(outside)
        with self.assertRaises(llmx_sessions.SessionError):
            llmx_sessions.trash(self.config, ["sess-link"])
        self.assertTrue(outside.is_file())


class SessionContentTest(unittest.TestCase):
    """会话正文列表、搜索与删减导出；只动导出副本，原文件不变。
    """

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
    def projects(self):
        return self.home / ".claude" / "projects"

    def write_jsonl(self, *parts, entries):
        path = self.projects.joinpath(*parts)
        path.parent.mkdir(parents=True, exist_ok=True)
        text = "".join(json.dumps(entry, ensure_ascii=False) + "\n" for entry in entries)
        path.write_text(text, encoding="utf-8")
        return path

    def entries(self):
        return [
            {
                "type": "user",
                "uuid": "u1",
                "sessionId": "sess-a",
                "timestamp": "2026-01-01T03:00:00.000Z",
                "isSidechain": False,
                "message": {"role": "user", "content": "今天做了什么"},
            },
            {
                "type": "assistant",
                "uuid": "a1",
                "sessionId": "sess-a",
                "timestamp": "2026-01-01T03:00:01.000Z",
                "isSidechain": False,
                "message": {
                    "role": "assistant",
                    "content": [
                        {"type": "tool_use", "id": "tool-1", "name": "Bash", "input": {"command": "ls"}}
                    ],
                },
            },
            {
                "type": "user",
                "uuid": "r1",
                "sessionId": "sess-a",
                "timestamp": "2026-01-01T03:00:02.000Z",
                "isSidechain": False,
                "message": {
                    "role": "user",
                    "content": [
                        {"type": "tool_result", "tool_use_id": "tool-1", "content": "敏感输出 secret"}
                    ],
                },
            },
            {
                "type": "assistant",
                "uuid": "a2",
                "sessionId": "sess-a",
                "timestamp": "2026-01-01T03:00:03.000Z",
                "isSidechain": False,
                "message": {"role": "assistant", "content": [{"type": "text", "text": "完成"}]},
            },
            {
                "type": "api-request-blob",
                "message": {"role": "user", "content": [{"type": "text", "text": "今天做了什么"}]},
            },
            {
                "type": "attachment",
                "uuid": "att1",
                "sessionId": "sess-a",
                "timestamp": "2026-01-01T03:00:04.000Z",
                "attachment": {"type": "environment"},
            },
        ]

    def messages(self, session="sess-a", **params):
        query = "&".join(f"{key}={quote(str(value))}" for key, value in params.items())
        path = f"/claude/sessions/messages?id={session}"
        if query:
            path += f"&{query}"
        return testkit.json_call(self.server.base, path)

    def test_messages_skip_internal_records_and_search_full_text(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = self.messages()
        self.assertEqual(status, 200)
        self.assertEqual([row["id"] for row in body["items"]], ["u1", "a1", "r1", "a2"])
        self.assertEqual(body["items"][1]["kind"], "tool_use")
        self.assertEqual(body["items"][1]["tool"], "Bash")
        self.assertEqual(body["items"][2]["kind"], "tool_result")
        self.assertEqual(body["items"][2]["tool"], "Bash")

        status, body = self.messages(q="secret")
        self.assertEqual(status, 200)
        self.assertEqual([row["id"] for row in body["items"]], ["r1"])
        self.assertIn("secret", body["items"][0]["preview"])

    def test_messages_filter_by_kind(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = self.messages(q="敏感", kinds="tool_result")
        self.assertEqual(status, 200)
        self.assertEqual([row["id"] for row in body["items"]], ["r1"])
        self.assertEqual(body["kinds"], ["tool_result"])

        status, body = self.messages(q="敏感", kinds="text")
        self.assertEqual(status, 200)
        self.assertEqual(body["total"], 0)

    def test_messages_search_multiple_keywords(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = self.messages(q="secret，今天")
        self.assertEqual(status, 200)
        self.assertEqual([row["id"] for row in body["items"]], ["u1", "r1"])

    def test_export_rule_multiple_keywords(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/export",
            {"id": "sess-a", "exclude": [], "rules": [{"q": "今天 secret", "kinds": ["text", "tool_result"]}]},
        )
        self.assertEqual(status, 200, body)
        rows = [json.loads(line) for line in Path(body["path"]).read_text(encoding="utf-8").splitlines()]
        self.assertEqual([row["uuid"] for row in rows], ["a2"])
        self.assertEqual(body["rule_dropped"], 2)

    def test_messages_counts_excluded_and_exportable(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/messages",
            {"id": "sess-a", "exclude": ["r1"], "rules": [], "limit": 10},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["all"], 4)
        self.assertEqual(body["excluded"], 2)
        self.assertEqual(body["exportable"], 2)
        flags = {row["id"]: row["reason"] for row in body["items"]}
        self.assertEqual(flags["r1"], "manual")
        self.assertEqual(flags["a1"], "pair")
        self.assertEqual(flags["u1"], "")

        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/messages",
            {"id": "sess-a", "rules": [{"q": "Bash", "kinds": ["tool_use"]}], "limit": 10},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["excluded"], 2)
        self.assertEqual(body["exportable"], 2)
        self.assertEqual(body["matched_excluded"], 2)

    def test_export_rule_removes_keyword_matches_and_pair(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/export",
            {
                "id": "sess-a",
                "exclude": [],
                "rules": [{"q": "敏感", "kinds": ["tool_result"]}],
            },
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["kept"], 2)
        self.assertEqual(body["rule_dropped"], 1)
        rows = [json.loads(line) for line in Path(body["path"]).read_text(encoding="utf-8").splitlines()]
        self.assertEqual([row["uuid"] for row in rows], ["u1", "a2"])

    def test_export_rule_only_touches_selected_kinds(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/export",
            {
                "id": "sess-a",
                "exclude": [],
                "rules": [{"q": "今天", "kinds": ["text"]}],
            },
        )
        self.assertEqual(status, 200, body)
        rows = [json.loads(line) for line in Path(body["path"]).read_text(encoding="utf-8").splitlines()]
        self.assertEqual([row["uuid"] for row in rows], ["a1", "r1", "a2"])

    def test_export_drops_excluded_pair_and_internal_records(self):
        path = self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        before = path.read_text(encoding="utf-8")
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/export",
            {"id": "sess-a", "exclude": ["r1"]},
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body["path"].endswith(".jsonl"))
        self.assertEqual(body["kept"], 2)
        exported = Path(body["path"]).read_text(encoding="utf-8")
        rows = [json.loads(line) for line in exported.splitlines()]
        self.assertEqual([row["uuid"] for row in rows], ["u1", "a2"])
        self.assertNotIn("敏感输出", exported)
        self.assertEqual(path.read_text(encoding="utf-8"), before)

    def message_path(self, **params):
        query = "&".join(f"{key}={quote(str(value))}" for key, value in params.items())
        return f"/claude/sessions/message?{query}"

    def test_message_text_can_be_edited_in_place(self):
        path = self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        before = path.read_text(encoding="utf-8").splitlines()

        status, body = testkit.json_call(
            self.server.base, self.message_path(id="sess-a", file="p1/sess-a.jsonl", key="a2")
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body["editable"])
        self.assertEqual(body["text"], "完成")

        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/message",
            {"id": "sess-a", "file": "p1/sess-a.jsonl", "key": "a2", "text": "改过的正文"},
        )
        self.assertEqual(status, 200, body)

        # 只改命中那一行，其他行原样，行数不变。
        after = path.read_text(encoding="utf-8").splitlines()
        self.assertEqual(after[:3], before[:3])
        self.assertEqual(len(after), len(before))
        self.assertNotEqual(after[3], before[3])
        row = json.loads(after[3])
        self.assertEqual(row["uuid"], "a2")
        self.assertEqual(row["message"]["content"], [{"type": "text", "text": "改过的正文"}])

        status, body = self.messages(q="改过")
        self.assertEqual(status, 200, body)
        self.assertEqual([item["id"] for item in body["items"]], ["a2"])

    def test_edit_user_message_string_content(self):
        path = self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/message",
            {"id": "sess-a", "file": "p1/sess-a.jsonl", "key": "u1", "text": "换个问法"},
        )
        self.assertEqual(status, 200, body)
        row = json.loads(path.read_text(encoding="utf-8").splitlines()[0])
        self.assertEqual(row["message"]["content"], "换个问法")

    def test_edit_refuses_non_text_and_unknown_entries(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base, self.message_path(id="sess-a", file="p1/sess-a.jsonl", key="a1")
        )
        self.assertEqual(status, 200, body)
        self.assertFalse(body["editable"])
        self.assertTrue(body["reason"])

        status, _ = testkit.json_call(
            self.server.base,
            "/claude/sessions/message",
            {"id": "sess-a", "file": "p1/sess-a.jsonl", "key": "a1", "text": "不许改"},
        )
        self.assertEqual(status, 400)

        status, _ = testkit.json_call(
            self.server.base,
            "/claude/sessions/message",
            {"id": "sess-a", "file": "p1/sess-a.jsonl", "key": "nope", "text": "改不到"},
        )
        self.assertEqual(status, 400)

        status, _ = testkit.json_call(
            self.server.base,
            "/claude/sessions/message",
            {"id": "sess-a", "file": "../outside.jsonl", "key": "a2", "text": "越界"},
        )
        self.assertEqual(status, 400)

    def test_remove_matched_entries_rewrites_source(self):
        path = self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())

        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/remove",
            {"id": "sess-a", "q": "敏感", "kinds": ["tool_result"]},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["entries"], 1)
        self.assertEqual(body["files"], ["p1/sess-a.jsonl"])

        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
        kept = [row.get("uuid") or row.get("type") for row in rows]
        self.assertEqual(kept, ["u1", "a1", "a2", "api-request-blob", "att1"])
        status, body = self.messages()
        self.assertEqual([item["id"] for item in body["items"]], ["u1", "a1", "a2"])

    def test_remove_respects_kinds_and_requires_keyword(self):
        path = self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, _ = testkit.json_call(
            self.server.base,
            "/claude/sessions/remove",
            {"id": "sess-a", "q": " ", "kinds": ["text"]},
        )
        self.assertEqual(status, 400)

        # 关键词命中但类型被排掉时一条都不删。
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/remove",
            {"id": "sess-a", "q": "今天", "kinds": ["tool_result"]},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["entries"], 0)

        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/remove",
            {"id": "sess-a", "q": "secret 今天", "kinds": ["text"]},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["entries"], 1)
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
        kept = [row.get("uuid") or row.get("type") for row in rows]
        self.assertEqual(kept, ["a1", "r1", "a2", "api-request-blob", "att1"])

    def test_messages_can_reverse_time_order(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/messages",
            {"id": "sess-a", "order": "desc"},
        )
        self.assertEqual(status, 200, body)
        self.assertEqual([row["id"] for row in body["items"]], ["a2", "r1", "a1", "u1"])

    def test_export_can_reverse_time_order(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/export",
            {"id": "sess-a", "exclude": [], "order": "desc"},
        )
        self.assertEqual(status, 200, body)
        rows = [
            json.loads(line)
            for line in Path(body["path"]).read_text(encoding="utf-8").splitlines()
        ]
        self.assertEqual([row["uuid"] for row in rows], ["a2", "r1", "a1", "u1"])

    def test_export_includes_attachments_only_when_asked(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/export",
            {"id": "sess-a", "exclude": [], "include_attachments": True},
        )
        self.assertEqual(status, 200, body)
        rows = [json.loads(line) for line in Path(body["path"]).read_text(encoding="utf-8").splitlines()]
        self.assertIn("att1", [row.get("uuid") for row in rows])
        self.assertNotIn("api-request-blob", [row.get("type") for row in rows])

    def test_export_multi_file_session_mirrors_paths(self):
        self.write_jsonl("p1", "sess-a.jsonl", entries=self.entries())
        self.write_jsonl(
            "p1",
            "sess-a",
            "subagents",
            "agent-1.jsonl",
            entries=[
                {
                    "type": "assistant",
                    "uuid": "sub1",
                    "sessionId": "sess-a",
                    "timestamp": "2026-01-01T03:00:05.000Z",
                    "isSidechain": True,
                    "message": {"role": "assistant", "content": [{"type": "text", "text": "子代理"}]},
                }
            ],
        )
        status, body = testkit.json_call(
            self.server.base,
            "/claude/sessions/export",
            {"id": "sess-a", "exclude": []},
        )
        self.assertEqual(status, 200, body)
        root = Path(body["path"])
        self.assertTrue(root.is_dir())
        self.assertTrue((root / "p1" / "sess-a.jsonl").is_file())
        self.assertTrue((root / "p1" / "sess-a" / "subagents" / "agent-1.jsonl").is_file())


if __name__ == "__main__":
    unittest.main(verbosity=2)
