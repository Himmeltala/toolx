# @Author: Himmeltala
# @Date: 2026-12-26 01:37:42
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-26 01:37:42
# @FilePath: \llmx\src\llmx\dsh_profiles.py
# @Description: DeepSeek Harness 配置档的读写与应用。

"""DeepSeek Harness 的配置档。

配置档是一份完整的 profile 补丁，按整份 ``cordis.patch.yml`` 存取；应用时先备份
目标 profile 的补丁，再整份覆盖。配置档本身放在 llmx 的状态目录，不限制目标
profile，网页里选中哪个就应用到哪个。
"""

from __future__ import annotations

import difflib
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from contextlib import suppress
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lib" / "py-shared" / "services"))
import fileio

from . import instructions, recycle
from .config import Config

NAME_MAX = 64
ACTIVE_FILE = ".active.json"
SYNC_INTERVAL = 5.0
_BAD_CHARS = set('/\\:*?"<>|')
_ACTIVE_LOCK = threading.RLock()
_SYNC_LOCK = threading.Lock()
_SYNC_STARTED = set()
_CHECK_NODE = r"""
const fs = require('fs');
const yaml = require('js-yaml');
const js = new yaml.Type('tag:yaml.org,2002:js', {
  kind: 'scalar',
  construct: (data) => data,
});
const schema = yaml.DEFAULT_SCHEMA.extend([js]);
let doc;
try {
  doc = yaml.load(fs.readFileSync(0, 'utf8'), { schema });
} catch (err) {
  const line = err.mark && typeof err.mark.line === 'number'
    ? `（第 ${err.mark.line + 1} 行）`
    : '';
  console.error(`YAML：${err.reason || err.message}${line}`);
  process.exit(2);
}
if (!Array.isArray(doc)) {
  console.error('顶层要是一个列表');
  process.exit(3);
}
if (doc.some((item) => item === null || typeof item !== 'object' || Array.isArray(item))) {
  console.error('每一项要是一个映射');
  process.exit(4);
}
"""


class DshProfileError(Exception):
    """配置档读写与校验失败，消息直接给页面。
    """


def profile_dir(config: Config) -> Path:
    return config.paths.profiles / "dsh"


def garbage_dir(config: Config) -> Path:
    return config.paths.garbage / "dsh-profiles"


def targets(config: Config) -> list[str]:
    """可应用的 DSH profile：有 profile 目录且带自己的组合文件。
    """
    found = []
    try:
        entries = sorted(config.paths.dsh_profiles.iterdir())
    except OSError:
        return found
    for path in entries:
        if not path.is_dir() or path.name.startswith("."):
            continue
        try:
            _check_name(path.name)
        except DshProfileError:
            continue
        if (path / "cordis.yml").is_file() or (path / "cordis.patch.yml").is_file():
            found.append(path.name)
    return found


def target_patch(config: Config, name: object) -> Path:
    return config.paths.dsh_profiles / _target_name(config, name) / "cordis.patch.yml"


def _target_name(config: Config, name: object) -> str:
    if not isinstance(name, str) or not name:
        raise DshProfileError("没给目标 profile")
    if name not in targets(config):
        raise DshProfileError(f"没有 DSH profile {name}")
    return name


def _check_name(name: object) -> str:
    """名称就是文件名主干：允许中文，不许路径分隔符与首尾点空格。
    """
    if not isinstance(name, str):
        raise DshProfileError("配置名要是文本")
    if not name:
        raise DshProfileError("配置名不能为空")
    if len(name) > NAME_MAX:
        raise DshProfileError(f"配置名最多 {NAME_MAX} 个字符")
    if name != name.strip():
        raise DshProfileError("配置名首尾不能有空格")
    if name.startswith(".") or name.endswith("."):
        raise DshProfileError("配置名不能以点开头或结尾")
    for char in name:
        if char in _BAD_CHARS:
            raise DshProfileError(f"配置名不能包含 {char}")
        if ord(char) < 32:
            raise DshProfileError("配置名不能包含控制字符")
    return name


def _profile_file(config: Config, name: object) -> Path:
    return profile_dir(config) / f"{_check_name(name)}.yml"


def _active_file(config: Config) -> Path:
    return profile_dir(config) / ACTIVE_FILE


