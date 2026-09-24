# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\recycle.py
# @Description: 

"""通用目录回收站。

把来源根下的目录或文件整棵移进 ``garbage/<批次>/<原相对路径>``，并写一份
manifest 记住原路径与归组名；还原时按原路径搬回，绝不覆盖已有目标。
一次可传入多个相对路径，归到同一组的算一条记录（比如一个会话的多个文件）。
"""

from __future__ import annotations

import json
import shutil
from datetime import datetime
from pathlib import Path

MANIFEST = ".manifest.json"


class RecycleError(Exception):
    """回收站操作失败，消息直接给页面。
    """


def trash(root: Path, garbage: Path, items: list[dict], stamp: str | None = None) -> dict:
    """items 每项是 {rel, group, name, project}；rel 相对来源根，group 用来归组。
    """
    batch = stamp or datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    batch_dir = garbage / batch
    manifest = _read_manifest(batch_dir)
    moved = 0
    for item in items:
        rel = item.get("rel") if isinstance(item, dict) else None
        group = item.get("group") if isinstance(item, dict) else None
        if not isinstance(rel, str) or not rel or not isinstance(group, str) or not group:
            continue
        source = _inside(root, rel)
        if not source.exists():
            continue
        rel_posix = source.relative_to(root.resolve()).as_posix()
        target = batch_dir / rel_posix
        if target.exists():
            raise RecycleError(f"回收目录已有 {target}，没移；先处理同名项再试")
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(source), str(target))
        except OSError as exc:
            raise RecycleError(f"移走 {source} 失败：{exc}") from exc
        manifest[rel_posix] = {
            "name": str(item.get("name") or source.name),
            "type": "dir" if target.is_dir() else "file",
            "group": group,
            "project": str(item.get("project") or ""),
        }
        # 每移成功一项就落盘，后面失败时前面的会话仍能在回收站里找到。
        _write_manifest(batch_dir, manifest)
        moved += 1
    return {"moved": moved, "garbage": str(garbage)}


def groups(garbage: Path) -> dict[str, dict]:
    """按「批次/归组名」聚合成一条记录；组内各路径一起撤回或删除。
    """
    found: dict[str, dict] = {}
    try:
        batches = sorted(path for path in garbage.iterdir() if path.is_dir())
    except OSError:
        return found
    for batch_dir in batches:
        manifest = _read_manifest(batch_dir)
        for rel, meta in manifest.items():
            target = batch_dir / rel
            if not target.exists():
                continue
            group = str(meta.get("group") or rel)
            key = f"{batch_dir.name}/{group}"
            files, size, updated = _measure(target)
            item = found.setdefault(
                key,
                {
                    "id": key,
                    "name": str(meta.get("name") or Path(rel).name),
                    "project": str(meta.get("project") or ""),
                    "files": 0,
                    "size": 0,
                    "updated": 0.0,
                    "restorable": True,
                    "batch": batch_dir.name,
                    "rels": [],
                },
            )
            item["files"] += files
            item["size"] += size
            item["updated"] = max(item["updated"], updated)
            item["rels"].append(rel)
    return found


def restore(garbage: Path, root: Path, ids: object) -> dict:
    wanted = _wanted(ids, "要撤回的会话")
    found = groups(garbage)
    plan = []
    for group_id in wanted:
        group = found.get(group_id)
        if group is None:
            continue
        for rel in group["rels"]:
            target = _inside(root, rel)
            if target.exists():
                raise RecycleError(f"原位置已有 {target}，没撤回；先处理同名项再试")
            plan.append((garbage / group["batch"] / rel, target, rel))
    targets = [str(target) for _, target, _ in plan]
    if len(targets) != len(set(targets)):
        raise RecycleError("回收站里有多份同一原路径的会话，没撤回；先只选其中一份")
    for source, target, _ in plan:
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(source), str(target))
        except OSError as exc:
            raise RecycleError(f"撤回 {source} 失败：{exc}") from exc
    _forget(garbage, [found[group_id] for group_id in wanted if group_id in found])
    return {"restored": len(plan), "garbage": str(garbage)}


def purge(garbage: Path, ids: object) -> dict:
    wanted = _wanted(ids, "要彻底删除的会话")
    found = groups(garbage)
    removed = 0
    for group_id in wanted:
        group = found.get(group_id)
        if group is None:
            continue
        for rel in group["rels"]:
            _remove(garbage / group["batch"] / rel)
            removed += 1
    _forget(garbage, [found[group_id] for group_id in wanted if group_id in found])
    return {"removed": removed, "garbage": str(garbage)}


def _wanted(ids: object, what: str) -> list[str]:
    if not isinstance(ids, list) or not ids:
        raise RecycleError(f"没有选{what}")
    return [item for item in ids if isinstance(item, str) and item]


def _inside(root: Path, rel: str) -> Path:
    if Path(rel).is_absolute():
        raise RecycleError(f"路径要是相对路径：{rel}")
    resolved_root = root.resolve()
    target = (root / rel).resolve()
    try:
        target.relative_to(resolved_root)
    except ValueError as exc:
        raise RecycleError(f"路径跑到根目录之外：{rel}") from exc
    return target


def _measure(target: Path) -> tuple[int, int, float]:
    if target.is_file():
        stat = target.stat()
        return 1, stat.st_size, stat.st_mtime
    files = size = 0
    updated = target.stat().st_mtime
    for path in target.rglob("*"):
        try:
            stat = path.stat()
        except OSError:
            continue
        if path.is_file():
            files += 1
            size += stat.st_size
        updated = max(updated, stat.st_mtime)
    return files, size, updated


def _remove(target: Path) -> None:
    try:
        if target.is_dir():
            shutil.rmtree(target)
        else:
            target.unlink()
    except FileNotFoundError:
        return
    except OSError as exc:
        raise RecycleError(f"删除 {target} 失败：{exc}") from exc


def _forget(garbage: Path, items: list[dict]) -> None:
    for batch in {item["batch"] for item in items}:
        batch_dir = garbage / batch
        manifest = _read_manifest(batch_dir)
        gone = {rel for item in items if item["batch"] == batch for rel in item["rels"]}
        for rel in gone:
            manifest.pop(rel, None)
        if manifest:
            _write_manifest(batch_dir, manifest)
            continue
        try:
            (batch_dir / MANIFEST).unlink()
        except FileNotFoundError:
            pass
        except OSError:
            continue
        _prune_empty(batch_dir)


def _prune_empty(root: Path) -> None:
    try:
        dirs = sorted(
            (path for path in root.rglob("*") if path.is_dir()),
            key=lambda path: len(path.parts),
            reverse=True,
        )
    except OSError:
        return
    for path in dirs:
        try:
            path.rmdir()
        except OSError:
            pass
    try:
        root.rmdir()
    except OSError:
        pass


def _read_manifest(batch_dir: Path) -> dict[str, dict]:
    try:
        raw = json.loads((batch_dir / MANIFEST).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(raw, dict):
        return {}
    return {key: value for key, value in raw.items() if isinstance(key, str) and isinstance(value, dict)}


def _write_manifest(batch_dir: Path, manifest: dict[str, dict]) -> None:
    try:
        batch_dir.mkdir(parents=True, exist_ok=True)
        (batch_dir / MANIFEST).write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    except OSError as exc:
        raise RecycleError(f"写回收记录失败：{exc}") from exc
