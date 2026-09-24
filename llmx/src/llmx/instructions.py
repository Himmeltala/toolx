# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\instructions.py
# @Description: 

"""通用指令文件的读取与保存。

路径由调用方给出，不绑定某个工具；写前把旧文件复制到备份目录，同一文件名
只保留最近 20 份。
"""

from __future__ import annotations

import os
import shutil
import sys
from contextlib import suppress
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lib" / "py-shared" / "commons"))
import fileio

BACKUP_KEEP = 20


class InstructionError(Exception):
    """指令文件读写失败，消息直接给页面。
    """


def read(path: Path) -> dict:
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {"path": str(path), "exists": False, "text": "", "size": 0}
    except OSError as exc:
        raise InstructionError(f"读不了 {path}: {exc}") from exc
    except UnicodeDecodeError as exc:
        raise InstructionError(f"{path} 不是 UTF-8，网页里改不了") from exc
    return {"path": str(path), "exists": True, "text": text, "size": len(text.encode("utf-8"))}


def write(path: Path, text: object, backup_dir: Path) -> dict:
    if not isinstance(text, str):
        raise InstructionError("内容要是文本")
    try:
        encoded = text.encode("utf-8")
    except UnicodeError as exc:
        raise InstructionError("内容里有无法保存的字符") from exc
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise InstructionError(f"建不了目录 {path.parent}: {exc}") from exc
    mode = None
    with suppress(OSError):
        mode = path.stat().st_mode & 0o777
    backup = _backup(path, backup_dir)
    try:
        fileio.atomic_write_text(path, text)
    except OSError as exc:
        raise InstructionError(f"写不了 {path}: {exc}") from exc
    with suppress(OSError):
        os.chmod(path, mode if mode is not None else 0o644)
    return {"path": str(path), "size": len(encoded), "backup": backup}


def _backup(path: Path, backup_dir: Path) -> str | None:
    if not path.is_file():
        return None
    try:
        backup_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        target = backup_dir / f"{path.name}.{stamp}.bak"
        shutil.copy2(path, target)
    except OSError as exc:
        raise InstructionError(f"备份不了 {path}: {exc}") from exc
    _prune(path.name, backup_dir)
    return str(target)


def _prune(name: str, backup_dir: Path) -> None:
    try:
        files = sorted(backup_dir.glob(f"{name}.*.bak"), key=lambda item: item.stat().st_mtime)
    except OSError:
        return
    for old in files[:-BACKUP_KEEP]:
        try:
            old.unlink()
        except OSError:
            continue
