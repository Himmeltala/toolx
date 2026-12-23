# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-22 21:25:36
# @FilePath: \idex\src\idex\web\routes_browse.py
# @Description: 浏览目录的网页接口：目录树、取文件、下载、搜索与增删改。

import os
import posixpath
import shutil
import tempfile

from web import ApiError, STREAMED

from archive import compress_lock, discard_archive, zipx_pack, zipx_pack_entries, zipx_unpack
from browse_fs import (
    browse_file_info,
    browse_files,
    browse_list,
    browse_rel,
    copy_entries,
    delete_entry,
    entry_stat,
    make_entry,
    move_entry,
    rename_entry,
    save_file,
)
from extension_host import EXTENSION_HOST
from file_watch import FILE_WATCH
from search import browse_search
from server_common import inside, view_options
from settings_schema import SEARCH_IGNORE_DEFAULTS
# 每个工作区最近一次搜索的代次；新请求换了代，旧的那个扫到一半就停。
SEARCH_TOKENS = {}
# 大目录打包可能很久，给个上限；超时当失败回给页面。
def _browse_compress(handler, body):
    """把工作区里的一个目录压成同级同名 zip；已存在的包不覆盖。"""
    handler._check_write()
    ws = handler.store.find(str(body.get("ws", "")))
    if ws is None:
        raise ApiError(404, "没有这个工作区")
    # 与浏览接口同一套根：登记目录本身；尾斜杠去掉，"." 与根目录一样不能压。
    root = ws["root"]
    rel = posixpath.normpath(browse_rel(str(body.get("path", ""))).rstrip("/"))
    if not rel or rel == ".":
        raise ApiError(400, "工作区根目录不能压缩：包会落到工作区外")
    target = os.path.join(root, rel)
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if os.path.realpath(target) == os.path.realpath(root):
        raise ApiError(400, "工作区根目录不能压缩：包会落到工作区外")
    if not os.path.isdir(target):
        raise ApiError(400, "只能压缩目录：%s" % rel)
    parent = os.path.dirname(target)
    archive = os.path.join(parent, os.path.basename(target) + ".zip")

    def pack():
        # 断链的符号链接也算已存在；否则 zipx 会顺着它写到别处。
        if os.path.lexists(archive):
            raise ApiError(409, "「%s」已存在" % os.path.basename(archive))
        zipx_pack(target, archive)
        if not inside(root, archive):
            discard_archive(archive)
            raise ApiError(400, "包文件落在工作副本外：%s" % os.path.basename(archive))
        return {
            "ok": True,
            "path": os.path.relpath(archive, root).replace(os.sep, "/"),
            "size": os.path.getsize(archive),
        }

    # 存在判断、打包与失败清理放在同一把锁里，并发压同一目录时后到的请求会等前一个收尾。
    with compress_lock(archive):
        return pack()


def _browse_extract(handler, body):
    """把工作区里的 zip 解到同级同名目录；目标目录已存在就不动。"""
    handler._check_write()
    ws = handler.store.find(str(body.get("ws", "")))
    if ws is None:
        raise ApiError(404, "没有这个工作区")
    root = ws["root"]
    rel = posixpath.normpath(browse_rel(str(body.get("path", ""))).rstrip("/"))
    if not rel or rel == ".":
        raise ApiError(400, "要给一个 zip 包")
    target = os.path.join(root, rel)
    if not inside(root, target):
        raise ApiError(400, "路径要在工作副本里：%s" % rel)
    if not os.path.isfile(target):
        raise ApiError(400, "只能解压 zip 包：%s" % rel)
    name = os.path.basename(target)
    stem = name[:-4] if name.lower().endswith(".zip") else ""
    if not stem:
        raise ApiError(400, "只支持 zip 包：%s" % name)
    into = os.path.join(os.path.dirname(target), stem)
    if not inside(root, into):
        raise ApiError(400, "解压目录落在工作副本外：%s" % stem)
    if os.path.lexists(into):
        raise ApiError(409, "「%s」已存在" % stem)

    # 与压缩共用一把包级锁：同一个包不会一边压一边解。
    with compress_lock(target):
        zipx_unpack(target, into)
        return {"ok": True, "path": os.path.relpath(into, root).replace(os.sep, "/")}


