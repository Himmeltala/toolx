#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-05 01:20:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 01:20:00
# @FilePath: \idex\tests\test_extension_host.py
# @Description: 后端扩展宿主：收编语言服务器与路由，按安装状态启停。

import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = HERE.parent / "src" / "idex" / "web"
sys.path.insert(0, str(WEB))

from extension_host import BackendHost
from lsp.servers import SERVERS


def write_extension(root, name, body):
    folder = Path(root) / "lib" / "exts" / "idex" / f"{name}-ext" / "backend"
    folder.mkdir(parents=True)
    (folder / "index.py").write_text(body, "utf-8")


BODY = '''
def ping(handler, method, query, body):
    return {"pong": True}

extension = {
    "id": "demo",
    "apiVersion": 3,
    "contributes": {
        "lsp.servers": {
            "demo": {
                "title": "Demo",
                "language": "demo",
                "command": ("demo-ls", "--stdio"),
                "suffixes": (".demo",),
                "capabilities": {"completion": True, "formatting": False},
            }
        },
        "routes.read": {"demo/ping": ping},
    },
}
'''


class ExtensionHostTest(unittest.TestCase):
    def make_host(self, body=BODY, name="demo"):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        write_extension(tmp.name, name, body)
        return BackendHost(tmp.name).load()

    def test_loads_backend_contributions(self):
        host = self.make_host()
        self.assertEqual([item["id"] for item in host.extensions], ["demo"])
        self.assertIn("demo", SERVERS)
        self.assertIn("demo/ping", host.read_routes)
        self.assertEqual(host.errors, [])

    def test_install_state_controls_registration(self):
        host = self.make_host()
        host.set_enabled([])
        self.assertNotIn("demo", SERVERS)
        self.assertEqual(host.read_routes, {})

        host.set_enabled(["demo"])
        self.assertIn("demo", SERVERS)

    def test_extension_settings_configure_servers(self):
        host = self.make_host()
        host.set_extension_settings({"demo": {"enabled": False}})
        self.assertNotIn("demo", SERVERS)

        host.set_extension_settings({
            "demo": {
                "enabled": True,
                "command": "/opt/demo-ls",
                "args": "--log /tmp/demo.log",
                "options": '{"trace": "verbose", "nested": {"a": 1}}',
                "env": "DEMO=1\n# 注释\nBAD\nDEMO2 = two",
            }
        })
        self.assertEqual(host.settings_for("demo")["command"], "/opt/demo-ls")
        entry = SERVERS["demo"]
        self.assertEqual(
            entry["command"], ("/opt/demo-ls", "--stdio", "--log", "/tmp/demo.log")
        )
        self.assertEqual(entry["options"], {"trace": "verbose", "nested": {"a": 1}})
        self.assertEqual(entry["env"], {"DEMO": "1", "DEMO2": "two"})

    def test_bad_extension_reports_error(self):
        host = self.make_host("raise RuntimeError('boom')\n", "broken")
        self.assertEqual(host.extensions, [])
        self.assertEqual(host.errors[0]["id"], "broken-ext")

    def test_push_event_reaches_stream_subscribers(self):
        host = self.make_host()
        box = host.subscribe_events()
        self.addCleanup(host.unsubscribe_events, box)
        self.assertTrue(host.push_event("demo", "done", {"n": 1}))
        payload = box.get_nowait()
        self.assertEqual(payload, {"extension": "demo", "event": "done", "data": {"n": 1}})
        # 不能转 JSON 的数据、未安装的扩展、空事件名都推不出去。
        self.assertFalse(host.push_event("demo", "done", object()))
        self.assertFalse(host.push_event("gone", "done", {}))
        self.assertFalse(host.push_event("demo", "", {}))

    def test_extension_without_api_version_is_rejected(self):
        host = self.make_host(BODY.replace('    "apiVersion": 3,\n', ""), "old")
        self.assertEqual(host.extensions, [])
        self.assertIn("接口版本", host.errors[0]["message"])


if __name__ == "__main__":
    unittest.main()
