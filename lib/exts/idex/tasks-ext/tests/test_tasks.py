#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-06 10:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-06 10:00:00
# @FilePath: \lib\exts\idex\tasks-ext\tests\test_tasks.py
# @Description: 任务面板后端的回归：npm / Maven / Gradle 列举、越界拒绝与输出留存。

import importlib.util
import json
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / "backend" / "index.py"

spec = importlib.util.spec_from_file_location("tasks_ext_backend", BACKEND)
assert spec and spec.loader
tasks = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tasks)


class Store:
    def __init__(self, root):
        self.root = str(root)

    def find(self, ws_id):
        return {"id": ws_id, "root": self.root} if ws_id == "w" else None


class Handler:
    def __init__(self, root):
        self.store = Store(root)

    def _check_write(self):
        pass


def query(**items):
    return {key: [str(value)] for key, value in items.items()}


class TasksTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.handler = Handler(self.root)

    def write(self, rel, text):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def npm_package(self, rel, scripts, name):
        self.write(rel + "/package.json" if rel else "package.json", json.dumps({"name": name, "scripts": scripts}))

    def test_lists_npm_scripts_at_root_and_one_level(self):
        self.npm_package("", {"dev": "vite", "build": "vite build"}, "root-pkg")
        self.npm_package("web", {"test": "vitest"}, "web-pkg")
        self.write("node_modules/x/package.json", json.dumps({"scripts": {"bad": "x"}}))
        result = tasks.list_tasks(self.handler, "GET", query(ws="w", kinds="npm"), {})
        labels = {(item["kind"], item["group"], item["label"]) for item in result["tasks"]}
        self.assertIn(("npm", "root-pkg", "dev"), labels)
        self.assertIn(("npm", "web-pkg", "test"), labels)
        self.assertNotIn("bad", {label for _, _, label in labels})
        self.assertFalse(any("command" in item for item in result["tasks"]))

    def test_lists_maven_phases_with_modules(self):
        self.write(
            "pom.xml",
            "<project><artifactId>app</artifactId><modules><module>core</module></modules></project>",
        )
        self.write("core/pom.xml", "<project><artifactId>core-lib</artifactId></project>")
        result = tasks.list_tasks(self.handler, "GET", query(ws="w", kinds="maven"), {})
        ids = {item["id"] for item in result["tasks"]}
        self.assertIn("maven||test", ids)
        self.assertIn("maven|core|package", ids)
        groups = {item["group"] for item in result["tasks"]}
        self.assertEqual(groups, {"app", "core-lib"})

    def test_gradle_lists_fallback_without_running_gradle(self):
        self.write("build.gradle", "plugins { id 'java' }")
        started = time.time()
        result = tasks.list_tasks(self.handler, "GET", query(ws="w", kinds="gradle"), {})
        self.assertLess(time.time() - started, 2)
        labels = {item["label"] for item in result["tasks"]}
        self.assertEqual(labels, {"build", "test", "run", "clean"})
        self.assertTrue(all(item["group"] == "常用" for item in result["tasks"]))

    def test_list_does_not_strip_cached_commands(self):
        # 列清单只削发出去的那份；缓存里的 command 留着给 tasks/run 用。
        cached = [
            {
                "id": "gradle|build",
                "kind": "gradle",
                "label": "build",
                "group": "Gradle",
                "dir": "",
                "command": ["./gradlew", "build"],
            }
        ]
        tasks.GRADLE_CACHE[str(self.root)] = (time.time(), cached, "")
        result = tasks.list_tasks(self.handler, "GET", query(ws="w", kinds="gradle"), {})
        self.assertNotIn("command", result["tasks"][0])
        self.assertEqual(cached[0]["command"], ["./gradlew", "build"])

    def test_missing_workspace_returns_error(self):
        result = tasks.list_tasks(self.handler, "GET", query(ws="nope"), {})
        self.assertEqual(result["tasks"], [])
        self.assertIn("没有这个工作区", result["error"])

    def test_run_rejects_unknown_task(self):
        self.npm_package("", {"dev": "vite"}, "pkg")
        result = tasks.run_task(self.handler, "POST", query(ws="w", kinds="npm"), {"id": "npm||nope"})
        self.assertIn("任务不在清单里", result["error"])

    def test_log_keeps_output_and_reports_exit(self):
        proc = subprocess.Popen(
            ["sh", "-c", "printf 'one\\ntwo\\n'"],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        run = {
            "id": "r1",
            "ws": "w",
            "label": "demo",
            "proc": proc,
            "output": "",
            "truncated": False,
            "code": None,
            "started": time.time(),
            "ended": None,
            "lock": threading.Lock(),
        }
        tasks._pump(run)
        tasks.RUNS["r1"] = run
        data = tasks.read_log(self.handler, "GET", query(id="r1"), {})
        self.assertEqual(data["state"], "done")
        self.assertEqual(data["exitCode"], 0)
        self.assertIn("one", data["output"])
        self.assertIn("two", data["output"])

    def test_log_and_stop_reject_unknown_run(self):
        self.assertIn("没有这个任务运行记录", tasks.read_log(self.handler, "GET", query(id="x"), {})["error"])
        self.assertIn("没有这个任务运行记录", tasks.stop_task(self.handler, "POST", query(), {"id": "x"})["error"])


if __name__ == "__main__":
    unittest.main()