def _selection_paths(body):
    """多选路径一律是字符串数组；空选、带根目录都拒绝。"""
    paths = body.get("paths")
    if not isinstance(paths, list) or not paths:
        raise ApiError(400, "没有选中条目")
    out = []
    for raw in paths:
        rel = posixpath.normpath(browse_rel(str(raw)).rstrip("/"))
        if not rel or rel == ".":
            raise ApiError(400, "工作区根目录不能参与多选操作")
        if rel not in out:
            out.append(rel)
    return out


def _selection_entries(root, body, same_parent=True):
    """校验多选条目：都在工作副本内且存在，按需同一父目录；返回 (父目录或 None, [(rel, name, abs)])。"""
    parent = None
    entries = []
    for rel in _selection_paths(body):
        target = os.path.join(root, rel)
        if not inside(root, target):
            raise ApiError(400, "路径要在工作副本里：%s" % rel)
        if not os.path.lexists(target):
            raise ApiError(404, "找不到：%s" % rel)
        current = os.path.dirname(target)
        if parent is None:
            parent = current
        elif os.path.realpath(current) != os.path.realpath(parent):
            if same_parent:
                raise ApiError(400, "多选的条目要在同一个目录下：%s" % rel)
            parent = None
        entries.append((rel, os.path.basename(target), target))
    return parent, entries


def _selection_name(parent, entries):
    """多选打包名：一项沿用「名字.zip」，多项用「父目录名-选中.zip」。"""
    if len(entries) == 1:
        return entries[0][1] + ".zip"
    return (os.path.basename(parent.rstrip(os.sep)) or "选中") + "-选中.zip"


def _prune_nested(paths):
    """父目录和它的子项同时选中时只留父目录，避免删完父目录再删子项报错。"""
    wanted = set(paths)
    out = []
    for path in paths:
        parts = path.split("/")
        if any("/".join(parts[:index]) in wanted for index in range(1, len(parts))):
            continue
        out.append(path)
    return out


def _browse_compress_selection(handler, body):
    """把选中的条目打成一个 zip；条目必须在同一目录下。"""
    handler._check_write()
    ws = handler.store.find(str(body.get("ws", "")))
    if ws is None:
        raise ApiError(404, "没有这个工作区")
    root = ws["root"]
    parent, entries = _selection_entries(root, body)
    archive = os.path.join(parent, _selection_name(parent, entries))

    def pack():
        if os.path.lexists(archive):
            raise ApiError(409, "「%s」已存在" % os.path.basename(archive))
        zipx_pack_entries(
            [name for _, name, _ in entries], archive, parent, os.path.basename(archive)
        )
        if not inside(root, archive):
            discard_archive(archive)
            raise ApiError(400, "包文件落在工作副本外：%s" % os.path.basename(archive))
        return {
            "ok": True,
            "path": os.path.relpath(archive, root).replace(os.sep, "/"),
            "size": os.path.getsize(archive),
        }

    with compress_lock(archive):
        return pack()


