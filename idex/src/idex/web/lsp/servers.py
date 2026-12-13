# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:20:00
# @FilePath: \idex\src\idex\web\lsp\servers.py
# @Description: 语言服务器注册表：每种语言怎么拉起，本机装了没有。

import os
import shutil
import subprocess

# 服务器由插件的后端贡献点注册进来；没装语言插件时为空。
SERVERS = {}


def register_servers(mapping):
    """插件贡献的语言服务器：缺 command/title 的条目忽略，同 id 后注册的覆盖。"""
    for key, entry in (mapping or {}).items():
        if not isinstance(key, str) or not key:
            continue
        if not isinstance(entry, dict):
            continue
        if not entry.get("command") or not entry.get("title"):
            continue
        SERVERS[key] = dict(entry)


STABLE_BIN = (
    os.path.expanduser("~/.local/bin"),
    os.path.expanduser("~/.local/share/fnm/aliases/default/bin"),
)


_TS_CACHE = {"done": False, "path": ""}


def typescript_lib():
    """找全局 typescript 的 lib 目录：项目里没装依赖时，JS 与 Vue 服务器要靠它。"""
    if _TS_CACHE["done"]:
        return _TS_CACHE["path"]
    _TS_CACHE["done"] = True
    # idex 自己装的一份 TypeScript 5：语言服务器只认带 tsserver.js 的版本，
    # 全局那份可能是 TypeScript 7（原生实现，没有 tsserver.js）。
    candidates = [os.path.expanduser("~/.local/share/idex/ts/node_modules/typescript/lib")]
    try:
        found = subprocess.run(
            ["npm", "root", "-g"],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=10,
        )
        root = found.stdout.decode("utf-8", "replace").strip()
        if root:
            candidates.append(os.path.join(root, "typescript", "lib"))
    except (OSError, subprocess.SubprocessError):
        pass
    versions = os.path.expanduser("~/.local/share/fnm/node-versions")
    if os.path.isdir(versions):
        for name in sorted(os.listdir(versions)):
            candidates.append(
                os.path.join(versions, name, "installation", "lib", "node_modules", "typescript", "lib")
            )
    for path in candidates:
        if os.path.isfile(os.path.join(path, "tsserver.js")):
            _TS_CACHE["path"] = path
            return path
    return ""


def which_node():
    path = os.environ.get("PATH", "")
    extra = [item for item in STABLE_BIN if os.path.isdir(item)]
    if extra:
        path = os.pathsep.join(extra + [path])
    return shutil.which("node", path=path)


def server_key(path):
    """按后缀找语言，找不到返回空串。"""
    suffix = os.path.splitext(str(path or ""))[1].lower()
    # 插件启停会整体换掉 SERVERS，迭代用快照避免 dictionary changed size。
    for key, entry in list(SERVERS.items()):
        if suffix in entry["suffixes"]:
            return key
    return ""


def language_id(key, path):
    suffix = os.path.splitext(str(path or ""))[1].lower()
    if key == "typescript":
        if suffix == ".tsx":
            return "typescriptreact"
        if suffix == ".jsx":
            return "javascriptreact"
        if suffix in (".ts", ".mts", ".cts"):
            return "typescript"
        return "javascript"
    return SERVERS[key]["language"]

