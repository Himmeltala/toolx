# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:20:00
# @FilePath: \idex\src\idex\web\lsp\manager.py
# @Description: 按（工作区, 语言）管理语言服务器：懒启动、空闲回收、五种操作与重命名。

import json
import os
import shutil
import threading
import time

from .protocol import (
    LspUnavailable,
    lsp_hover_text,
    normalize_completions,
    normalize_format_edits,
    normalize_locations,
    normalize_symbols,
    normalize_workspace_edit,
    normalize_workspace_symbols,
    path_to_uri,
)
from .servers import SERVERS, STABLE_BIN, language_id, server_key, typescript_lib, which_node
from .session import LspServer, _Instance, stop_instance
from .vue import TsslsBridge, merge_diagnostics, vue_block


# 工作区符号要认出用到了哪些语言，扫目录时跳过这些重目录。
WORKSPACE_SKIP = {
    ".git", ".svn", ".hg", ".idea", ".vscode", "node_modules",
    "dist", "build", "target", "out", "vendor", "__pycache__", ".gradle",
}
WORKSPACE_MAX_FILES = 20000
WORKSPACE_SYMBOL_LIMIT = 200


def _merge_options(base: dict, extra: dict) -> dict:
    """初始化选项按层合并，插件只写要改的键。"""
    merged = dict(base)
    for name, value in extra.items():
        if isinstance(value, dict) and isinstance(merged.get(name), dict):
            merged[name] = _merge_options(merged[name], value)
        else:
            merged[name] = value
    return merged