def _browse_download_selection(handler, query):
    """多选下载：一个文件直接下发，其余从合适目录打成临时 zip；走 GET 让浏览器按普通附件处理，避免被当成非用户手势拦掉。"""
    ws = handler.store.find(str((query.get("ws") or [""])[0]))
    if ws is None:
        raise ApiError(404, "没有这个工作区")
    body = {"ws": ws["id"], "paths": query.get("path") or []}
    root = ws["root"]
    parent, entries = _selection_entries(root, body, same_parent=False)
    # 目录和它里面的条目同时选中时只留目录，否则包里会出现重复内容。
    keep = set(_prune_nested([rel for rel, _, _ in entries]))
    entries = [item for item in entries if item[0] in keep]
    parents = {os.path.realpath(os.path.dirname(item[2])) for item in entries}
    parent = next(iter(parents)) if len(parents) == 1 else None
    if len(entries) == 1 and os.path.isfile(entries[0][2]):
        handler._send_download(entries[0][2], entries[0][1])
        return STREAMED
    if parent is None:
        cwd = root
        names = [rel for rel, _, _ in entries]
        name = (os.path.basename(root.rstrip(os.sep)) or "选中") + "-选中.zip"
    else:
        cwd = parent
        names = [item[1] for item in entries]
        name = _selection_name(parent, entries)
    handle = tempfile.NamedTemporaryFile(prefix="idex-", suffix=".zip", delete=False)
    path = handle.name
    handle.close()
    os.unlink(path)
    try:
        zipx_pack_entries(names, path, cwd, name)
        handler._send_download(path, name)
    finally:
        discard_archive(path)
    return STREAMED


def _browse_delete_selection(handler, body):
    """批量删除：父项与子项同时选中时只删父项；逐个删，收集失败不影响其余。"""
    handler._check_write()
    ws = handler.store.find(str(body.get("ws", "")))
    if ws is None:
        raise ApiError(404, "没有这个工作区")
    root = ws["root"]
    deleted = []
    failed = []
    for rel in _prune_nested(_selection_paths(body)):
        try:
            out = delete_entry(root, ws.get("vcs", "none"), rel)
            deleted.append(out.get("path", rel))
        except ApiError as exc:
            failed.append({"path": rel, "message": exc.message})
    return {"ok": not failed, "deleted": deleted, "failed": failed}


