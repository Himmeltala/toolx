#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-05 03:10:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 03:10:00
# @FilePath: \install\tests\test_contract.py
# @Description: 安装与卸载的共享契约：标记行、PATH 去重脚本与软链归属必须一致。

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INSTALL = ROOT / "install.sh"
UNINSTALL = ROOT / "uninstall.sh"
LAYOUT = ROOT / "install" / "lib" / "layout.sh"


def read(path):
    return Path(path).read_text("utf-8")


def mark_line(text):
    match = re.search(r"^readonly MARK_LINE=(.*)$", text, re.M)
    return match.group(1) if match else ""


def function_body(text, name):
    match = re.search(r"^%s\(\) \{\n(.*?)^\}" % re.escape(name), text, re.M | re.S)
    return match.group(1) if match else ""


def awk_program(text):
    """取 remove_path_setting 里那段 awk 程序，去掉调用处的重定向。
    """
    body = function_body(text, "remove_path_setting")
    start = body.find("awk -v mark=\"$MARK_LINE\" '")
    if start < 0:
        return ""
    rest = body[start:].split("\n", 1)[1]
    lines = []
    for line in rest.splitlines():
        if line.strip().startswith("' \""):
            break
        lines.append(line)
    return "\n".join(lines).strip()


def run_awk(program, source):
    with tempfile.NamedTemporaryFile("w", suffix=".awk", delete=False) as fh:
        fh.write(program)
        script = fh.name
    try:
        proc = subprocess.run(
            ["awk", "-v", "mark=# toolx 装的工具", "-f", script, str(source)],
            capture_output=True,
            text=True,
        )
        return proc.stdout
    finally:
        os.unlink(script)


def main():
    failures = 0

    def check(name, ok, detail=""):
        nonlocal failures
        if ok:
            print("ok - %s" % name)
        else:
            failures += 1
            print("FAIL - %s%s" % (name, "：" + detail if detail else ""))

    install = read(INSTALL)
    uninstall = read(UNINSTALL)
    layout = read(LAYOUT)

    check("两侧标记行一致", mark_line(install) == mark_line(uninstall),
          "%r != %r" % (mark_line(install), mark_line(uninstall)))

    layout_awk = awk_program(layout)
    uninstall_awk = awk_program(uninstall)
    check("PATH 去重 awk 程序一致", bool(layout_awk) and layout_awk == uninstall_awk)

    with tempfile.NamedTemporaryFile("w", suffix=".bashrc", delete=False) as fh:
        fh.write("before\n\n# toolx 装的工具\n"
                 "[[ \":$PATH:\" == *\":$HOME/.local/bin:\"* ]] || export PATH=\"$HOME/.local/bin:$PATH\"\nafter\n")
        sample = fh.name
    try:
        layout_out = run_awk(layout_awk, sample) if layout_awk else ""
        uninstall_out = run_awk(uninstall_awk, sample) if uninstall_awk else ""
        expected = "before\nafter\n"
        check("两侧去重结果一致", layout_out == uninstall_out, repr(layout_out))
        check("标记行与后续 PATH 行被摘掉", layout_out == expected, repr(layout_out))
    finally:
        os.unlink(sample)

    install_links = function_body(layout, "remove_links")
    uninstall_links = function_body(uninstall, "remove_links")
    pattern = '"$INSTALL_DIR"/*'
    check("软链归属判断都只认安装目录", pattern in install_links and pattern in uninstall_links)

    bash = (
        "set -u; HOME=%s; BIN_DIR=%s; source %s; path_line"
    )
    default_out = subprocess.run(
        ["bash", "-c", bash % (tempfile.gettempdir(), os.path.join(tempfile.gettempdir(), ".local/bin"), LAYOUT)],
        capture_output=True, text=True,
    ).stdout
    check("默认目录的 PATH 行写成 $HOME 形式",
          default_out.strip().startswith('[[ ":$PATH:" == *":$HOME/.local/bin:"* ]]'),
          default_out.strip())

    custom = "/opt/custom-bin"
    custom_out = subprocess.run(
        ["bash", "-c", bash % (tempfile.gettempdir(), custom, LAYOUT)],
        capture_output=True, text=True,
    ).stdout
    check("自定义目录的 PATH 行写死路径", custom in custom_out, custom_out.strip())

    check("安装退出统一清理临时目录", "trap cleanup_temp EXIT" in install)
    check("旧的临时清理函数已移除", "cleanup_download" not in install and "cleanup_download" not in layout)

    # 暂存与切换的行为：旧版本在新版本就位后才删，路径不合法时拒绝执行。
    with tempfile.TemporaryDirectory(prefix="idex-install-contract-") as tmp:
        base = Path(tmp)
        repo = base / "repo"
        (repo / "tool/bin").mkdir(parents=True)
        (repo / "tool/bin/tool").write_text("new\n", "utf-8")
        target = base / "mytools"
        (target / "old/bin").mkdir(parents=True)
        (target / "old/bin/old").write_text("old\n", "utf-8")
        script = """
set -euo pipefail
die() { printf '错误: %s\\n' "$*" >&2; exit 1; }
info() { :; }
has_bin_dirs() { local d; for d in "$1"/*/bin; do [[ -d "$d" ]] && return 0; done; return 1; }
SRC_DIR=__REPO__
INSTALL_DIR=__TARGET__
BIN_DIR=__BIN__
STAGE_DIR=''
source __COMMON__
source __LAYOUT__
assert_source_not_install
stage_tree "$SRC_DIR"
swap_into_place
"""
        for token, value in (
            ("__REPO__", repo),
            ("__TARGET__", target),
            ("__BIN__", base / "bin"),
            ("__COMMON__", ROOT / "install" / "lib" / "common.sh"),
            ("__LAYOUT__", LAYOUT),
        ):
            script = script.replace(token, str(value))
        proc = subprocess.run(["bash", "-c", script], capture_output=True, text=True)
        check("暂存切换成功", proc.returncode == 0, proc.stderr.strip())
        check("新版本已就位", (target / "tool/bin/tool").is_file())
        check("旧版本已移除", not (target / "old").exists())
        check("暂存与备份目录不残留",
              not (Path(str(target) + ".new")).exists() and not (Path(str(target) + ".old")).exists())

        same = """
set -euo pipefail
die() { printf '错误: %s\\n' "$*" >&2; exit 1; }
info() { :; }
has_bin_dirs() { local d; for d in "$1"/*/bin; do [[ -d "$d" ]] && return 0; done; return 1; }
SRC_DIR=__TARGET__
INSTALL_DIR=__TARGET__
BIN_DIR=__BIN__
STAGE_DIR=''
source __COMMON__
source __LAYOUT__
assert_source_not_install
"""
        for token, value in (
            ("__TARGET__", target),
            ("__BIN__", base / "bin"),
            ("__COMMON__", ROOT / "install" / "lib" / "common.sh"),
            ("__LAYOUT__", LAYOUT),
        ):
            same = same.replace(token, str(value))
        proc = subprocess.run(["bash", "-c", same], capture_output=True, text=True)
        check("源码与安装目录相同时拒绝", proc.returncode != 0 and "相同" in proc.stderr, proc.stderr.strip())

    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
