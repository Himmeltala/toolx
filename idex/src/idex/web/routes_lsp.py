# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\routes_lsp.py
# @Description: 代码索引的网页接口：定义、引用、符号、悬停、诊断与重命名。

import os

from web import ApiError
from lsp import LspError, LspUnavailable, apply_workspace_edit
from server_common import inside, safe_rel, view_options, workspace_lock


def _lsp_call(fn, *args):
    """语言服务器不可用回 400，请求失败回 504；所有接口共用这套映射。"""
    try:
        return fn(*args)
    except LspUnavailable as exc:
        raise ApiError(400, str(exc))
    except LspError as exc:
        raise ApiError(504, str(exc))


class LspRoutes:
    """路由表里 lsp/* 那几条的实现，靠 MRO 混进 Handler。"""

    def _lsp_status(self):
        # 不拉进程，只报各语言服务器装没装；同样只认本机，免得把本机有什么暴露出去。
        self._check_write()
        if self.lsp is None:
            raise ApiError(404, "代码索引没有起来")
        return {"servers": self.lsp.status()}

    def _lsp_definition(self, body):
        return self._lsp_query(body, "definition")

    def _lsp_target(self, body):
        self._check_write()
        if self.lsp is None:
            raise ApiError(404, "代码索引没有起来")
        ws = self.store.find(str(body.get("ws", "")))
        if ws is None:
            raise ApiError(404, "没有这个工作区：%s" % body.get("ws", ""))
        rel = safe_rel(str(body.get("path", "")))
        full = os.path.join(ws["root"], rel)
        if not inside(ws["root"], full) or not os.path.isfile(full):
            raise ApiError(400, "文件不存在：%s" % rel)
        return ws, rel

    def _lsp_file_args(self, body):
        ws, rel = self._lsp_target(body)
        text = body.get("text")
        if not isinstance(text, str):
            raise ApiError(400, "要把文件内容一起带上")
        max_bytes = view_options(self.settings)["preview_bytes"]
        # UTF-8 每个字符最多 4 字节：字符数乘 4 还够就不必整份编码一次。
        too_big = len(text) > max_bytes or (
            len(text) * 4 > max_bytes and len(text.encode("utf-8")) > max_bytes
        )
        if too_big:
            raise ApiError(400, "文件太大，超过 %d KB 不做索引" % (max_bytes // 1024))
        return ws, rel, text

    def _lsp_args(self, body):
        ws, rel, text = self._lsp_file_args(body)
        try:
            line = int(body.get("line"))
            character = int(body.get("character"))
        except (TypeError, ValueError):
            raise ApiError(400, "行与列要是整数")
        if line < 0 or character < 0:
            raise ApiError(400, "行与列不能是负数")
        return ws, rel, text, line, character

    def _lsp_query(self, body, action="definition"):
        ws, rel, text, line, character = self._lsp_args(body)
        return _lsp_call(self.lsp.query, ws["id"], ws["root"], rel, text, line, character, action)

    def _lsp_symbols(self, body):
        ws, rel, text = self._lsp_file_args(body)
        return _lsp_call(self.lsp.symbols, ws["id"], ws["root"], rel, text)

    def _lsp_workspace_symbols(self, body):
        # 会把本机有哪些源码暴露出来，和单文件查询一样只许本机问。
        self._check_write()
        if self.lsp is None:
            raise ApiError(404, "代码索引没有起来")
        ws = self.store.find(str(body.get("ws", "")))
        if ws is None:
            raise ApiError(404, "没有这个工作区：%s" % body.get("ws", ""))
        query = body.get("query")
        if not isinstance(query, str) or len(query) > 200:
            raise ApiError(400, "查询词要是字符串，最长 200 字符")
        if not os.path.isdir(ws["root"]):
            raise ApiError(400, "工作区目录不在了")
        return _lsp_call(self.lsp.workspace_symbols, ws["id"], ws["root"], query)

    def _lsp_hover(self, body):
        ws, rel, text, line, character = self._lsp_args(body)
        return _lsp_call(self.lsp.hover, ws["id"], ws["root"], rel, text, line, character)

    def _lsp_completion(self, body):
        ws, rel, text, line, character = self._lsp_args(body)
        trigger = body.get("trigger") or None
        if trigger is not None and (not isinstance(trigger, str) or len(trigger) != 1):
            raise ApiError(400, "trigger 要是单个字符")
        return _lsp_call(
            self.lsp.completion, ws["id"], ws["root"], rel, text, line, character, trigger
        )

    def _lsp_format(self, body):
        ws, rel, text = self._lsp_file_args(body)
        try:
            tab_size = int(body.get("tabSize", 4))
        except (TypeError, ValueError):
            raise ApiError(400, "tabSize 要是整数")
        if tab_size < 1 or tab_size > 16:
            raise ApiError(400, "tabSize 要在 1 到 16 之间")
        insert_spaces = body.get("insertSpaces", True)
        if not isinstance(insert_spaces, bool):
            raise ApiError(400, "insertSpaces 要是布尔值")
        return _lsp_call(
            self.lsp.formatting,
            ws["id"],
            ws["root"],
            rel,
            text,
            {"tabSize": tab_size, "insertSpaces": insert_spaces},
        )

    def _lsp_diagnostics(self, body):
        # 补拉同一次同步攒下的诊断时只读快照，前端不必把全文再传一遍。
        if body.get("reuse") is True:
            ws, rel = self._lsp_target(body)
            return _lsp_call(self.lsp.diagnostics, ws["id"], ws["root"], rel, None)
        ws, rel, text = self._lsp_file_args(body)
        return _lsp_call(self.lsp.diagnostics, ws["id"], ws["root"], rel, text)

    def _lsp_rename(self, body, apply=False):
        ws, rel, text, line, character = self._lsp_args(body)
        name = body.get("newName")
        if not isinstance(name, str):
            raise ApiError(400, "要给新名字")
        data = _lsp_call(
            self.lsp.rename_plan, ws["id"], ws["root"], rel, text, line, character, name
        )
        plan = data["plan"]
        summary = {
            "server": data["server"],
            "files": [{"path": item["path"], "edits": len(item["edits"])} for item in plan],
            "total": sum(len(item["edits"]) for item in plan),
        }
        if not apply:
            return summary
        lock = workspace_lock(ws["id"])
        if not lock.acquire(blocking=False):
            raise ApiError(409, "这个工作副本上还有别的操作在跑，等它结束再重命名")
        try:
            max_bytes = view_options(self.settings)["preview_bytes"]
            applied = apply_workspace_edit(ws["root"], plan, max_bytes)
        except LspError as exc:
            raise ApiError(400, str(exc))
        finally:
            lock.release()
        return {
            "server": data["server"],
            "files": applied,
            "total": sum(item["edits"] for item in applied),
            "applied": True,
        }
