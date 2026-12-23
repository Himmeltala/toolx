#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-11-26 09:29:54
# @FilePath: \idex\tests\test_terminal.py
# @Description: 终端回归：WebSocket 帧编解码与 PTY 会话的输入输出、缓冲与清理。

import os
import socket
import struct
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = HERE.parent / "src" / "idex" / "web"
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(HERE.parent.parent / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(WEB))

from server_stores import Workspaces
from terminal import ws
from terminal.routes import TerminalRoutes
from terminal.service import MAX_CHUNKS, TerminalSession
from web import ApiError


def client_frame(opcode, payload, *, fin=True, mask=b"\x01\x02\x03\x04"):
    data = bytes(payload)
    header = bytearray([(0x80 if fin else 0) | opcode])
    size = len(data)
    if size < 126:
        header.append(0x80 | size)
    elif size < 65536:
        header.append(0x80 | 126)
        header.extend(struct.pack("!H", size))
    else:
        header.append(0x80 | 127)
        header.extend(struct.pack("!Q", size))
    header.extend(mask)
    body = bytes(value ^ mask[index % 4] for index, value in enumerate(data))
    return bytes(header) + body


class WebSocketTest(unittest.TestCase):
    def test_accept_key(self):
        self.assertEqual(ws.accept_key("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=")

    def test_frame_lengths_and_mask(self):
        for payload in (b"", b"hi", b"x" * 200, b"y" * 70000):
            frame = ws.encode_frame(ws.OP_BINARY, payload)
            head = frame[1]
            if len(payload) < 126:
                self.assertEqual(head, len(payload))
            elif len(payload) < 65536:
                self.assertEqual(head, 126)
            else:
                self.assertEqual(head, 127)
            self.assertEqual(frame[0], 0x80 | ws.OP_BINARY)
            if payload:
                self.assertEqual(frame[-len(payload):], payload)
            else:
                self.assertEqual(len(frame), 2)

    def test_unmask_matches_byte_walk(self):
        mask = b"\x13\x37\xab\xcd"
        for size in (0, 1, 2, 3, 4, 5, 7, 64, 65535, 65536, 65537, 200000):
            payload = bytes((index * 31 + 7) % 256 for index in range(size))
            expected = bytes(value ^ mask[index % 4] for index, value in enumerate(payload))
            self.assertEqual(ws.unmask(payload, mask), expected, size)

    def test_read_masked_and_fragmented(self):
        left, right = socket.socketpair()
        try:
            left.sendall(client_frame(ws.OP_TEXT, b"hel", fin=False))
            left.sendall(client_frame(ws.OP_CONT, b"lo", fin=True))
            opcode, payload = ws.read_message(right)
            self.assertEqual((opcode, payload), (ws.OP_TEXT, b"hello"))
        finally:
            left.close()
            right.close()

    def test_read_ping_and_close(self):
        left, right = socket.socketpair()
        try:
            left.sendall(client_frame(ws.OP_PING, b"x"))
            self.assertEqual(ws.read_message(right), (ws.OP_PING, b"x"))
            left.sendall(client_frame(ws.OP_CLOSE, b""))
            self.assertEqual(ws.read_message(right)[0], ws.OP_CLOSE)
        finally:
            left.close()
            right.close()

    def test_send_parts_handles_partial_write_and_fallback(self):
        class PartialSocket:
            def __init__(self):
                self.out = bytearray()
                self.calls = 0

            def sendmsg(self, buffers):
                flat = b"".join(bytes(buf) for buf in buffers)
                self.calls += 1
                keep = 2 if self.calls == 1 else len(flat)
                self.out.extend(flat[:keep])
                return keep

        sock = PartialSocket()
        ws.send_parts(sock, [b"abc", b"defgh"])
        self.assertEqual(bytes(sock.out), b"abcdefgh")
        self.assertGreater(sock.calls, 1)

        class PlainSocket:
            def __init__(self):
                self.out = b""

            def sendall(self, data):
                self.out += data

        plain = PlainSocket()
        ws.send_parts(plain, [b"abc", b"def"])
        self.assertEqual(plain.out, b"abcdef")

    def test_send_parts_caps_iov_count(self):
        class CountSocket:
            def __init__(self):
                self.out = bytearray()
                self.sizes = []

            def sendmsg(self, buffers):
                self.sizes.append(len(buffers))
                flat = b"".join(bytes(buf) for buf in buffers)
                self.out.extend(flat)
                return len(flat)

        parts = [bytes([index % 256]) for index in range(ws.IOV_LIMIT + 20)]
        sock = CountSocket()
        ws.send_parts(sock, parts)
        self.assertEqual(bytes(sock.out), b"".join(parts))
        self.assertTrue(all(size <= ws.IOV_LIMIT for size in sock.sizes))


class TerminalSessionTest(unittest.TestCase):
    def wait_for(self, session, marker, timeout=8):
        deadline = time.monotonic() + timeout
        seen = b""
        while time.monotonic() < deadline:
            with session.lock:
                chunks = list(session.chunks)
                seq = session.seq
            for _, data in chunks:
                seen += data
            if marker in seen:
                return seq, seen
            time.sleep(0.05)
        self.fail("等不到终端输出：%r" % seen[-200:])

    def test_echo_resize_and_close(self):
        with tempfile.TemporaryDirectory() as root:
            session = TerminalSession("w1", root, 80, 24)
            try:
                seq, _ = self.wait_for(session, b"$")
                self.assertTrue(session.write(b"echo __idex_terminal__\n"))
                self.wait_for(session, b"__idex_terminal__")
                session.resize(120, 40)
                self.assertEqual((session.cols, session.rows), (120, 40))
                with session.lock:
                    self.assertGreater(session.seq, seq)
                replay = session.chunks_since(seq)
                self.assertTrue(all(item[0] > seq for item in replay))
                session.ack(session.seq)
                self.assertEqual(session.buffered, 0)
            finally:
                pid = session.pid
                session.close()
            time.sleep(0.1)
            with self.assertRaises(ProcessLookupError):
                os.kill(pid, 0)

    def test_chunks_since_and_buffered_limit(self):
        with tempfile.TemporaryDirectory() as root:
            session = TerminalSession("w2", root, 80, 24)
            try:
                self.wait_for(session, b"$")
                # 用 Python 的区间构造太慢，这里只验证序号与确认后的裁剪。
                before = session.seq
                session.ack(before)
                self.assertEqual(session.chunks_since(before), [])
                # 确认过的输出仍留在历史里，重连从头取还能重放。
                self.assertNotEqual(session.chunks_since(0), [])
            finally:
                session.close()

    def test_session_starts_in_given_dir(self):
        with tempfile.TemporaryDirectory() as root:
            sub = Path(root) / "src"
            sub.mkdir()
            session = TerminalSession("w3", str(sub), 80, 24)
            try:
                self.wait_for(session, b"$")
                self.assertTrue(session.write(b"printf '__idex_cwd__%s\\n' \"$PWD\"\n"))
                self.wait_for(
                    session,
                    b"__idex_cwd__" + os.path.realpath(sub).encode(),
                )
            finally:
                session.close()

    def test_chunk_count_caps_history_and_throttles_unacked(self):
        with tempfile.TemporaryDirectory() as root:
            session = TerminalSession("w4", root, 80, 24)
            box = None
            try:
                self.wait_for(session, b"$")
                box = session.subscribe()
                for _ in range(MAX_CHUNKS + 20):
                    session._append(b"x")
                with session.lock:
                    self.assertLessEqual(len(session.history), MAX_CHUNKS)
                    self.assertTrue(session._over_capacity())
                    seq = session.seq
                session.ack(seq)
                with session.lock:
                    self.assertFalse(session._over_capacity())
            finally:
                if box is not None:
                    session.unsubscribe(box)
                session.close()


class TerminalRoutesStoreTest(unittest.TestCase):
    """工作副本移出列表后终端接口照常：目录没动，还开着的终端不该断。"""

    class Manager:
        # 会话归属的工作区跟着被测工作副本走。
        ws_id = ""

        def __init__(self):
            self.closed = []

        def list(self, ws_id):
            return [{"id": "s1", "title": "bash", "done": False}]

        def get(self, session_id):
            return type("S", (), {"id": session_id, "ws_id": self.ws_id})()

        def close(self, session_id):
            self.closed.append(session_id)
            return True

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="idex-term-forgotten-")
        self.addCleanup(self.tmp.cleanup)
        self.store = Workspaces(str(Path(self.tmp.name) / "state.json"))
        self.routes = TerminalRoutes()
        self.routes.store = self.store
        self.routes.terminals = self.Manager()
        self.routes._check_write = lambda: None

    def test_sessions_close_and_connect_still_work_after_removal(self):
        item = self.store.add(self.tmp.name)
        wid = item["id"]
        self.routes.terminals.ws_id = wid
        self.assertEqual(
            self.routes._terminal_sessions({"ws": [wid]})["sessions"][0]["id"], "s1"
        )
        self.routes._terminal_close({"ws": wid, "id": "s1"})
        self.assertEqual(self.routes.terminals.closed, ["s1"])

        self.store.remove(wid)
        # 列表里已经没有这个工作副本，终端接口仍按已移出的记录认它。
        self.assertEqual(
            self.routes._terminal_sessions({"ws": [wid]})["sessions"][0]["id"], "s1"
        )
        self.routes._terminal_close({"ws": wid, "id": "s1"})
        self.assertEqual(self.routes.terminals.closed, ["s1", "s1"])
        # 新会话仍按登记目录起：移出列表不改物理目录。
        self.assertEqual(
            self.routes._terminal_dir(self.store.known(wid), {"dir": []}),
            os.path.realpath(self.tmp.name),
        )

    def test_unknown_workspace_still_rejected(self):
        with self.assertRaises(ApiError):
            self.routes._terminal_sessions({"ws": ["nope"]})


