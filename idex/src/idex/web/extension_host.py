#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-05 01:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\extension_host.py
# @Description: 插件的后端宿主：收编各插件 backend/index.py 的贡献点，按安装状态启停。

import importlib.util
import json
import queue
import shlex
import sys
import threading
import traceback
from pathlib import Path

# 后端插件接口版本，与前端保持同一套编号。
BACKEND_API = 3


def _log(text):
    print("[extensions] %s" % text, flush=True)


def _merge_options(base, extra):
    """初始化选项按层合并，插件作者只写要改的键。"""
    merged = dict(base)
    for name, value in extra.items():
        if isinstance(value, dict) and isinstance(merged.get(name), dict):
            merged[name] = _merge_options(merged[name], value)
        else:
            merged[name] = value
    return merged


def _json_object(text):
    """初始化选项是一段 JSON 文本；不是对象就当没写。"""
    raw = str(text or "").strip()
    if not raw:
        return {}
    try:
        value = json.loads(raw)
    except ValueError as exc:
        _log("初始化选项不是合法 JSON：%s" % exc)
        return {}
    return value if isinstance(value, dict) else {}


def _env_pairs(text):
    """环境变量一行一个 KEY=VALUE，空行与 # 开头忽略。"""
    pairs = {}
    for line in str(text or "").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name = name.strip()
        if name:
            pairs[name] = value.strip()
    return pairs