class BrowseRoutes:
    """路由表里浏览目录那几条的实现，靠 MRO 混进 Handler。"""

    def _stat(self, query):
        ws = self._ws(query)
        rel = (query.get("path") or [""])[0]
        return {"workspace": ws, **entry_stat(ws["root"], rel)}

    def _tree(self, query):
        ws = self._ws(query)
        rel = (query.get("path") or [""])[0]
        data = {"workspace": ws, **browse_list(ws["root"], rel)}
        # 页面读了这一层，就登记这一层参与轮询比对，后面的改动才推得动。
        FILE_WATCH.touch(ws["id"], os.path.join(ws["root"], browse_rel(rel)), self.settings)
        return data

    def _file(self, query):
        ws = self._ws(query)
        rel = (query.get("path") or [""])[0]
        limits = view_options(self.settings)
        return {
            "workspace": ws,
            "path": rel,
            **browse_file_info(ws["root"], rel, limits["preview_bytes"]),
        }

    def _preview(self, query, head=False):
        """Office 文件转成 PDF 内联下发；转换由插件的 preview.converters 提供。"""
        ws = self._ws(query)
        rel = (query.get("path") or [""])[0]
        cache = getattr(self, "office_cache", None)
        if cache is None:
            raise ApiError(503, "预览缓存目录没有配置")
        converter = EXTENSION_HOST.converter_for(rel)
        if converter is None:
            raise ApiError(400, "没有插件能转换这个文件：%s" % rel)
        path = converter(ws["root"], rel, cache)
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(path.stat().st_size))
        self.send_header("Content-Disposition", 'inline; filename="preview.pdf"')
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if not head:
            with open(path, "rb") as handle:
                shutil.copyfileobj(handle, self.wfile)
        return STREAMED

    def _download(self, query, head=False):
        ws = self._ws(query)
        rel = browse_rel((query.get("path") or [""])[0])
        root = ws["root"]
        target = os.path.join(root, rel) if rel else root
        if not inside(root, target):
            raise ApiError(400, "路径要在工作副本里：%s" % rel)
        if os.path.isdir(target):
            # 目录下载和「压缩」走同一个 zipx，别一边 Python 一边 zipx。
            handle = tempfile.NamedTemporaryFile(prefix="idex-", suffix=".zip", delete=False)
            path = handle.name
            handle.close()
            os.unlink(path)
            name = (os.path.basename(target.rstrip("/")) or "download") + ".zip"
            try:
                zipx_pack(target, path)
                self._send_download(path, name, head=head)
            finally:
                discard_archive(path)
            return STREAMED
        if not os.path.isfile(target):
            raise ApiError(404, "没有这个文件：%s" % (rel or "根目录"))
        self._send_download(target, os.path.basename(target), head=head)
        return STREAMED

    def _save(self, body):
        self._check_write()
        ws = self.store.find(str(body.get("ws", "")))
        if ws is None:
            raise ApiError(404, "没有这个工作区")
        rel = str(body.get("path", ""))
        text = body.get("text", "")
        if not isinstance(text, str):
            raise ApiError(400, "文件内容要是文本")
        return {"workspace": ws, **save_file(ws["root"], rel, text)}

    def _browse_write_ws(self, body):
        self._check_write()
        ws = self.store.find(str(body.get("ws", "")))
        if ws is None:
            raise ApiError(404, "没有这个工作区")
        return ws

    def _browse_create(self, body, kind):
        ws = self._browse_write_ws(body)
        rel = str(body.get("dir", ""))
        name = str(body.get("name", ""))
        # parents：rel 里缺的上级一并补建，拖目录上传时先建空的子目录用得上。
        mkdirs = bool(body.get("parents"))
        return {"workspace": ws, **make_entry(ws["root"], rel, name, kind, mkdirs=mkdirs)}

    def _browse_rename(self, body):
        ws = self._browse_write_ws(body)
        rel = str(body.get("path", ""))
        name = str(body.get("name", ""))
        return {"workspace": ws, **rename_entry(ws["root"], ws.get("vcs", "none"), rel, name)}

    def _browse_move(self, body):
        ws = self._browse_write_ws(body)
        rel = str(body.get("path", ""))
        dest_dir = str(body.get("dir", ""))
        return {"workspace": ws, **move_entry(ws["root"], ws.get("vcs", "none"), rel, dest_dir)}

    def _browse_delete(self, body):
        ws = self._browse_write_ws(body)
        rel = str(body.get("path", ""))
        return {"workspace": ws, **delete_entry(ws["root"], ws.get("vcs", "none"), rel)}

    def _browse_copy(self, body):
        target = self._browse_write_ws(body)
        source = self.store.find(str(body.get("from_ws", "")))
        if source is None:
            raise ApiError(404, "没有源工作区")
        paths = _prune_nested(_selection_paths(body))
        copied = copy_entries(source["root"], paths, target["root"], str(body.get("dir", "")))
        return {"ok": True, "copied": copied}

    def _browse_compress(self, body):
        return _browse_compress(self, body)

    def _browse_extract(self, body):
        return _browse_extract(self, body)

    def _browse_compress_selection(self, body):
        return _browse_compress_selection(self, body)

    def _browse_download_selection(self, query):
        return _browse_download_selection(self, query)

    def _browse_delete_selection(self, body):
        return _browse_delete_selection(self, body)

    def _search(self, query):
        ws = self._ws(query)
        rel = (query.get("path") or [""])[0]
        text = (query.get("q") or [""])[0]
        mode = (query.get("mode") or ["name"])[0]
        ignore = (
            self.settings.values().get("explorer.search.ignore") or []
            if self.settings is not None
            else list(SEARCH_IGNORE_DEFAULTS)
        )
        token = (query.get("token") or [""])[0]
        should_stop = None
        if token:
            SEARCH_TOKENS[ws["id"]] = token
            should_stop = lambda: SEARCH_TOKENS.get(ws["id"]) != token
        limits = view_options(self.settings)
        return {
            "workspace": ws,
            **browse_search(
                ws["root"], rel, text, mode, ignore, should_stop, limits["preview_bytes"]
            ),
        }

    def _files(self, query):
        ws = self._ws(query)
        ignore = (
            self.settings.values().get("explorer.search.ignore") or []
            if self.settings is not None
            else list(SEARCH_IGNORE_DEFAULTS)
        )
        files, truncated = browse_files(ws["root"], ignore, ws.get("vcs", "none"))
        return {"files": files, "truncated": truncated}