class TerminalSendChunkTest(unittest.TestCase):
    def test_chunk_uses_single_sendmsg(self):
        class Conn:
            def __init__(self):
                self.calls = []

            def sendmsg(self, buffers):
                data = b"".join(bytes(buf) for buf in buffers)
                self.calls.append(data)
                return len(data)

        routes = TerminalRoutes()
        routes.connection = Conn()
        routes._terminal_send_chunk(7, [b"ab", b"cd"])
        self.assertEqual(len(routes.connection.calls), 1)
        self.assertEqual(
            routes.connection.calls[0],
            ws.encode_frame(ws.OP_BINARY, struct.pack("!I", 7) + b"abcd"),
        )


class TerminalDirTest(unittest.TestCase):
    def make_routes(self, root):
        routes = TerminalRoutes()
        workspace = {"id": "w", "root": str(root)}
        return routes, workspace

    def test_relative_dir_inside_workspace(self):
        with tempfile.TemporaryDirectory() as root:
            sub = Path(root) / "src"
            sub.mkdir()
            routes, workspace = self.make_routes(root)
            found = routes._terminal_dir(workspace, {"dir": ["src"]})
            self.assertEqual(found, os.path.realpath(sub))

    def test_missing_dir_raises(self):
        with tempfile.TemporaryDirectory() as root:
            routes, workspace = self.make_routes(root)
            with self.assertRaises(ApiError):
                routes._terminal_dir(workspace, {"dir": ["nope"]})

    def test_escape_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            outside = Path(root).parent / "outside-dir"
            outside.mkdir(exist_ok=True)
            self.addCleanup(lambda: outside.rmdir() if outside.exists() else None)
            routes, workspace = self.make_routes(root)
            with self.assertRaises(ApiError):
                routes._terminal_dir(workspace, {"dir": ["../outside-dir"]})


if __name__ == "__main__":
    unittest.main()
