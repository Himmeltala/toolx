# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-23 23:59:00
# @FilePath: \idex\src\idex\web\routes_workspaces.py
# @Description: 工作区列表、登记与设置页的接口。

import hashlib
import os

from homedirs import list_dirs
from web import ApiError, log
from settings_schema import defaults_flat, schema_payload
from tool_detect import detect_tools


def _workspace_roots(root):
    """逐个给出目录下的工作副本根：认出 .svn 或 .git 就停，不再往里走。"""
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        if ".svn" in dirnames or ".git" in dirnames or ".git" in filenames:
            yield dirpath
            dirnames[:] = []
            continue
        dirnames[:] = [name for name in dirnames if not name.startswith(".")]


def _group_at_path(nodes, path):
    """按真实目录找已经绑定过路径的分组。"""
    if not path:
        return ""
    for node in nodes:
        if node["kind"] == "group" and node.get("path") == path:
            return node["id"]
    return ""


def _child_group(nodes, parent, name, path):
    """取该目录对应的分组 id，没有就补一个；新分组接在同级末尾。"""
    hit = _group_at_path(nodes, path)
    if hit:
        return hit
    seed = "%s\0%s" % (parent, name)
    gid = "g-" + hashlib.md5(seed.encode("utf-8")).hexdigest()[:8]
    used = {node["id"] for node in nodes}
    while gid in used:
        gid = "g-" + hashlib.md5((seed + gid).encode("utf-8")).hexdigest()[:8]
    nodes.append({"kind": "group", "id": gid, "parent": parent, "name": name, "path": path})
    return gid


def _group_path(nodes, root, dirpath):
    """扫描根到工作副本父目录的每一层都建成分组，返回最内层的 id。"""
    root = os.path.normpath(os.path.abspath(root))
    target = os.path.normpath(os.path.abspath(dirpath))
    rel = os.path.relpath(target, root)
    parent = _group_at_path(nodes, root)
    if rel == os.curdir or rel.startswith(os.pardir):
        return parent
    current = root
    for part in rel.split(os.sep):
        current = os.path.normpath(os.path.join(current, part))
        parent = _child_group(nodes, parent, part, current)
    return parent


def _scan_workspaces(handler, body):
    handler._check_write()
    root = os.path.abspath(os.path.expanduser(str(body.get("root", "")).strip()))
    if not os.path.isdir(root):
        raise ApiError(400, "目录不存在：%s" % root)
    root = os.path.normpath(root)
    nodes = handler.groups.nodes() if handler.groups is not None else []
    known = {os.path.normpath(item["root"]): item for item in handler.store.load()}
    ws_nodes = {node["id"]: node for node in nodes if node.get("kind") == "ws"}
    added = 0
    existing = 0
    changed = False
    for path in _workspace_roots(root):
        path = os.path.normpath(path)
        item = known.get(path)
        if item is not None:
            existing += 1
        else:
            item = handler.store.add(path)
            known[path] = item
            added += 1
        parent = _group_path(nodes, root, os.path.dirname(path))
        node = ws_nodes.get(item["id"])
        if node is None:
            node = {"kind": "ws", "id": item["id"], "parent": parent}
            nodes.append(node)
            ws_nodes[item["id"]] = node
            changed = True
        elif node.get("parent", "") != parent:
            node["parent"] = parent
            changed = True
    if (added or changed) and handler.groups is not None:
        handler.groups.set(nodes)
    return {"ok": True, "added": added, "existing": existing}


def _add_workspace(handler, body):
    handler._check_write()
    root = str(body.get("root", "")).strip()
    if not root:
        raise ApiError(400, "没给目录")
    item = handler.store.add(root, tools=detect_tools(root))
    return {"ok": True, "workspace": item}


def _tool_root(item, key):
    tools = item.get("tools") if isinstance(item.get("tools"), dict) else {}
    tool = tools.get(key) if isinstance(tools, dict) else None
    return str(tool.get("root") or "").strip() if isinstance(tool, dict) else ""


def _holds_root(item, key, root):
    """工作区是否还占着这个引擎根：没探测过的同目录工作区也算占着。"""
    tool_root = _tool_root(item, key)
    if tool_root:
        return tool_root == root
    return str(item.get("root") or "").strip() == root


def _release_engines(handler, item, remaining):
    """最后一个指向该引擎根的工作区移出时才注销，别的 idex 工作区可能还在用。"""
    tools = item.get("tools") if isinstance(item.get("tools"), dict) else {}
    engines = (
        ("node", getattr(handler, "node_service", None), "remove_workspace"),
        ("jvm", getattr(handler, "jvm_app", None), "forget_workspace"),
    )
    for key, service, method in engines:
        tool = tools.get(key) if isinstance(tools, dict) else None
        if service is None or not isinstance(tool, dict):
            continue
        root = str(tool.get("root") or "").strip()
        engine_id = str(tool.get("id") or "").strip()
        if not root or not engine_id:
            continue
        if any(_holds_root(other, key, root) for other in remaining):
            continue
        try:
            getattr(service, method)(engine_id)
        except Exception as exc:
            # 引擎可能还没登记过这个工作区；idex 的登记已经移出，不因此回失败。
            log("注销 %s 引擎工作区失败：%r" % (key, exc))


def _forget_workspace(handler, body):
    handler._check_write()
    wid = str(body.get("ws", ""))
    item = handler.store.remove(wid)
    if handler.lsp is not None:
        handler.lsp.stop_workspace(wid)
    _release_engines(handler, item, handler.store.load())
    return {"ok": True, "removed": item}


def _rescan_tools(handler, body):
    handler._check_write()
    ws = handler.store.find(str(body.get("ws", "")))
    if ws is None:
        raise ApiError(404, "没有这个工作区")
    tools = detect_tools(ws["root"])
    handler.store.set_tools(ws["id"], tools)
    return {"ok": True, "tools": tools}


def _set_alias(handler, body):
    handler._check_write()
    ws = handler.store.find(str(body.get("ws", "")))
    if ws is None:
        raise ApiError(404, "没有这个工作区")
    handler.store.set_alias(ws["id"], str(body.get("alias", "")))
    return {"ok": True}


def _save_settings(handler, body):
    handler._check_write()
    if handler.settings is None:
        raise ApiError(404, "设置没有起来")
    handler.settings.update(body if isinstance(body, dict) else {})
    return handler._settings_payload()


def _save_groups(handler, body):
    handler._check_write()
    if handler.groups is None:
        raise ApiError(404, "分组结构没有起来")
    # 整份替换：页面改完一次就发整张表，服务端只做清洗。
    return {"ok": True, "groups": handler.groups.set(body.get("nodes") or [])}



class WorkspacesRoutes:
    """分组、设置载荷与目录浏览三个小方法，路由表与上面的处理函数都用得到。"""

    def _local_dirs(self, query):
        """目录列表会露出本机家目录结构，默认只认本机；--allow-write 放开。"""
        self._require_local("浏览本机目录")
        return list_dirs(
            (query.get("path") or [""])[0],
            include_hidden=True,
            follow_links=False,
            limit=None,
        )

    def _group_nodes(self):
        return self.groups.nodes() if self.groups is not None else []


    def _settings_payload(self):
        if self.settings is None:
            return {
                "version": 2,
                "schema": schema_payload(),
                "values": defaults_flat(),
                "defaults": defaults_flat(),
            }
        return self.settings.payload()