class BackendHost:
    """扫描 lib/exts/idex/*-ext/backend/index.py，把贡献点登记到对应注册表。"""

    def __init__(self, root=None):
        self.root = Path(root) if root else Path(__file__).resolve().parents[4]
        self.extensions = []
        self.errors = []
        self.read_routes = {}
        self.write_routes = {}
        self.converters = {}
        self.settings_choices = {}
        self.extension_settings = {}
        self.enabled = None
        self._records = []
        self._disposers = {}
        self._activated = set()
        # 后端插件主动推给页面的事件；每条 SSE 连接一个队列。
        self._event_lock = threading.Lock()
        self._event_subs = set()

    def subscribe_events(self):
        box = queue.Queue(maxsize=200)
        with self._event_lock:
            self._event_subs.add(box)
        return box

    def unsubscribe_events(self, box):
        with self._event_lock:
            self._event_subs.discard(box)

    def push_event(self, extension_id, event, data=None):
        """插件推一条事件给页面；没安装、名字不对或数据不能转 JSON 都丢掉。"""
        if not isinstance(event, str) or not event or len(event) > 120:
            return False
        # 只认当前启用的插件：没安装或已停用的不能往页面推。
        if extension_id not in self._activated:
            return False
        payload = {"extension": extension_id, "event": event, "data": data}
        try:
            json.dumps(payload, ensure_ascii=False)
        except (TypeError, ValueError):
            return False
        with self._event_lock:
            boxes = list(self._event_subs)
        for box in boxes:
            try:
                box.put_nowait(payload)
            except queue.Full:
                # 页面没跟上就丢这一条，下一次状态变化还会再推。
                pass
        return True

    def load(self):
        base = self.root / "lib" / "exts" / "idex"
        if base.is_dir():
            for folder in sorted(base.glob("*-ext")):
                entry = folder / "backend" / "index.py"
                if not entry.is_file():
                    continue
                try:
                    self._load_one(folder, entry)
                except Exception as exc:
                    self.errors.append({"id": folder.name, "message": str(exc)})
                    traceback.print_exc()
        self._apply()
        return self

    def _module_name(self, folder):
        slug = "".join(ch if ch.isalnum() else "_" for ch in folder.name)
        return "idex_ext_%s" % slug

    def _load_one(self, folder, entry):
        name = self._module_name(folder)
        spec = importlib.util.spec_from_file_location(name, entry)
        if spec is None or spec.loader is None:
            raise RuntimeError("加载不了 %s" % entry)
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        spec.loader.exec_module(module)
        extension = getattr(module, "extension", None)
        if not isinstance(extension, dict):
            raise RuntimeError("没有导出 extension 字典")
        extension_id = extension.get("id")
        if not isinstance(extension_id, str) or not extension_id:
            raise RuntimeError("extension 缺少 id")
        version = extension.get("apiVersion")
        if version != BACKEND_API:
            raise RuntimeError("接口版本必须是 %s，实际是 %s" % (BACKEND_API, version))
        if any(record["id"] == extension_id for record in self._records):
            raise RuntimeError("插件 id 重复：%s" % extension_id)
        contributes = extension.get("contributes") or {}
        if not isinstance(contributes, dict):
            raise RuntimeError("contributes 必须是字典")

        self._records.append(
            {
                "id": extension_id,
                "apiVersion": version,
                "contributes": contributes,
                "activate": extension.get("activate"),
            }
        )
        self.extensions.append(
            {
                "id": extension_id,
                "apiVersion": version,
                "contributes": sorted(contributes.keys()),
            }
        )

    def _is_enabled(self, extension_id):
        return self.enabled is None or extension_id in self.enabled

    def _apply(self):
        from lsp.servers import SERVERS, register_servers

        SERVERS.clear()
        self.read_routes.clear()
        self.write_routes.clear()
        self.converters.clear()
        self.settings_choices.clear()
        for record in self._records:
            extension_id = record["id"]
            active = self._is_enabled(extension_id)
            if not active:
                self._deactivate(extension_id)
                continue
            contributes = record["contributes"]
            settings = self.extension_settings.get(extension_id) or {}
            servers = contributes.get("lsp.servers")
            if isinstance(servers, dict):
                configured = {}
                for key, entry in servers.items():
                    if not isinstance(key, str) or not isinstance(entry, dict):
                        continue
                    # 约定键：enabled 停用这组服务器，其余启动项合进每条服务器定义。
                    if settings.get("enabled") is False:
                        continue
                    configured[key] = self._configure_server(key, entry, settings)
                register_servers(configured)
            self._register_routes(extension_id, self.read_routes, contributes.get("routes.read"))
            self._register_routes(extension_id, self.write_routes, contributes.get("routes.write"))
            self._register_converters(extension_id, contributes.get("preview.converters"))
            self._register_choices(contributes.get("settings.choices"))
            self._activate(record)

    def _register_routes(self, extension_id, target, routes):
        if not isinstance(routes, dict):
            return
        for route, handler in routes.items():
            if not isinstance(route, str) or not route or not callable(handler):
                continue
            if route in target:
                _log("插件 %s 的路由 %s 重复，已跳过" % (extension_id, route))
                continue
            target[route] = handler

    def _register_converters(self, extension_id, converters):
        if not isinstance(converters, dict):
            return
        for ext, handler in converters.items():
            if not isinstance(ext, str) or not ext or not callable(handler):
                continue
            key = ext.lower().lstrip(".")
            if key in self.converters:
                _log("插件 %s 的预览转换 %s 重复，已跳过" % (extension_id, key))
                continue
            self.converters[key] = handler

    def _register_choices(self, choices):
        if not isinstance(choices, dict):
            return
        for key, values in choices.items():
            if not isinstance(key, str) or not key or not isinstance(values, (list, tuple)):
                continue
            target = self.settings_choices.setdefault(key, [])
            for pair in values:
                if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                    continue
                value, title = pair
                if isinstance(value, str) and isinstance(title, str) and value:
                    target.append((value, title))

    def choices_for(self, key):
        return list(self.settings_choices.get(key) or [])

    def converter_for(self, rel):
        ext = Path(str(rel or "")).suffix.lower().lstrip(".")
        return self.converters.get(ext)

    def _activate(self, record):
        extension_id = record["id"]
        if extension_id in self._activated:
            return
        activate = record.get("activate")
        if not callable(activate):
            self._activated.add(extension_id)
            return
        self._activated.add(extension_id)
        dispose = activate({
            "id": extension_id,
            "log": _log,
            "settings": lambda: self.settings_for(extension_id),
            # 后端插件主动推事件，页面用 services.backend.on 订阅。
            "push": lambda event, data=None: self.push_event(extension_id, event, data),
        })
        if callable(dispose):
            self._disposers[extension_id] = dispose

    def _deactivate(self, extension_id):
        self._activated.discard(extension_id)
        dispose = self._disposers.pop(extension_id, None)
        if callable(dispose):
            dispose()

    def _configure_server(self, key, entry, settings):
        """把语言插件的设置合进服务器定义：可执行文件、额外参数、初始化选项与环境变量。"""
        configured = dict(entry)
        command = [str(item) for item in (configured.get("command") or ())]
        executable = str(settings.get("command") or "").strip()
        if executable and command:
            command[0] = executable
        extra = str(settings.get("args") or "").strip()
        if extra:
            try:
                command.extend(shlex.split(extra))
            except ValueError as exc:
                _log("插件 %s 的启动参数解析失败：%s" % (key, exc))
        configured["command"] = tuple(command)

        options = _json_object(settings.get("options"))
        if options:
            configured["options"] = _merge_options(configured.get("options") or {}, options)
        env = _env_pairs(settings.get("env"))
        if env:
            configured["env"] = {**(configured.get("env") or {}), **env}
        return configured

    def set_extension_settings(self, settings):
        """前端把已安装插件的设置整份同步过来；只有字符串键的字典项收下。"""
        clean = {}
        for extension_id, values in (settings or {}).items():
            if not isinstance(extension_id, str) or not extension_id or not isinstance(values, dict):
                continue
            clean[extension_id] = {
                key: value for key, value in values.items() if isinstance(key, str) and key
            }
        self.extension_settings = clean
        self._apply()
        return self.status()

    def settings_for(self, extension_id):
        return dict(self.extension_settings.get(extension_id) or {})

    def set_enabled(self, ids):
        """前端把安装清单同步过来；None 表示不限制。"""
        self.enabled = None if ids is None else {item for item in ids if isinstance(item, str)}
        self._apply()
        return self.status()

    def status(self):
        return {
            "host": BACKEND_API,
            "enabled": None if self.enabled is None else sorted(self.enabled),
            "extensions": self.extensions,
            "errors": self.errors,
        }


# 进程只加载一份；路由与页面都从这里取。
EXTENSION_HOST = BackendHost().load()
