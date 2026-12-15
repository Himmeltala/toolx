#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-11-14 20:30:17
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\py-shared\tests\test_shared.py
# @Description: 共享层第一批小件的回归：fileio、pathutil、netutil、kvstore 与 testkit。

import http.client
import io
import json
import os
import stat
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from unittest import mock

try:
    import tomllib
except ImportError:  # 3.11 之前没有；这一组用例跟着跳过
    tomllib = None

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "commons"))
sys.path.insert(0, str(HERE.parent / "services"))

import homedirs
import dirwatch
import fileio
import kvstore
import metrics
import netutil
import pathutil
import runner
import stores
import testkit
import tomlout


class FileIoTest(unittest.TestCase):
    def test_read_json_returns_default_for_broken_file(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "bad.json"
            path.write_text('{"a": ', "utf-8")
            self.assertEqual(fileio.read_json(path, default={"x": 1}), {"x": 1})
            self.assertEqual(fileio.read_json(Path(td) / "missing.json", default=[]), [])

    def test_read_json_round_trip(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "ok.json"
            self.assertTrue(fileio.write_json(path, {"a": "中文"}, indent=None))
            self.assertEqual(fileio.read_json(path), {"a": "中文"})
            # 原子替换后不留下临时文件。
            self.assertFalse((Path(td) / "ok.json.tmp").exists())

    def test_atomic_write_replaces_existing(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "sub" / "a.txt"
            self.assertTrue(fileio.atomic_write_text(path, "old"))
            os.chmod(path, 0o640)
            self.assertTrue(fileio.atomic_write_text(path, "new"))
            self.assertEqual(path.read_text("utf-8"), "new")
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o640)
            self.assertFalse((path.parent / "a.txt.tmp").exists())

    def test_atomic_write_follows_symlink(self):
        with tempfile.TemporaryDirectory() as td:
            target = Path(td) / "real.txt"
            link = Path(td) / "link.txt"
            target.write_text("old", "utf-8")
            link.symlink_to(target)
            self.assertTrue(fileio.atomic_write_text(link, "new"))
            self.assertTrue(link.is_symlink())
            self.assertEqual(target.read_text("utf-8"), "new")

    def test_atomic_write_reports_errors(self):
        with tempfile.TemporaryDirectory() as td:
            seen = []
            path = Path(td) / "dir"
            path.mkdir()
            # 目标是目录，替换会失败，回调接住而不往上抛。
            self.assertFalse(fileio.atomic_write_text(path, "x", on_error=seen.append))
            self.assertTrue(seen)

    def test_write_text_preserves_crlf(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "crlf.txt"
            path.write_bytes(b"a\r\nb\r\n")
            size = fileio.write_text_preserve_newlines(path, "x\ny\n")
            self.assertEqual(path.read_bytes(), b"x\r\ny\r\n")
            self.assertEqual(size, len(b"x\r\ny\r\n"))

    def test_write_text_preserves_lf(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "lf.txt"
            path.write_bytes(b"a\nb\n")
            fileio.write_text_preserve_newlines(path, "x\r\ny\r\n")
            self.assertEqual(path.read_bytes(), b"x\ny\n")

    def test_write_text_preserves_mode(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "mode.txt"
            path.write_bytes(b"a\n")
            os.chmod(path, 0o640)
            fileio.write_text_preserve_newlines(path, "b\n")
            self.assertEqual(path.read_bytes(), b"b\n")
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o640)
            self.assertEqual([p.name for p in Path(td).iterdir()], ["mode.txt"])

    def test_write_stream_atomic(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "up.bin"
            self.assertEqual(fileio.write_stream_atomic(path, io.BytesIO(b"abc"), 3), 3)
            self.assertEqual(path.read_bytes(), b"abc")
            with self.assertRaises(FileExistsError):
                fileio.write_stream_atomic(path, io.BytesIO(b"x"), 1)
            self.assertEqual(path.read_bytes(), b"abc")
            os.chmod(path, 0o640)
            fileio.write_stream_atomic(path, io.BytesIO(b"xy"), 2, overwrite=True)
            self.assertEqual(path.read_bytes(), b"xy")
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o640)
            with self.assertRaises(EOFError):
                fileio.write_stream_atomic(path, io.BytesIO(b"z"), 3, overwrite=True)
            self.assertEqual(path.read_bytes(), b"xy")
            self.assertEqual([p.name for p in Path(td).iterdir()], ["up.bin"])

    def test_preview_detects_binary_and_encoding(self):
        with tempfile.TemporaryDirectory() as td:
            binary = Path(td) / "b.bin"
            binary.write_bytes(b"a\x00b")
            with self.assertRaises(fileio.PreviewError) as caught:
                fileio.read_text_preview(binary)
            self.assertEqual(caught.exception.kind, "binary")

            latin = Path(td) / "l.txt"
            latin.write_bytes(b"\xff")
            with self.assertRaises(fileio.PreviewError) as caught:
                fileio.read_text_preview(latin)
            self.assertEqual(caught.exception.kind, "encoding")

            big = Path(td) / "big.txt"
            big.write_bytes(b"12345")
            with self.assertRaises(fileio.PreviewError) as caught:
                fileio.read_text_preview(big, max_bytes=4)
            self.assertEqual(caught.exception.kind, "too_large")
            self.assertEqual(caught.exception.size, 5)
            self.assertEqual(caught.exception.max_bytes, 4)

    def test_preview_returns_utf8_text(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "a.txt"
            path.write_text("你好\n", "utf-8")
            self.assertEqual(fileio.read_text_preview(path), "你好\n")


class BrowseTest(unittest.TestCase):
    def test_list_dirs_options(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            (base / "visible").mkdir()
            (base / ".hidden").mkdir()
            (base / "link").symlink_to(base / "visible", target_is_directory=True)
            with mock.patch.dict(os.environ, {"HOME": td}):
                default = [item["name"] for item in homedirs.list_dirs("")["entries"]]
                hidden = [item["name"] for item in homedirs.list_dirs("", include_hidden=True)["entries"]]
                no_links = [item["name"] for item in homedirs.list_dirs("", follow_links=False)["entries"]]
                limited = homedirs.list_dirs("", limit=1)
            self.assertIn("visible", default)
            self.assertIn("link", default)
            self.assertNotIn(".hidden", default)
            self.assertIn(".hidden", hidden)
            self.assertNotIn("link", no_links)
            self.assertTrue(limited["truncated"])
            self.assertEqual(len(limited["entries"]), 1)


class PathUtilTest(unittest.TestCase):
    def test_safe_relative_rejects_escape(self):
        for rel in ("", "/etc/passwd", "../x", "a/../b"):
            with self.assertRaises(pathutil.PathError, msg=rel):
                pathutil.safe_relative(rel, "文件路径")
        self.assertEqual(pathutil.safe_relative("a/b.txt", "文件路径"), "a/b.txt")

    def test_within_follows_symlinks(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            root = base / "root"
            outside = base / "outside"
            root.mkdir()
            outside.mkdir()
            (root / "a.txt").write_text("a", "utf-8")
            (outside / "secret.txt").write_text("s", "utf-8")
            self.assertTrue(pathutil.within(root / "a.txt", root))
            self.assertTrue(pathutil.within(root / ".." / "root" / "a.txt", root))
            os.symlink(str(outside), str(root / "link"))
            self.assertFalse(pathutil.within(root / "link" / "secret.txt", root))
            self.assertFalse(pathutil.within(outside / "secret.txt", root))

    def test_static_target(self):
        with tempfile.TemporaryDirectory() as td:
            static = Path(td) / "static"
            (static / "sub").mkdir(parents=True)
            (static / "index.html").write_text("index", "utf-8")
            (static / "sub" / "index.html").write_text("sub", "utf-8")
            root = static.resolve()
            self.assertEqual(pathutil.static_target(static, "/"), root / "index.html")
            self.assertEqual(pathutil.static_target(static, "/sub"), root / "sub" / "index.html")
            self.assertIsNone(pathutil.static_target(static, "/../x"))
            outside = Path(td) / "outside"
            outside.mkdir()
            (outside / "x.txt").write_text("x", "utf-8")
            os.symlink(str(outside), str(static / "link"))
            self.assertIsNone(pathutil.static_target(static, "/link/x.txt"))


class NetUtilTest(unittest.TestCase):
    def test_loopback_addresses(self):
        self.assertTrue(netutil.is_loopback_address("127.0.0.1"))
        self.assertTrue(netutil.is_loopback_address("::1"))
        self.assertTrue(netutil.is_loopback_address("::ffff:127.0.0.1"))
        self.assertFalse(netutil.is_loopback_address("192.168.1.20"))
        self.assertFalse(netutil.is_loopback_address("::ffff:192.168.1.20"))
        self.assertFalse(netutil.is_loopback_address("not-an-ip"))

    def test_loopback_hosts(self):
        self.assertTrue(netutil.is_loopback_host("localhost"))
        self.assertTrue(netutil.is_loopback_host("127.0.0.1"))
        self.assertFalse(netutil.is_loopback_host("192.168.1.20"))
        self.assertFalse(netutil.is_loopback_host("localhost.example"))

    def test_parse_host(self):
        self.assertEqual(netutil.parse_host("localhost"), "localhost")
        self.assertEqual(netutil.parse_host("::1"), "::1")
        with self.assertRaises(ValueError) as caught:
            netutil.parse_host("example.com")
        self.assertIn("--host example.com", str(caught.exception))

    def test_any_host_and_url(self):
        self.assertTrue(netutil.is_any_host("0.0.0.0"))
        self.assertTrue(netutil.is_any_host("::"))
        self.assertTrue(netutil.is_any_host(""))
        self.assertFalse(netutil.is_any_host("127.0.0.1"))
        self.assertEqual(netutil.host_url("127.0.0.1", 8080), "http://127.0.0.1:8080/")
        self.assertTrue(netutil.guess_lan_address())


class LineStoreTest(unittest.TestCase):
    def test_set_get_remove_and_file_format(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "store.txt"
            store = kvstore.LineStore(path)
            store.set("a", "1")
            store.set("b", "2")
            self.assertEqual(store.get("a"), "1")
            self.assertEqual(store.all(), {"a": "1", "b": "2"})
            self.assertEqual(path.read_text("utf-8"), "a\x1f1\nb\x1f2\n")
            store.set("a", "")
            self.assertIsNone(store.get("a"))
            store.remove("b")
            self.assertEqual(kvstore.LineStore(path).all(), {})

    def test_allow_empty(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "store.txt"
            store = kvstore.LineStore(path, allow_empty=True)
            store.set("a", "")
            self.assertEqual(store.get("a"), "")
            self.assertEqual(kvstore.LineStore(path, allow_empty=True).all(), {"a": ""})

    def test_hooks_and_validation(self):
        class Store(kvstore.LineStore):
            def normalize(self, value):
                return " ".join((value or "").split())

            def validate(self, key, value):
                if len(value) > 5:
                    raise ValueError("太长")

            def decode(self, key, value):
                return value.upper()

        with tempfile.TemporaryDirectory() as td:
            store = Store(Path(td) / "store.txt")
            store.set("a", "  x   y ")
            self.assertEqual(store.get("a"), "X Y")
            self.assertEqual(store.all(), {"a": "X Y"})
            with self.assertRaises(ValueError):
                store.set("b", "123456")

    def test_concurrent_writes(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "store.txt"
            store = kvstore.LineStore(path)
            threads = []

            def worker(index):
                store.set("k%d" % index, "v%d" % index)

            for index in range(20):
                thread = threading.Thread(target=worker, args=(index,))
                threads.append(thread)
                thread.start()
            for thread in threads:
                thread.join()
            data = kvstore.LineStore(path).all()
            self.assertEqual(len(data), 20)
            self.assertEqual(data["k7"], "v7")


class _SmokeHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        if self.path.startswith("/api/stream"):
            body = b"event: tick\ndata: {\"n\": 1}\n\n"
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        body = json.dumps({"ok": True}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        payload = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        body = json.dumps({"echo": payload}, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class TestkitTest(unittest.TestCase):
    def test_load_module(self):
        module = testkit.load_module("shared_fileio_probe", Path(fileio.__file__))
        self.assertTrue(hasattr(module, "read_json"))

    def test_server_sse_and_json(self):
        with tempfile.TemporaryDirectory() as td:
            with testkit.serve(_SmokeHandler, static=td, api_prefix="/api") as server:
                status, payload = testkit.json_call(server.base, "/ping")
                self.assertEqual(status, 200)
                self.assertTrue(payload["ok"])

                status, payload = testkit.json_call(server.base, "/echo", {"x": 1})
                self.assertEqual(status, 200)
                self.assertEqual(payload["echo"], {"x": 1})

                conn = http.client.HTTPConnection("127.0.0.1", server.port, timeout=10)
                conn.request("GET", "/api/stream")
                resp = conn.getresponse()
                event, data = testkit.read_sse_event(resp)
                self.assertEqual(event, "tick")
                self.assertEqual(json.loads(data), {"n": 1})
                resp.close()
                conn.close()

    def test_poll_until(self):
        state = {"count": 0}

        def step():
            state["count"] += 1
            return state["count"] >= 3

        self.assertTrue(testkit.poll_until(step, timeout=2, interval=0.01))
        with self.assertRaises(AssertionError):
            testkit.poll_until(lambda: False, timeout=0.05, interval=0.01, message="没等到")


class HomeStoreTest(unittest.TestCase):
    def test_empty_value_removes_row(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "node.tsv"
            store = stores.HomeStore(path, "Node")
            store.set("ws1", "/opt/node20")
            store.set("ws2", "/opt/node18")
            self.assertEqual(store.get("ws1"), "/opt/node20")
            store.set("ws1", "")
            self.assertEqual(store.get("ws1"), "")

    def test_attach_home_marks_missing(self):
        with tempfile.TemporaryDirectory() as td:
            store = stores.HomeStore(Path(td) / "node.tsv", "Node")
            store.set("ok", td)
            store.set("gone", "/nonexistent/nodex")

            snapshot = {"workspaces": [{"id": "ok"}, {"id": "gone"}, {"id": "none"}]}
            out = stores.attach_home(snapshot, store, "node", lambda value: Path(value).is_dir())

            self.assertEqual(out["workspaces"][0]["node"], td)
            self.assertFalse(out["workspaces"][0]["node_missing"])
            self.assertTrue(out["workspaces"][1]["node_missing"])
            self.assertEqual(out["workspaces"][2]["node"], "")


class LayoutStoreTest(unittest.TestCase):
    def test_round_trip_and_cleaning(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "groups.json"
            store = stores.LayoutStore(path)
            self.assertEqual(store.nodes(), [])

            out = store.set(
                [
                    {"kind": "group", "id": "g1", "name": "  前端\n组 ", "parent": "", "order": 1.5, "path": "/work/front"},
                    {"kind": "ws", "id": "ws1", "parent": "g1", "name": "多余的字段", "order": "bad"},
                    {"kind": "group", "id": "g2", "name": "", "parent": ""},
                    {"kind": "nope", "id": "x"},
                    "不是对象",
                ]
            )
            self.assertEqual(
                out,
                [
                    {"kind": "group", "id": "g1", "name": "前端 组", "parent": "", "order": 1.5, "path": "/work/front"},
                    {"kind": "ws", "id": "ws1", "parent": "g1"},
                ],
            )
            self.assertEqual(store.nodes(), out)

    def test_self_parent_and_oversize_name(self):
        with tempfile.TemporaryDirectory() as td:
            store = stores.LayoutStore(Path(td) / "groups.json")
            out = store.set([{"kind": "group", "id": "g1", "name": "名" * 200, "parent": "g1"}])
            self.assertEqual(out[0]["parent"], "")
            self.assertEqual(len(out[0]["name"]), stores.LAYOUT_MAX_NAME)

    def test_rejects_too_many_nodes_and_bad_payload(self):
        with tempfile.TemporaryDirectory() as td:
            store = stores.LayoutStore(Path(td) / "groups.json")
            with self.assertRaises(Exception):
                store.set("不是数组")
            many = [{"kind": "ws", "id": "w%s" % i} for i in range(stores.LAYOUT_MAX_NODES + 1)]
            with self.assertRaises(Exception):
                store.set(many)

    def test_drop_removes_only_the_named_node(self):
        with tempfile.TemporaryDirectory() as td:
            store = stores.LayoutStore(Path(td) / "groups.json")
            store.set(
                [
                    {"kind": "group", "id": "g1", "name": "组"},
                    {"kind": "ws", "id": "ws1", "parent": "g1"},
                    {"kind": "ws", "id": "ws2"},
                ]
            )
            out = store.drop("ws", "ws1")
            self.assertEqual([node["id"] for node in out], ["g1", "ws2"])
            self.assertEqual(store.nodes(), out)

    def test_broken_file_reads_as_empty(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "groups.json"
            path.write_text('{"nodes": ', "utf-8")
            self.assertEqual(stores.LayoutStore(path).nodes(), [])

    def test_attach_layout(self):
        with tempfile.TemporaryDirectory() as td:
            store = stores.LayoutStore(Path(td) / "groups.json")
            store.set([{"kind": "group", "id": "g1", "name": "前端"}])
            snapshot = stores.attach_layout({"workspaces": []}, store)
            self.assertEqual(snapshot["groups"], [{"kind": "group", "id": "g1", "name": "前端", "parent": ""}])
            self.assertEqual(stores.attach_layout({"workspaces": []}, None), {"workspaces": []})


class ParseReserveTest(unittest.TestCase):
    def test_splits_short_and_long_rows(self):
        runid, path, args, gen, row = runner.parse_reserve(
            runner.FS.join(["run1", "/work", "mvn run", "a", "b", "gen"])
        )
        self.assertEqual((runid, path, args, gen), ("run1", "/work", "mvn run", "gen"))
        self.assertEqual(row, runner.FS.join(["a", "b"]))

    def test_leading_empty_field_is_dropped(self):
        runid, path, _args, gen, row = runner.parse_reserve(
            runner.FS.join(["", "run1", "/work", "npm run dev", "line", "gen"])
        )
        self.assertEqual((runid, path, gen), ("run1", "/work", "gen"))
        self.assertEqual(row, "line")

    def test_short_reply_rejected(self):
        with self.assertRaises(runner.ApiError) as caught:
            runner.parse_reserve(runner.FS.join(["run1", "/work"]), "nodex")
        self.assertEqual(caught.exception.status, 500)
        self.assertIn("nodex 没有给出启动参数", caught.exception.message)


NET_DEV = """Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:    1000       1    0    0    0     0          0         0     1000       1    0    0    0     0       0          0
  eth0: 2000000    2000    0    0    0     0          0         0   500000     500    0    0    0     0       0          0
"""

NET_ROUTE = """Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT
eth0\t00000000\t0100A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0
wlan0\t00000000\t0100A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0
eth0\t0000A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0
"""


class MetricsNetTest(unittest.TestCase):
    """网速：按默认出口网卡的收发计数差算，计数回落按 0 算。"""

    def files(self, td, dev, route=NET_ROUTE):
        base = Path(td)
        dev_path = base / "net-dev"
        route_path = base / "net-route"
        dev_path.write_text(dev, "utf-8")
        route_path.write_text(route, "utf-8")
        return str(dev_path), str(route_path)

    def test_parse_net_dev_reads_rx_and_tx(self):
        counters = metrics.parse_net_dev(NET_DEV)
        self.assertEqual(counters["eth0"], (2000000, 500000))
        self.assertEqual(counters["lo"], (1000, 1000))

    def test_default_iface_takes_lowest_metric(self):
        self.assertEqual(metrics.default_iface(NET_ROUTE), "eth0")

    def test_net_needs_two_samples(self):
        with tempfile.TemporaryDirectory() as td:
            dev, route = self.files(td, NET_DEV)
            ticks = iter([10.0, 12.0])
            meter = metrics.Metrics(
                home=td, net_dev=dev, net_route=route, clock=lambda: next(ticks)
            )
            self.assertIsNone(meter.net())

            after = NET_DEV.replace("2000000", "2020480").replace("500000", "504096")
            Path(dev).write_text(after, "utf-8")
            self.assertEqual(
                meter.net(), {"down": 10240, "up": 2048, "iface": "eth0"}
            )

    def test_net_counts_counter_reset_as_zero(self):
        with tempfile.TemporaryDirectory() as td:
            dev, route = self.files(td, NET_DEV)
            ticks = iter([10.0, 11.0])
            meter = metrics.Metrics(
                home=td, net_dev=dev, net_route=route, clock=lambda: next(ticks)
            )
            meter.net()
            reset = NET_DEV.replace("2000000", "100").replace("500000", "100")
            Path(dev).write_text(reset, "utf-8")
            self.assertEqual(meter.net(), {"down": 0, "up": 0, "iface": "eth0"})


@unittest.skipIf(tomllib is None, "需要 Python 3.11 的 tomllib")
class TomlOutTest(unittest.TestCase):
    def test_scalars_tables_and_inline_tables_round_trip(self):
        doc = {
            "models": {
                "deepseek-flash": {
                    "off": tomlout.Inline(hit=0.02, miss=1.0, output=4.0),
                    "peak": tomlout.Inline(hit=0.04, miss=2.0, output=8.0),
                },
                "free-model": {"free": True},
            },
            "aliases": {"deepseek-v4.1-flash": "deepseek-flash"},
            "peak": {
                "timezone": "Asia/Shanghai",
                "windows": ["09:00-12:00", "14:00-18:00"],
                "weekdays": [0, 1, 2, 3, 4],
                "holidays": [],
            },
        }
        text = tomlout.dumps(doc, header="# 价格表")
        self.assertTrue(text.startswith("# 价格表\n"))
        self.assertEqual(
            tomllib.loads(text),
            {
                "models": {
                    "deepseek-flash": {
                        "off": {"hit": 0.02, "miss": 1.0, "output": 4.0},
                        "peak": {"hit": 0.04, "miss": 2.0, "output": 8.0},
                    },
                    "free-model": {"free": True},
                },
                "aliases": {"deepseek-v4.1-flash": "deepseek-flash"},
                "peak": {
                    "timezone": "Asia/Shanghai",
                    "windows": ["09:00-12:00", "14:00-18:00"],
                    "weekdays": [0, 1, 2, 3, 4],
                    "holidays": [],
                },
            },
        )

    def test_keys_and_strings_are_quoted_when_needed(self):
        doc = {"models": {"带.点的 名字": {"note": '引号 " 与换行\n'}}}
        text = tomlout.dumps(doc)
        self.assertIn('[models."带.点的 名字"]', text)
        self.assertEqual(
            tomllib.loads(text),
            {"models": {"带.点的 名字": {"note": '引号 " 与换行\n'}}},
        )

    def test_empty_document(self):
        self.assertEqual(tomlout.dumps({}), "\n")


@unittest.skipUnless(sys.platform.startswith("linux"), "inotify 只在 Linux 上")
class DirWatchTest(unittest.TestCase):
    """inotify 按需 watcher：开始时只盯根，页面读过的目录再补 watch。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="dirwatch-")
        self.root = Path(self.tmp.name)
        (self.root / "sub").mkdir()
        self.watch = dirwatch.DirWatch(str(self.root)).start()
        self.assertTrue(self.watch.watch_dir(self.root / "sub"))

    def tearDown(self):
        self.watch.close()
        self.tmp.cleanup()

    def drain(self, want, timeout=3):
        """等事件到齐：内核可能分成几批给，攒到看见想要的路径为止。"""
        seen = []
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            got = self.watch.wait(min(0.2, max(0.05, deadline - time.monotonic())))
            if got is None:
                continue
            seen.extend(got[0])
            if want in seen:
                break
        return seen

    def test_create_modify_delete_and_rename(self):
        target = self.root / "sub" / "a.txt"
        target.write_text("one\n", "utf-8")
        self.assertIn("sub/a.txt", self.drain("sub/a.txt"))

        target.write_text("two\n", "utf-8")
        self.assertIn("sub/a.txt", self.drain("sub/a.txt"))

        renamed = self.root / "sub" / "b.txt"
        target.rename(renamed)
        seen = self.drain("sub/b.txt")
        self.assertIn("sub/b.txt", seen)
        self.assertIn("sub/a.txt", seen)

        renamed.unlink()
        self.assertIn("sub/b.txt", self.drain("sub/b.txt"))

    def test_new_directory_gets_watched(self):
        folder = self.root / "deep"
        folder.mkdir()
        self.assertIn("deep", self.drain("deep"))

        (folder / "x.txt").write_text("x\n", "utf-8")
        self.assertIn("deep/x.txt", self.drain("deep/x.txt"))

    def test_vcs_internals_wake_but_do_not_reach_the_tree(self):
        vcs = self.root / ".git"
        vcs.mkdir()
        (vcs / "HEAD").write_text("ref: refs/heads/main\n", "utf-8")
        self.assertEqual(self.drain(".git/HEAD", timeout=0.5), [])

    def test_start_watches_root_only(self):
        extra = self.root / "extra"
        extra.mkdir()
        watch = dirwatch.DirWatch(str(self.root)).start()
        self.addCleanup(watch.close)
        self.assertEqual(watch.count, 1)

    def test_directory_cap_stops_new_watches(self):
        watch = dirwatch.DirWatch(str(self.root), max_dirs=1).start()
        self.addCleanup(watch.close)
        self.assertFalse(watch.watch_dir(self.root / "sub"))
        self.assertTrue(watch.exhausted)

    def test_unwatch_and_moved_directory_keep_mapping_consistent(self):
        moved = self.root / "moved"
        (self.root / "sub").rename(moved)
        self.assertTrue(self.watch.watch_dir(moved))
        self.assertEqual(self.watch.count, 2)
        self.assertNotIn(str(self.root / "sub"), self.watch.by_path)
        self.assertIn(str(moved), self.watch.by_path)
        self.assertTrue(self.watch.unwatch(moved))
        self.assertEqual(self.watch.count, 1)
        self.assertFalse(self.watch.unwatch(moved))


class PollDirsTest(unittest.TestCase):
    def test_polls_only_given_directories_and_reports_changed_children(self):
        with tempfile.TemporaryDirectory(prefix="polldirs-") as td:
            root = Path(td)
            (root / "sub").mkdir()
            (root / "sub" / "a.txt").write_text("one\n", "utf-8")
            snapshots = {}
            paths = [str(root), str(root / "sub")]
            self.assertEqual(dirwatch.poll_dirs(str(root), paths, snapshots), ([], False))
            self.assertEqual(dirwatch.poll_dirs(str(root), paths, snapshots), ([], False))

            (root / "sub" / "a.txt").write_text("two\n", "utf-8")
            changed, overflow = dirwatch.poll_dirs(str(root), paths, snapshots)
            self.assertFalse(overflow)
            self.assertEqual(changed, ["sub/a.txt"])

    def test_unexpanded_nested_changes_are_not_scanned(self):
        with tempfile.TemporaryDirectory(prefix="polldirs-") as td:
            root = Path(td)
            (root / "other").mkdir()
            (root / "other" / "a.txt").write_text("one\n", "utf-8")
            snapshots = {}
            paths = [str(root)]
            dirwatch.poll_dirs(str(root), paths, snapshots)
            (root / "other" / "a.txt").write_text("two\n", "utf-8")
            self.assertEqual(dirwatch.poll_dirs(str(root), paths, snapshots), ([], False))


if __name__ == "__main__":
    unittest.main()
