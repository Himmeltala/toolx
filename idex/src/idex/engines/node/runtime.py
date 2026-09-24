# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\engines\node\runtime.py
# @Description: Node 安装目录的发现与运行环境：版本排序、失效回退与 PATH。

import re
import subprocess
from pathlib import Path

from ..toolhome import effective_home, iter_home_dirs, prepend_bin


# 按工作区选 Node

# 自动扫描的四处：nvm、fnm、volta、n。别处的 Node 由页面手填路径。
NODE_ROOTS = (
    Path.home() / ".nvm" / "versions" / "node",
    Path.home() / ".local" / "share" / "fnm" / "node-versions",
    Path.home() / ".volta" / "tools" / "image" / "node",
    Path("/usr/local/n/versions/node"),
)


def is_node_home(path):
    """Node 的目录至少要有 bin/node；npm 有的版本放在上一层，这里不强求。"""
    home = Path(path)
    return (home / "bin" / "node").is_file()


def _version_key(name):
    """按版本号排：v20.11.1 比 v9.11.2 新。"""
    nums = re.findall(r"\d+", name)
    return tuple(int(x) for x in nums[:3])


def discover_nodes(roots=None):
    """扫已装的 Node，符号链接跳过（current 之类的别名只是重复）；fnm 装在 <版本>/installation，nvm、volta、n 直接放 <版本> 下。"""
    out = []
    for entry, real in iter_home_dirs(
        roots if roots is not None else NODE_ROOTS, is_node_home, nested="installation"
    ):
        version = entry.name.lstrip("v")
        out.append({"path": str(real), "version": version, "label": version or real.name})

    out.sort(key=lambda item: _version_key(item["version"]), reverse=True)
    return out


def current_node_version():
    """页面上「跟随当前环境」时显示的那个版本。"""
    try:
        done = subprocess.run(
            ["node", "--version"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=2
        )
        return done.stdout.decode("utf-8", "replace").strip().lstrip("v")
    except (OSError, subprocess.SubprocessError):
        return ""


def effective_node(node):
    """存着的目录还在才用它；不在了回退到当前环境。"""
    return effective_home(node, is_node_home)


def build_env(node, base=None):
    """node 非空时把它的 bin 放到 PATH 最前；空则原样继承。"""
    return prepend_bin(node, base)