class LspManager:

    def __init__(
        self,
        commands=None,
        idle=600.0,
        max_per_ws=2,
        rename_warm=1.0,
        bridge_command=None,
    ):
        self.commands = {
            key: tuple(value) for key, value in (commands or {}).items() if value
        }
        self.idle = idle
        self.max_per_ws = max_per_ws
        # pyright 这类服务器要问过一次才开始分析整个项目，重命名第一次问会漏掉没开过的文件。
        self.rename_warm = rename_warm
        # 测试里可以关掉 Vue 的 tsserver 桥；None 表示按本机情况自己找。
        self.bridge_command = bridge_command
        self.instances = {}
        self.starting = {}
        self.lock = threading.Lock()
        self.stopped = False
        threading.Thread(target=self._reap, daemon=True).start()

    def _command(self, key, entry=None):
        """当前命令：测试可以按服务器 id 覆盖，其余取插件登记的定义。"""
        override = self.commands.get(key)
        base = entry if entry is not None else SERVERS[key]
        return tuple(override or base["command"])

    def status(self):
        rows = []
        # 插件启停会整体换掉 SERVERS，先取快照再逐项算。
        for key, entry in list(SERVERS.items()):
            command = self._command(key, entry)
            if entry.get("uses_bridge"):
                # Vue 除了自己那个语言服务器，还要起带插件的那份 tsserver。
                ts_entry = SERVERS.get("typescript")
                script = self._command("typescript", ts_entry) if ts_entry else ()
                available = (
                    bool(script)
                    and self._bridge_ready()
                    and self._which(command[0])
                    and self._which(script[0])
                )
                label = " ".join(command) + (" + " + " ".join(script) if script else "")
            else:
                available = self._which(command[0])
                label = " ".join(command)
            rows.append(
                {
                    "id": key,
                    "title": entry["title"],
                    "command": label,
                    "supported": True,
                    "available": bool(available),
                    "hint": entry["hint"],
                    "capabilities": entry.get("capabilities", {}),
                }
            )
        return rows

    def _which(self, name):
        """按页面进程的 PATH 找命令；STABLE_BIN 里那份也算。"""
        extra = [path for path in STABLE_BIN if os.path.isdir(path)]
        path = os.pathsep.join(extra + [os.environ.get("PATH", "")])
        return shutil.which(name, path=path)

    def _bridge_ready(self):
        """Vue 的脚本插件能不能用：要看 node、带 tsserver.js 的 TypeScript 与 @vue/typescript-plugin。"""
        if self.bridge_command is not None:
            return bool(self.bridge_command)
        lib = typescript_lib()
        node = which_node()
        if not lib or not node:
            return False
        tsserver = os.path.join(lib, "tsserver.js")
        probe = os.path.dirname(os.path.dirname(lib))
        plugin = os.path.join(probe, "@vue", "typescript-plugin")
        return os.path.isfile(tsserver) and os.path.isdir(plugin)

    # 右键菜单里的动作与 LSP 方法的对应关系。
    ACTIONS = {
        "definition": "textDocument/definition",
        "typeDefinition": "textDocument/typeDefinition",
        "implementation": "textDocument/implementation",
        "references": "textDocument/references",
    }

    def definition(self, ws, root, path, text, line, character):
        return self.query(ws, root, path, text, line, character, "definition")

    def query(self, ws, root, path, text, line, character, action="definition"):
        method = self.ACTIONS.get(action)
        if not method:
            raise LspUnavailable("不认识的动作：%s" % action)
        key, instance, full = self._target(ws, root, path)
        extra = {"context": {"includeDeclaration": True}} if action == "references" else None
        with instance.lock:
            instance.last_used = time.time()
            server = self._server_for(instance, text, line)
            raw = server.query(
                method, full, text, language_id(key, path), line, character, extra
            )
            instance.last_used = time.time()
        return {"server": key, "locations": normalize_locations(raw, root)}

    def completion(self, ws, root, path, text, line, character, trigger=None):
        key, instance, full = self._target(ws, root, path)
        server = self._server_for(instance, text, line)
        if not server.capabilities.get("completionProvider"):
            raise LspUnavailable("%s 语言服务器不支持补全" % SERVERS[key]["title"])
        with instance.lock:
            instance.last_used = time.time()
            raw = server.completion(
                full, text, language_id(key, path), line, character, trigger
            )
            instance.last_used = time.time()
        data = normalize_completions(raw)
        return {"server": key, "items": data["items"], "incomplete": data["incomplete"]}

    def formatting(self, ws, root, path, text, options):
        key, instance, full = self._target(ws, root, path)
        # Vue 的格式化要整份单文件组件一起改，只能交给 Vue 语言服务器。
        server = instance.server
        if not server.capabilities.get("documentFormattingProvider"):
            raise LspUnavailable("%s 语言服务器不支持格式化" % SERVERS[key]["title"])
        with instance.lock:
            instance.last_used = time.time()
            raw = server.formatting(
                full, text, language_id(key, path), options
            )
            instance.last_used = time.time()
        return {"server": key, "edits": normalize_format_edits(raw)}

    def hover(self, ws, root, path, text, line, character):
        key, instance, full = self._target(ws, root, path)
        with instance.lock:
            instance.last_used = time.time()
            server = self._server_for(instance, text, line)
            raw = server.hover(full, text, language_id(key, path), line, character)
            instance.last_used = time.time()
        return {"server": key, "hover": {"text": lsp_hover_text(raw)}}

    def diagnostics(self, ws, root, path, text):
        """把文件交给服务器，返回当前攒下的诊断；服务器是异步推的，前端隔一会儿再取。text 为空时只读快照。"""
        key, instance, full = self._target(ws, root, path)
        language = language_id(key, path)
        with instance.lock:
            instance.last_used = time.time()
            if text is not None:
                instance.server.sync(full, text, language)
            templ = instance.server.snapshot(path_to_uri(full))
            script = []
            if instance.script is not None:
                if text is not None:
                    instance.script.sync(full, text, language)
                script = instance.script.snapshot(path_to_uri(full))
            instance.last_used = time.time()
        items = merge_diagnostics(templ, script)
        return {"server": key, "diagnostics": items}

    def symbols(self, ws, root, path, text):
        """整份文件的符号大纲；Vue 由语言服务器给出模板结构。"""
        key, instance, full = self._target(ws, root, path)
        server = instance.server
        with instance.lock:
            instance.last_used = time.time()
            raw = server.documentsymbol(full, text, language_id(key, path))
            instance.last_used = time.time()
        return {"server": key, "symbols": normalize_symbols(raw)}

    def workspace_symbols(self, ws, root, query):
        """全工作区找符号：按目录里出现的语言起对应服务器，合并结果。"""
        text = str(query or "").strip()
        keys = self._workspace_keys(root)
        if not keys:
            raise LspUnavailable("这个工作区里没有认得出的源码文件")
        symbols = []
        servers = []
        errors = []
        for key in keys:
            entry = SERVERS.get(key)
            if not entry or entry.get("uses_bridge"):
                continue
            if not self._which(self._command(key)[0]):
                errors.append("%s 没装" % entry["title"])
                continue
            try:
                instance = self._instance(ws, key, root)
                server = instance.server
                if not server.capabilities.get("workspaceSymbolProvider"):
                    continue
                with instance.lock:
                    instance.last_used = time.time()
                    raw = server.workspace_symbol(text)
                    instance.last_used = time.time()
            except Exception as exc:  # 一台没起来不该拖垮整次查询
                errors.append(str(exc))
                continue
            servers.append(key)
            symbols.extend(normalize_workspace_symbols(raw, root))
            if len(symbols) >= WORKSPACE_SYMBOL_LIMIT:
                break
        if not servers:
            raise LspUnavailable("；".join(errors) or "没有语言服务器支持工作区符号")
        return {"servers": servers, "symbols": symbols[:WORKSPACE_SYMBOL_LIMIT]}

    def _workspace_keys(self, root):
        """扫工作副本表层，按后缀认出用到了哪几种语言。"""
        keys = []
        checked = 0
        stack = [(root, 0)]
        while stack and len(keys) < len(SERVERS) and checked < WORKSPACE_MAX_FILES:
            dirpath, depth = stack.pop()
            try:
                names = sorted(os.listdir(dirpath))
            except OSError:
                continue
            for name in names:
                full = os.path.join(dirpath, name)
                if os.path.isdir(full):
                    if depth < 3 and name not in WORKSPACE_SKIP:
                        stack.append((full, depth + 1))
                    continue
                checked += 1
                key = server_key(name)
                if key and key not in keys:
                    keys.append(key)
                if len(keys) >= len(SERVERS):
                    break
        return keys

    def rename_plan(self, ws, root, path, text, line, character, new_name):
        """问一次重命名，把结果整理成要改的文件与改动；这里不动磁盘。"""
        name = str(new_name or "").strip()
        if not name or len(name) > 200 or "\n" in name:
            raise LspUnavailable("新名字不能为空，也不能换行")
        key, instance, full = self._target(ws, root, path)
        language = language_id(key, path)
        with instance.lock:
            instance.last_used = time.time()
            server = self._server_for(instance, text, line)
            first = server.rename(full, text, language, line, character, name)
            second = first
            if self.rename_warm:
                # 第一次请求会让服务器把项目分析起来，稍等再问一次拿完整结果。
                time.sleep(self.rename_warm)
                second = server.rename(full, text, language, line, character, name)
            instance.last_used = time.time()
        plans = [normalize_workspace_edit(first, root), normalize_workspace_edit(second, root)]
        plan = max(plans, key=lambda item: sum(len(entry["edits"]) for entry in item))
        return {"server": key, "plan": plan}

    def _target(self, ws, root, path):
        """一次拿齐实例、语言键与文件全路径；六个操作都从这里起手。"""
        key = self._ready(path)
        return key, self._instance(ws, key, root), os.path.join(root, path)

    def _ready(self, path):
        """这个文件能不能查：有对应的语言、没在设置里关掉、服务器受支持且装好了。"""
        key = server_key(path)
        if not key:
            raise LspUnavailable("这种文件没有语言服务器：%s" % path)
        entry = SERVERS[key]
        command = self._command(key)
        if entry.get("uses_bridge"):
            if "typescript" not in SERVERS:
                raise LspUnavailable("Vue 需要同时启用 JS/TS 语言插件")
            if not self._bridge_ready():
                raise LspUnavailable(entry["hint"])
        if not self._which(command[0]):
            raise LspUnavailable("%s 语言服务器没装：%s" % (entry["title"], entry["hint"]))
        return key

    def _signature(self, key):
        """命令、初始化选项或环境变量一变，旧实例就不能再用。"""
        entry = SERVERS[key]
        return (
            self._command(key),
            json.dumps(entry.get("options") or {}, sort_keys=True, default=str),
            tuple(sorted((entry.get("env") or {}).items())),
        )

    def _instance(self, ws, key, root):
        mark = (ws, key)
        signature = self._signature(key)
        if SERVERS[key].get("uses_bridge") and "typescript" in SERVERS:
            signature = (signature, self._signature("typescript"))
        with self.lock:
            found = self.instances.get(mark)
            if found is not None:
                if found.signature == signature:
                    return found
                self.instances.pop(mark, None)
                threading.Thread(target=stop_instance, args=(found,), daemon=True).start()
            gate = self.starting.get(mark)
            if gate is None:
                gate = threading.Lock()
                self.starting[mark] = gate
        # 冷启动可能要几十秒（jdtls），这一步不占全局锁，只挡住同一工作区同一语言的并发。
        with gate:
            with self.lock:
                found = self.instances.get(mark)
                if found is not None:
                    return found
                self._evict(ws)
            script = None
            bridge = None
            if SERVERS[key].get("uses_bridge"):
                if "typescript" not in SERVERS:
                    with self.lock:
                        self.starting.pop(mark, None)
                    raise LspUnavailable("Vue 需要同时启用 JS/TS 语言插件")
                if not self._bridge_ready():
                    with self.lock:
                        self.starting.pop(mark, None)
                    raise LspUnavailable(SERVERS[key]["hint"])
                # 脚本那半由 typescript-language-server 加 Vue 插件处理；
                # Vue 语言服务器问的 tsserver 命令也转给它。
                try:
                    script = LspServer(
                        list(self._command("typescript")),
                        root,
                        "Vue TypeScript",
                        init_timeout=SERVERS["typescript"].get("init_timeout", 30.0),
                        request_timeout=SERVERS["typescript"].get("timeout", 10.0),
                        options=self._vue_script_options(),
                        env=SERVERS["typescript"].get("env"),
                    )
                except Exception:
                    with self.lock:
                        self.starting.pop(mark, None)
                    raise
                bridge = TsslsBridge(script)
            command = list(self._command(key))
            try:
                server = LspServer(
                    command,
                    root,
                    SERVERS[key]["title"],
                    init_timeout=SERVERS[key].get("init_timeout", 30.0),
                    request_timeout=SERVERS[key].get("timeout", 10.0),
                    options=self._options(key),
                    env=SERVERS[key].get("env"),
                    bridge=bridge,
                )
            except Exception:
                if script is not None:
                    script.stop()
                with self.lock:
                    self.starting.pop(mark, None)
                raise
            instance = _Instance(ws, key, server, bridge, script, signature)
            with self.lock:
                self.instances[mark] = instance
                self.starting.pop(mark, None)
            return instance

    def _options(self, key) -> dict:
        """先放内置选项，再合并插件设置里的初始化选项。"""
        options: dict = {}
        if key == "typescript":
            lib = typescript_lib()
            if lib:
                options["tsserver"] = {"path": lib}
        return _merge_options(options, SERVERS[key].get("options") or {})

    def _vue_script_options(self) -> dict:
        """Vue 的脚本服务器：同一份 typescript-language-server，加上 Vue 插件。"""
        options = self._options("typescript")
        lib = typescript_lib()
        if lib:
            plugin = os.path.join(os.path.dirname(os.path.dirname(lib)), "@vue", "typescript-plugin")
            plugins = options.get("plugins")
            if not isinstance(plugins, list):
                plugins = []
                options["plugins"] = plugins
            if not any(
                isinstance(item, dict) and item.get("name") == "@vue/typescript-plugin"
                for item in plugins
            ):
                plugins.append(
                    {"name": "@vue/typescript-plugin", "location": plugin, "languages": ["vue"]}
                )
        return options

    def _server_for(self, instance, text, line):
        """Vue 按块分工：脚本走 TypeScript 服务器，模板与样式走 Vue 服务器。"""
        if instance.script is None:
            return instance.server
        if vue_block(text, line) == "script":
            return instance.script
        return instance.server

    def _evict(self, ws):
        mine = [(mark, item) for mark, item in self.instances.items() if mark[0] == ws]
        if len(mine) < self.max_per_ws:
            return
        mine.sort(key=lambda pair: pair[1].last_used)
        while mine and len([m for m in self.instances if m[0] == ws]) >= self.max_per_ws:
            mark, item = mine.pop(0)
            self.instances.pop(mark, None)
            threading.Thread(target=stop_instance, args=(item,), daemon=True).start()

    def _reap(self):
        while not self.stopped:
            time.sleep(30)
            now = time.time()
            dead = []
            with self.lock:
                for mark, item in list(self.instances.items()):
                    if now - item.last_used >= self.idle:
                        self.instances.pop(mark, None)
                        dead.append(item)
            for item in dead:
                stop_instance(item)

    def prune_servers(self):
        """插件停用或卸载后，把不再登记的服务器实例收掉。"""
        dead = []
        with self.lock:
            for mark, item in list(self.instances.items()):
                gone = mark[1] not in SERVERS
                # Vue 依赖 JS/TS 的脚本那半，后者停掉时它也不能再用。
                orphan = item.script is not None and "typescript" not in SERVERS
                if not gone and not orphan:
                    continue
                self.instances.pop(mark, None)
                dead.append(item)
        for item in dead:
            threading.Thread(target=stop_instance, args=(item,), daemon=True).start()

    def stop_workspace(self, ws):
        dead = []
        with self.lock:
            for mark, item in list(self.instances.items()):
                if mark[0] == ws:
                    self.instances.pop(mark, None)
                    dead.append(item)
        for item in dead:
            stop_instance(item)

    def stop_all(self):
        self.stopped = True
        with self.lock:
            items = list(self.instances.values())
            self.instances.clear()
        for item in items:
            stop_instance(item)

