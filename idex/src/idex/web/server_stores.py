# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-22 22:34:37
# @FilePath: \idex\src\idex\web\server_stores.py
# @Description: 工作区登记与全局设置的存储：都落在 state.json 旁边。

import hashlib
import os
import threading
import time
from pathlib import Path
from urllib.parse import unquote

from web import ApiError
from fileio import read_json, write_json
from vcs_summary import (
    detect_vcs,
)

from settings_schema import (
    SETTINGS_BY_KEY,
    clean_extension_value,
    clean_value,
    defaults_flat,
    is_extension_key,
    schema_payload,
    values_flat,
)


# 移出列表的工作副本留几条旧记录：够覆盖还开着终端的那些，再多就没必要占着 state.json。
FORGOTTEN_MAX = 40


def clean_tools(tools):
    """只留已知工具的能力信息：缺字段的整条丢掉，值一律转成字符串。"""
    if not isinstance(tools, dict):
        return {}
    out = {}
    node = tools.get("node")
    if isinstance(node, dict) and node.get("root") and node.get("id"):
        out["node"] = {"root": str(node["root"]), "id": str(node["id"])}
    jvm = tools.get("jvm")
    if isinstance(jvm, dict) and jvm.get("root") and jvm.get("kind") and jvm.get("id"):
        out["jvm"] = {
            "root": str(jvm["root"]),
            "kind": str(jvm["kind"]),
            "id": str(jvm["id"]),
        }
    return out


class Workspaces:
    """登记过的工作副本，存在 state.json 里；读写都加锁，多个请求并发加同一目录也只落一条。"""

    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.Lock()

    def _stored(self):
        data = read_json(self.path, default=None)
        return data if isinstance(data, dict) else {}

    def load(self):
        items = self._stored().get("workspaces")
        if not isinstance(items, list):
            return []
        items = [w for w in items if isinstance(w, dict) and w.get("id") and w.get("root")]
        # 早先只收 SVN，记录里没有 vcs 字段，按 SVN 认；别名也是后加的。
        for item in items:
            item.setdefault("vcs", "svn")
            item.setdefault("alias", "")
        return items

    def forgotten(self):
        """移出过列表的工作副本：只留着根目录这类基本信息，供还开着的终端用。"""
        items = self._stored().get("forgotten")
        if not isinstance(items, list):
            return []
        return [w for w in items if isinstance(w, dict) and w.get("id") and w.get("root")]

    def save(self, items, forgotten=None):
        # forgotten 不给就沿用存的那份：加、改别名这些操作不该动已移出的记录。
        if forgotten is None:
            forgotten = self.forgotten()
        write_json(
            self.path,
            {"workspaces": items, "forgotten": forgotten},
            indent=2,
            ensure_ascii=False,
        )

    def find(self, wid):
        for item in self.load():
            if item["id"] == wid:
                return item
        return None

    def known(self, wid):
        """列表里的或已移出的记录：终端接口用这个，别的接口只认列表里的。"""
        return self.find(wid) or next(
            (item for item in self.forgotten() if item["id"] == wid), None
        )

    def add(self, root, tools=None):
        root = os.path.abspath(os.path.expanduser(root))
        if not os.path.isdir(root):
            raise ApiError(400, "目录不存在：%s" % root)
        # 加之前先确认真是工作副本（SVN 或 Git），省得页面里攒一堆查不了东西的目录。
        vcs, info = detect_vcs(root)
        with self.lock:
            items = self.load()
            wid = hashlib.md5(root.encode("utf-8")).hexdigest()[:8]
            # 同一目录又加回来时，把它那条已移出的记录撤掉，免得一个目录留两份。
            stale = self.forgotten()
            kept = [
                item
                for item in stale
                if item["id"] != wid and item["root"] != root
            ]
            pruned = len(kept) != len(stale)
            for item in items:
                if item["root"] == root:
                    # 地址换了（切分支、仓库迁移）、版本控制类型变了时跟着更新。
                    changed = item.get("vcs") != vcs or (info["url"] and item.get("url") != info["url"])
                    if changed:
                        item["vcs"] = vcs
                        if info["url"]:
                            item["url"] = info["url"]
                    # 显式传了 tools 就顺手更新；没传时保留旧值。
                    if tools is not None:
                        item["tools"] = clean_tools(tools)
                        changed = True
                    if changed or pruned:
                        self.save(items, kept)
                    return item
            item = {
                "id": wid,
                "root": root,
                "vcs": vcs,
                "url": info["url"],
                "alias": "",
                "added": int(time.time()),
            }
            # 没传 tools 就不写这一项，列出来时是 None，前端据此只自动探测一次。
            if tools is not None:
                item["tools"] = clean_tools(tools)
            items.append(item)
            self.save(items, kept)
            return item

    def remove(self, wid):
        """移出列表：只从 workspaces 里撤掉，记录挪进 forgotten，目录本身不动。"""
        with self.lock:
            items = self.load()
            gone = [item for item in items if item["id"] == wid]
            if not gone:
                raise ApiError(404, "没有这个工作区：%s" % wid)
            item = gone[0]
            # 终端组可能还开在这个工作副本上，根目录留着才能接着开终端。
            mark = {
                key: item.get(key, "")
                for key in ("id", "root", "vcs", "url", "alias")
            }
            mark["removed"] = int(time.time())
            kept = [other for other in self.forgotten() if other["id"] != wid]
            kept.append(mark)
            if len(kept) > FORGOTTEN_MAX:
                kept = kept[-FORGOTTEN_MAX:]
            self.save([other for other in items if other["id"] != wid], kept)
            return item

    def tools(self, wid):
        """工作区检测到的工具映射；没这项或没有能力时都当空。"""
        item = self.find(wid)
        value = item.get("tools") if item else None
        return value if isinstance(value, dict) else {}

    def set_tools(self, wid, tools):
        """整份替换工作区的工具映射。"""
        cleaned = clean_tools(tools)
        with self.lock:
            items = self.load()
            for item in items:
                if item["id"] == wid:
                    item["tools"] = cleaned
                    self.save(items)
                    return
            raise ApiError(404, "没有这个工作区：%s" % wid)

    def set_alias(self, wid, alias):
        alias = " ".join((alias or "").split())
        if len(alias) > 80:
            raise ApiError(400, "别名太长，最多 80 个字")
        with self.lock:
            items = self.load()
            for item in items:
                if item["id"] == wid:
                    item["alias"] = alias
                    self.save(items)
                    return
            raise ApiError(404, "没有这个工作区：%s" % wid)

    def workspaces(self):
        # 早先登记的地址可能是百分号编码的，列出来之前统一还原成原文。
        home = os.path.expanduser("~")
        out = []
        for w in self.load():
            try:
                rel = os.path.relpath(w["root"], home)
            except (TypeError, ValueError):
                rel = w["root"]
            out.append(
                {
                    "id": w["id"],
                    "root": w["root"],
                    "vcs": w.get("vcs", "svn"),
                    "url": unquote(w.get("url", "")),
                    "alias": w.get("alias", ""),
                    # 旧记录没有这项，给 None；检测过但没有能力时是 {}。
                    "tools": w.get("tools") if isinstance(w.get("tools"), dict) else None,
                    "rel": rel,
                }
            )
        return out