def _active_map(config: Config) -> dict[str, str]:
    try:
        data = json.loads(_active_file(config).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {
        target: name
        for target, name in data.items()
        if isinstance(target, str) and isinstance(name, str) and target and name
    }


def _save_active_map(config: Config, data: dict[str, str]) -> None:
    path = _active_file(config)
    if not data:
        with suppress(OSError):
            path.unlink()
        return
    _ensure_dir(profile_dir(config))
    _write(path, json.dumps(data, ensure_ascii=False, sort_keys=True))


def active_name(config: Config, target: object) -> str:
    if not isinstance(target, str) or not target:
        return ""
    name = _active_map(config).get(target)
    if not name:
        return ""
    try:
        path = _profile_file(config, name)
    except DshProfileError:
        return ""
    return name if path.is_file() else ""


def _set_active(config: Config, target: str, name: str) -> None:
    with _ACTIVE_LOCK:
        data = _active_map(config)
        data[target] = name
        _save_active_map(config, data)


def _clear_active(config: Config, target: str) -> None:
    with _ACTIVE_LOCK:
        data = _active_map(config)
        if data.pop(target, None) is not None:
            _save_active_map(config, data)


def _clear_profile_active(config: Config, name: object) -> None:
    with _ACTIVE_LOCK:
        data = _active_map(config)
        cleaned = {target: active for target, active in data.items() if active != name}
        if cleaned != data:
            _save_active_map(config, cleaned)


def _rename_profile_active(config: Config, old: object, new: object) -> None:
    with _ACTIVE_LOCK:
        data = _active_map(config)
        cleaned = {
            target: (new if active == old else active)
            for target, active in data.items()
        }
        if cleaned != data:
            _save_active_map(config, cleaned)


def _ensure_dir(path: Path) -> None:
    try:
        path.mkdir(parents=True, exist_ok=True)
        os.chmod(path, 0o700)
    except OSError as exc:
        raise DshProfileError(f"建不了目录 {path}: {exc}") from exc


def _read(path: Path, what: str) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        raise DshProfileError(f"读不了{what} {path}: {exc}") from exc
    except UnicodeDecodeError as exc:
        raise DshProfileError(f"{what} {path} 不是 UTF-8，网页里改不了") from exc


def _write(path: Path, text: str, mode: int = 0o600) -> int:
    keep = None
    with suppress(OSError):
        keep = path.stat().st_mode & 0o777
    try:
        fileio.atomic_write_text(path, text)
        os.chmod(path, keep if keep is not None else mode)
    except OSError as exc:
        raise DshProfileError(f"写不了 {path}: {exc}") from exc
    return len(text.encode("utf-8"))


def _normal(text: str) -> str:
    return text.replace("\r\n", "\n").rstrip("\n")


def _iso(seconds: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(seconds))


def _js_yaml_dir(config: Config) -> Path | None:
    """找一份带 js-yaml 的目录；找不到就只能做顶层形状检查。
    """
    candidates = [config.paths.dsh_home]
    try:
        candidates.extend(
            path for path in sorted(config.paths.dsh_profiles.iterdir()) if path.is_dir()
        )
    except OSError:
        pass
    for directory in candidates:
        if (directory / "node_modules" / "js-yaml" / "package.json").is_file():
            return directory
    return None


def check_patch(config: Config, text: object) -> None:
    """补丁必须是合法 YAML，顶层是映射组成的列表；写坏会让目标 profile 起不来。
    """
    if not isinstance(text, str):
        raise DshProfileError("配置内容要是文本")
    if not text.strip():
        raise DshProfileError("配置内容不能为空")

    node = shutil.which("node")
    directory = _js_yaml_dir(config)
    if node and directory is not None:
        try:
            process = subprocess.run(
                [node, "-e", _CHECK_NODE],
                input=text,
                text=True,
                cwd=str(directory),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                timeout=8,
            )
        except (OSError, subprocess.SubprocessError):
            process = None
        if process is not None:
            if process.returncode in (2, 3, 4):
                message = process.stderr.strip().splitlines()
                raise DshProfileError(message[-1] if message else "不是合法 YAML")
            if process.returncode == 0:
                return

    lines = [
        line
        for line in text.splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]
    if not lines:
        raise DshProfileError("顶层要是一个列表")
    first = lines[0].lstrip()
    if first.startswith("[") or first == "-" or first.startswith("- "):
        return
    raise DshProfileError("顶层要是一个列表")


def list_profiles(config: Config, target: str = "") -> dict:
    directory = profile_dir(config)
    names = targets(config)
    chosen = target if target in names else (
        "web" if "web" in names else (names[0] if names else "")
    )
    target_file = (
        config.paths.dsh_profiles / chosen / "cordis.patch.yml" if chosen else None
    )
    target_exists = bool(target_file and target_file.is_file())
    target_text = _read(target_file, "目标补丁") if target_exists else ""
    active = active_name(config, chosen)

    rows = []
    try:
        files = sorted(directory.glob("*.yml"))
    except OSError:
        files = []
    for path in files:
        try:
            stat = path.stat()
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        rows.append(
            {
                "name": path.stem,
                "size": stat.st_size,
                "updated": _iso(stat.st_mtime),
                "applied": target_exists and _normal(text) == _normal(target_text),
                "active": path.stem == active,
            }
        )
    rows.sort(key=lambda item: (item["updated"], item["name"]), reverse=True)
    return {
        "dir": str(directory),
        "targets": names,
        "target": {
            "name": chosen,
            "path": str(target_file) if target_file else "",
            "exists": target_exists,
        },
        "active": active,
        "profiles": rows,
    }


def read_profile(config: Config, name: object) -> dict:
    path = _profile_file(config, name)
    if not path.is_file():
        raise DshProfileError(f"没有配置档 {name}")
    text = _read(path, "配置档")
    return {
        "name": name,
        "path": str(path),
        "text": text,
        "size": len(text.encode("utf-8")),
    }


def save_profile(config: Config, name: object, text: object) -> dict:
    path = _profile_file(config, name)
    check_patch(config, text)
    _ensure_dir(profile_dir(config))
    with _ACTIVE_LOCK:
        return {"name": name, "path": str(path), "size": _write(path, text)}


def create_profile(
    config: Config,
    name: object,
    source: str = "blank",
    origin: object = None,
    target: object = None,
) -> dict:
    path = _profile_file(config, name)
    if path.exists():
        raise DshProfileError(f"配置档 {name} 已经存在")
    if source == "blank":
        text = "[]\n"
    elif source == "patch":
        chosen = _target_name(config, target)
        source_path = target_patch(config, chosen)
        if not source_path.is_file():
            raise DshProfileError(f"还没有 {source_path}，不能从这里复制")
        text = _read(source_path, "目标补丁")
    elif source == "profile":
        text = read_profile(config, origin)["text"]
    else:
        raise DshProfileError(f"不认识的来源 {source}")
    check_patch(config, text)
    _ensure_dir(profile_dir(config))
    _write(path, text)
    return read_profile(config, name)


def rename_profile(config: Config, old: object, new: object) -> dict:
    src = _profile_file(config, old)
    dst = _profile_file(config, new)
    if src == dst:
        return {"name": new, "path": str(dst)}
    if not src.is_file():
        raise DshProfileError(f"没有配置档 {old}")
    if dst.exists():
        raise DshProfileError(f"配置档 {new} 已经存在")
    with _ACTIVE_LOCK:
        try:
            src.rename(dst)
        except OSError as exc:
            raise DshProfileError(f"改名失败：{exc}") from exc
        _rename_profile_active(config, old, new)
    return {"name": new, "path": str(dst)}


def delete_profile(config: Config, name: object) -> dict:
    path = _profile_file(config, name)
    if not path.is_file():
        raise DshProfileError(f"没有配置档 {name}")
    with _ACTIVE_LOCK:
        try:
            recycle.trash(
                profile_dir(config),
                garbage_dir(config),
                [{"rel": path.name, "group": path.stem, "name": path.stem, "project": ""}],
            )
        except recycle.RecycleError as exc:
            raise DshProfileError(str(exc)) from exc
        _clear_profile_active(config, name)
    return {"name": name, "garbage": str(garbage_dir(config))}


def garbage_list(config: Config) -> dict:
    root = garbage_dir(config)
    rows = []
    for group in recycle.groups(root).values():
        rows.append(
            {
                "id": group["id"],
                "name": group["name"],
                "project": "",
                "files": group["files"],
                "size": group["size"],
                "moved": time.strftime(
                    "%Y-%m-%d %H:%M", time.localtime(group["updated"])
                ),
                "restorable": group["restorable"],
            }
        )
    rows.sort(key=lambda row: (row["moved"], row["id"]), reverse=True)
    return {"dir": str(root), "files": rows}


def garbage_restore(config: Config, ids: object) -> dict:
    try:
        return recycle.restore(garbage_dir(config), profile_dir(config), ids)
    except recycle.RecycleError as exc:
        raise DshProfileError(str(exc)) from exc


def garbage_purge(config: Config, ids: object) -> dict:
    try:
        return recycle.purge(garbage_dir(config), ids)
    except recycle.RecycleError as exc:
        raise DshProfileError(str(exc)) from exc


def apply_profile(config: Config, name: object, target: object = None) -> dict:
    profile = read_profile(config, name)
    check_patch(config, profile["text"])
    chosen = _target_name(config, target)
    destination = target_patch(config, chosen)
    if not destination.parent.is_dir():
        raise DshProfileError(f"没有 DSH profile 目录 {destination.parent}")
    with _ACTIVE_LOCK:
        data = instructions.write(
            destination, profile["text"], config.paths.backups / "dsh-profiles" / chosen
        )
        _set_active(config, chosen, str(name))
    return {
        "name": name,
        "target": chosen,
        "path": str(destination),
        "backup": data.get("backup"),
        "size": data["size"],
    }


def profile_diff(config: Config, name: object, target: object = None) -> dict:
    profile = read_profile(config, name)
    names = targets(config)
    if target is None or target == "":
        chosen = "web" if "web" in names else (names[0] if names else "")
    else:
        chosen = _target_name(config, target)
    destination = (
        config.paths.dsh_profiles / chosen / "cordis.patch.yml" if chosen else None
    )
    exists = bool(destination and destination.is_file())
    current = _read(destination, "目标补丁") if exists else ""
    lines = difflib.unified_diff(
        current.splitlines(keepends=True),
        profile["text"].splitlines(keepends=True),
        fromfile=str(destination) if destination else "",
        tofile=f"{name}.yml",
        n=3,
    )
    return {
        "name": name,
        "target": chosen,
        "path": str(destination) if destination else "",
        "exists": exists,
        "applied": exists and _normal(current) == _normal(profile["text"]),
        "text": "".join(lines),
    }


def _infer_active(config: Config, text: str) -> str:
    matches = []
    try:
        files = sorted(profile_dir(config).glob("*.yml"))
    except OSError:
        return ""
    for path in files:
        try:
            other = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        if _normal(other) == _normal(text):
            matches.append(path.stem)
    return matches[0] if len(matches) == 1 else ""


def sync_active(config: Config, target: object) -> dict | None:
    """目标 profile 的补丁变了就把激活配置档跟上去；同一份目标只跟一份配置档。
    """
    with _ACTIVE_LOCK:
        chosen = _target_name(config, target)
        target_file = target_patch(config, chosen)
        if not target_file.is_file():
            return None
        try:
            text = _read(target_file, "目标补丁")
        except DshProfileError:
            return None
        active = active_name(config, chosen)
        if not active:
            if _active_map(config).get(chosen):
                _clear_active(config, chosen)
            active = _infer_active(config, text)
            if not active:
                return None
            _set_active(config, chosen, active)
        path = _profile_file(config, active)
        try:
            old = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError, DshProfileError):
            return None
        if _normal(old) == _normal(text):
            return None
        try:
            check_patch(config, text)
        except DshProfileError:
            return None
        return {"name": active, "size": _write(path, text)}


