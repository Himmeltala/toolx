# @Author: Himmeltala
# @Date: 2026-12-26 01:37:42
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-26 01:37:42
# @FilePath: \llmx\tests\test_web_dsh_profiles.py
# @Description: DeepSeek Harness 配置档的网页读写、应用与回收。

import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import quote

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "llmx" / "src"))

import testkit

from llmx import config as llmx_config
from llmx import dsh_profiles as llmx_dsh_profiles
from llmx import web as llmx_web

PATCH = "- id: llm-pi-ai\n  config:\n    providers: {}\n"
OTHER = "- id: permission\n  config:\n    defaultPreset: read-only\n"


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.home = Path(self._tmp.name)
        env = {key: value for key, value in os.environ.items() if not key.startswith("LLMX_")}
        env.update({"HOME": str(self.home), "XDG_CACHE_HOME": str(self.home / "cache")})
        env.pop("DSH_HOME", None)
        patcher = mock.patch.dict(os.environ, env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.config = llmx_config.load()
        self.server = testkit.serve(llmx_web._make_handler(self.config), api_prefix="/api")
        self.addCleanup(self.server.shutdown)

    @property
    def profile_dir(self):
        return self.home / "cache" / "llmx" / "profiles" / "dsh"

    @property
    def target_dir(self):
        return self.home / ".dsh" / "profiles" / "web"

    @property
    def target_path(self):
        return self.target_dir / "cordis.patch.yml"

    def make_target(self, text=PATCH):
        self.target_dir.mkdir(parents=True, exist_ok=True)
        (self.target_dir / "cordis.yml").write_text("[]\n", encoding="utf-8")
        self.target_path.write_text(text, encoding="utf-8")

    def call(self, method, path, body=None):
        if method == "GET":
            return testkit.json_call(self.server.base, path)
        return testkit.json_call(self.server.base, path, body)

    def create(self, name, source="blank", origin=None, target="web"):
        body = {"name": name, "from": source, "target": target}
        if origin is not None:
            body["source"] = origin
        return self.call("POST", "/profiles/dsh/create", body)


class DshProfileApiTest(Base):
    def test_empty_list_points_at_target_patch(self):
        self.make_target()
        status, body = self.call("GET", "/profiles/dsh")
        self.assertEqual(status, 200)
        self.assertEqual(body["profiles"], [])
        self.assertEqual(body["targets"], ["web"])
        self.assertEqual(body["target"]["name"], "web")
        self.assertEqual(Path(body["target"]["path"]), self.target_path)
        self.assertTrue(body["target"]["exists"])
        self.assertTrue(body["writable"])
        self.assertEqual(Path(body["dir"]), self.profile_dir)

    def test_no_targets(self):
        status, body = self.call("GET", "/profiles/dsh")
        self.assertEqual(status, 200)
        self.assertEqual(body["targets"], [])
        self.assertEqual(body["target"]["name"], "")
        self.assertEqual(body["target"]["path"], "")
        self.assertFalse(body["target"]["exists"])

    def test_create_save_and_read_back(self):
        self.make_target()
        status, _ = self.create("工作")
        self.assertEqual(status, 200)
        path = self.profile_dir / "工作.yml"
        self.assertTrue(path.is_file())
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
        self.assertEqual(path.read_text(encoding="utf-8"), "[]\n")

        status, _ = self.call(
            "POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH}
        )
        self.assertEqual(status, 200)
        self.assertEqual(path.read_text(encoding="utf-8"), PATCH)

        status, body = self.call("GET", "/profiles/dsh/file?name=" + quote("工作"))
        self.assertEqual(status, 200)
        self.assertEqual(body["text"], PATCH)
        _, body = self.call("GET", "/profiles/dsh")
        self.assertTrue(body["profiles"][0]["applied"])

    def test_invalid_patch_is_rejected_without_touching_file(self):
        self.make_target()
        self.create("工作")
        self.call("POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH})
        status, body = self.call(
            "POST", "/profiles/dsh/save", {"name": "工作", "text": "id: x\n"}
        )
        self.assertEqual(status, 400)
        self.assertIn("列表", body["error"])
        status, body = self.call(
            "POST", "/profiles/dsh/save", {"name": "工作", "text": "  \n"}
        )
        self.assertEqual(status, 400)
        path = self.profile_dir / "工作.yml"
        self.assertEqual(path.read_text(encoding="utf-8"), PATCH)

    def test_names_cannot_escape_profile_dir(self):
        self.make_target()
        for name in ("../evil", "a/b", ".hidden", "x."):
            status, _ = self.create(name)
            self.assertEqual(status, 400, name)
            self.assertFalse((self.home / "cache" / "llmx" / "evil.yml").exists())
        status, _ = self.create("x" * 65)
        self.assertEqual(status, 400)

    def test_duplicate_create_and_rename(self):
        self.make_target()
        self.assertEqual(self.create("a")[0], 200)
        status, body = self.create("a")
        self.assertEqual(status, 400)
        self.assertIn("已经存在", body["error"])
        self.assertEqual(self.create("b")[0], 200)
        status, _ = self.call(
            "POST", "/profiles/dsh/rename", {"from": "a", "to": "b"}
        )
        self.assertEqual(status, 400)
        status, _ = self.call(
            "POST", "/profiles/dsh/rename", {"from": "a", "to": "c"}
        )
        self.assertEqual(status, 200)
        self.assertTrue((self.profile_dir / "c.yml").is_file())
        self.assertFalse((self.profile_dir / "a.yml").exists())

    def test_create_from_target_and_profile(self):
        self.make_target()
        status, _ = self.create("复制自目标", "patch")
        self.assertEqual(status, 200)
        self.assertEqual(
            (self.profile_dir / "复制自目标.yml").read_text(encoding="utf-8"), PATCH
        )
        status, _ = self.create("再复制", "profile", "复制自目标")
        self.assertEqual(status, 200)
        self.assertEqual(
            (self.profile_dir / "再复制.yml").read_text(encoding="utf-8"), PATCH
        )

    def test_apply_backs_up_and_keeps_mode(self):
        self.make_target(OTHER)
        os.chmod(self.target_path, 0o640)
        self.create("工作")
        self.call(
            "POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH}
        )
        status, body = self.call(
            "GET", "/profiles/dsh/diff?name=" + quote("工作") + "&target=web"
        )
        self.assertEqual(status, 200)
        self.assertIn("---", body["text"])
        self.assertFalse(body["applied"])

        status, body = self.call(
            "POST", "/profiles/dsh/apply", {"name": "工作", "target": "web"}
        )
        self.assertEqual(status, 200)
        self.assertEqual(self.target_path.read_text(encoding="utf-8"), PATCH)
        self.assertEqual(stat.S_IMODE(self.target_path.stat().st_mode), 0o640)
        backup = Path(body["backup"])
        self.assertEqual(backup.read_text(encoding="utf-8"), OTHER)
        self.assertEqual(
            backup.parent,
            self.home / "cache" / "llmx" / "backups" / "dsh-profiles" / "web",
        )

        _, body = self.call("GET", "/profiles/dsh")
        self.assertTrue(body["profiles"][0]["applied"])
        self.assertTrue(body["profiles"][0]["active"])
        self.assertEqual(body["active"], "工作")

    def test_apply_to_missing_patch_has_no_backup(self):
        self.target_dir.mkdir(parents=True)
        (self.target_dir / "cordis.yml").write_text("[]\n", encoding="utf-8")
        self.create("工作")
        self.call("POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH})
        status, body = self.call(
            "POST", "/profiles/dsh/apply", {"name": "工作", "target": "web"}
        )
        self.assertEqual(status, 200)
        self.assertIsNone(body["backup"])
        self.assertEqual(self.target_path.read_text(encoding="utf-8"), PATCH)

    def test_unknown_target_is_refused(self):
        self.make_target()
        self.create("工作")
        status, _ = self.call(
            "POST", "/profiles/dsh/apply", {"name": "工作", "target": "nope"}
        )
        self.assertEqual(status, 400)
        status, _ = self.create("另一份", "patch", target="nope")
        self.assertEqual(status, 400)

    def test_delete_moves_profile_to_garbage(self):
        self.make_target()
        self.create("工作")
        status, body = self.call(
            "POST", "/profiles/dsh/delete", {"name": "工作"}
        )
        self.assertEqual(status, 200)
        self.assertFalse((self.profile_dir / "工作.yml").exists())
        self.assertTrue(self.target_path.is_file())

        status, body = self.call("GET", "/profiles/dsh/garbage")
        self.assertEqual(status, 200)
        self.assertEqual(len(body["files"]), 1)
        row = body["files"][0]
        self.assertEqual(row["name"], "工作")
        self.assertEqual(row["project"], "")
        status, data = self.call(
            "POST", "/profiles/dsh/restore", {"ids": [row["id"]]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(data["restored"], 1)
        self.assertTrue((self.profile_dir / "工作.yml").is_file())

        self.call("POST", "/profiles/dsh/delete", {"name": "工作"})
        _, body = self.call("GET", "/profiles/dsh/garbage")
        status, data = self.call(
            "POST", "/profiles/dsh/purge", {"ids": [body["files"][0]["id"]]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(data["removed"], 1)
        _, body = self.call("GET", "/profiles/dsh/garbage")
        self.assertEqual(body["files"], [])
        self.assertTrue(self.target_path.is_file())

    def test_sync_updates_active_profile(self):
        self.make_target()
        self.create("工作")
        self.call("POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH})
        self.call(
            "POST", "/profiles/dsh/apply", {"name": "工作", "target": "web"}
        )
        self.target_path.write_text(OTHER, encoding="utf-8")
        result = llmx_dsh_profiles.sync_active(self.config, "web")
        self.assertIsNotNone(result)
        self.assertEqual(
            (self.profile_dir / "工作.yml").read_text(encoding="utf-8"), OTHER
        )
        _, body = self.call("GET", "/profiles/dsh")
        self.assertTrue(body["profiles"][0]["applied"])
        self.assertTrue(body["profiles"][0]["active"])

    def test_sync_infers_single_matching_profile(self):
        self.make_target()
        self.create("目标", "patch")
        _, body = self.call("GET", "/profiles/dsh")
        self.assertEqual(body["active"], "")
        llmx_dsh_profiles.sync_active(self.config, "web")
        _, body = self.call("GET", "/profiles/dsh")
        self.assertEqual(body["active"], "目标")
        self.assertTrue(body["profiles"][0]["active"])

    def test_sync_keeps_profile_when_target_is_invalid(self):
        self.make_target()
        self.create("工作")
        self.call("POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH})
        self.call(
            "POST", "/profiles/dsh/apply", {"name": "工作", "target": "web"}
        )
        self.target_path.write_text("id: x\n", encoding="utf-8")
        self.assertIsNone(llmx_dsh_profiles.sync_active(self.config, "web"))
        self.assertEqual(
            (self.profile_dir / "工作.yml").read_text(encoding="utf-8"), PATCH
        )

    def test_rename_and_delete_move_active_marker(self):
        self.make_target()
        self.create("工作")
        self.call("POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH})
        self.call(
            "POST", "/profiles/dsh/apply", {"name": "工作", "target": "web"}
        )
        self.call(
            "POST", "/profiles/dsh/rename", {"from": "工作", "to": "新"}
        )
        _, body = self.call("GET", "/profiles/dsh")
        self.assertEqual(body["active"], "新")
        self.assertTrue(body["profiles"][0]["active"])
        self.call("POST", "/profiles/dsh/delete", {"name": "新"})
        _, body = self.call("GET", "/profiles/dsh")
        self.assertEqual(body["active"], "")

    def test_targets_keep_active_profiles_apart(self):
        self.make_target()
        headless = self.home / ".dsh" / "profiles" / "headless"
        headless.mkdir(parents=True)
        (headless / "cordis.yml").write_text("[]\n", encoding="utf-8")
        (headless / "cordis.patch.yml").write_text(OTHER, encoding="utf-8")
        self.create("工作")
        self.call("POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH})
        self.call(
            "POST", "/profiles/dsh/apply", {"name": "工作", "target": "web"}
        )
        self.create("无头")
        self.call("POST", "/profiles/dsh/save", {"name": "无头", "text": OTHER})
        self.call(
            "POST", "/profiles/dsh/apply", {"name": "无头", "target": "headless"}
        )
        _, body = self.call("GET", "/profiles/dsh?target=web")
        self.assertEqual(body["active"], "工作")
        _, body = self.call("GET", "/profiles/dsh?target=headless")
        self.assertEqual(body["active"], "无头")

    def test_other_machines_are_refused(self):
        self.make_target()
        self.create("工作")
        with mock.patch.object(
            llmx_web.netutil, "is_loopback_address", lambda address: False
        ):
            status, body = self.call("GET", "/profiles/dsh")
            self.assertEqual(status, 200)
            self.assertFalse(body["writable"])
            status, _ = self.call("GET", "/profiles/dsh/file?name=" + quote("工作"))
            self.assertEqual(status, 403)
            status, _ = self.call(
                "POST", "/profiles/dsh/save", {"name": "工作", "text": PATCH}
            )
            self.assertEqual(status, 403)


if __name__ == "__main__":
    unittest.main(verbosity=2)