class Settings:
    """全局设置，存在 settings.json 里：扁平键值，键与类型都由登记表声明。"""

    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.Lock()

    def data(self):
        value = read_json(self.path, default=None)
        return value if isinstance(value, dict) else {}

    def values(self):
        return values_flat(self.data())

    def payload(self):
        return {
            "version": 2,
            "schema": schema_payload(),
            "values": self.values(),
            "defaults": defaults_flat(),
        }

    def update(self, body):
        """只接受 {"values": {键: 值}}；先整份校验，有一项不认识就整份拒绝。"""
        if not isinstance(body, dict) or not isinstance(body.get("values"), dict):
            raise ApiError(400, "设置请求缺少 values")
        patch = {}
        errors = []
        for key, raw in body["values"].items():
            setting = SETTINGS_BY_KEY.get(key)
            if setting is not None:
                patch[key] = clean_value(setting, raw)
                continue
            # 插件设置的类型由插件声明，服务端只做存盘前的轻量校验。
            if is_extension_key(key):
                ok, value = clean_extension_value(raw)
                if ok:
                    patch[key] = value
                else:
                    errors.append(f"插件设置值不合法：{key}")
                continue
            errors.append(f"未知设置：{key}")
        if errors:
            raise ApiError(400, "；".join(errors))
        with self.lock:
            data = self.data()
            stored = data.get("values")
            if not isinstance(stored, dict):
                stored = {}
            stored = {
                key: value
                for key, value in stored.items()
                if key in SETTINGS_BY_KEY or is_extension_key(key)
            }
            stored.update(patch)
            write_json(self.path, {"version": 2, "values": stored}, indent=2, ensure_ascii=False)
        return self.payload()