def _infer_target(config: Config, target: object) -> str:
    with _ACTIVE_LOCK:
        chosen = _target_name(config, target)
        if active_name(config, chosen):
            return ""
        target_file = target_patch(config, chosen)
        if not target_file.is_file():
            return ""
        try:
            text = _read(target_file, "目标补丁")
        except DshProfileError:
            return ""
        if _active_map(config).get(chosen):
            _clear_active(config, chosen)
        name = _infer_active(config, text)
        if name:
            _set_active(config, chosen, name)
        return name


def start_sync(config: Config, interval: float = SYNC_INTERVAL):
    """后台看着各目标 profile 的补丁；变了就更新各自的同步配置档。
    """
    key = f"{profile_dir(config)}|{config.paths.dsh_profiles}"
    with _SYNC_LOCK:
        if key in _SYNC_STARTED:
            return None
        _SYNC_STARTED.add(key)
    stop = threading.Event()

    def signature(path: Path):
        try:
            stat = path.stat()
        except OSError:
            return None
        return (stat.st_mtime_ns, stat.st_size)

    def run():
        try:
            for name in targets(config):
                try:
                    sync_active(config, name)
                except Exception:
                    pass
        except Exception:
            pass
        seen = {}
        for name in targets(config):
            try:
                path = target_patch(config, name)
            except DshProfileError:
                continue
            current = signature(path)
            if current is not None:
                seen[name] = current
        while not stop.wait(interval):
            try:
                names = targets(config)
            except Exception:
                continue
            for name in names:
                try:
                    current = signature(target_patch(config, name))
                except DshProfileError:
                    continue
                if current is None:
                    seen.pop(name, None)
                    continue
                if current != seen.get(name):
                    seen[name] = current
                    try:
                        sync_active(config, name)
                    except Exception:
                        pass
                else:
                    try:
                        _infer_target(config, name)
                    except Exception:
                        pass
            for name in list(seen):
                if name not in names:
                    seen.pop(name, None)

    threading.Thread(target=run, name="llmx-dsh-profile-sync", daemon=True).start()
    return stop
