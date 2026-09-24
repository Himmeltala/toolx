# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\archive.py
# @Description: 用 zipx 打包与解包：压缩、目录下载与多选下载共用这一层。

import os
import shutil
import subprocess
import threading
from pathlib import Path

from web import ApiError

# 大目录打包可能很久，给个上限；超时当失败回给页面。
COMPRESS_TIMEOUT = 600


def zipx_command():
    """打包命令：PATH 里的 zipx，找不到再看同级检出的 zipx/bin/zipx；两者都要能执行。"""
    found = shutil.which("zipx")
    if found and os.access(found, os.X_OK):
        return found
    bundled = Path(__file__).resolve().parents[4] / "zipx" / "bin" / "zipx"
    if bundled.is_file() and os.access(str(bundled), os.X_OK):
        return str(bundled)
    return None


def discard_archive(path):
    """失败时清掉这次调用可能留下的半截包；清不掉也不能盖住原本的错误。"""
    try:
        if os.path.lexists(path):
            os.unlink(path)
    except OSError:
        pass


def zipx_pack_entries(entries, archive, cwd, label):
    """在 cwd 里按条目名打包；压缩、目录下载与多选下载共用。"""
    zipx = zipx_command()
    if not zipx:
        raise ApiError(503, "找不到可执行的 zipx 命令，装好 zipx 或用同级检出的再试")
    try:
        proc = subprocess.run(
            [zipx, "pack", *entries, "-o", archive],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=COMPRESS_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        discard_archive(archive)
        raise ApiError(504, "压缩超时：%s" % label)
    except OSError as exc:
        discard_archive(archive)
        raise ApiError(503, "起 zipx 失败：%s" % exc)
    if proc.returncode != 0:
        discard_archive(archive)
        message = (proc.stderr or proc.stdout or "").strip()
        raise ApiError(400, message or "zipx 打包失败")
    if not os.path.isfile(archive):
        discard_archive(archive)
        raise ApiError(400, "zipx 没有生成包文件")
    return archive


def zipx_pack(target, archive):
    """用 zipx 把目录打成 zip（archive 是绝对路径）。压缩与目录下载共用这一条。"""
    # 在父目录里按条目名打包，包内路径才是相对目录名；选项放在条目后面 zipx 也认。
    return zipx_pack_entries(
        [os.path.basename(target)], archive, os.path.dirname(target), os.path.basename(target)
    )


# 同一个包文件同时只让一个请求读写：两个请求压同一目录时，失败的清理不能删掉
# 另一个刚打好的包。Handler 每个请求一个新实例，所以锁放模块上。
_COMPRESS_LOCKS = {}
_COMPRESS_LOCKS_GUARD = threading.Lock()


def compress_lock(path):
    key = os.path.realpath(path)
    with _COMPRESS_LOCKS_GUARD:
        lock = _COMPRESS_LOCKS.get(key)
        if lock is None:
            lock = _COMPRESS_LOCKS[key] = threading.Lock()
        return lock


def zipx_unpack(archive, into):
    """用 zipx 把 zip 解到指定目录；失败时清掉解了一半的目录。"""
    zipx = zipx_command()
    if not zipx:
        raise ApiError(503, "找不到可执行的 zipx 命令，装好 zipx 或用同级检出的再试")
    try:
        proc = subprocess.run(
            [zipx, "unpack", os.path.basename(archive), "-d", into],
            cwd=os.path.dirname(archive),
            capture_output=True,
            text=True,
            timeout=COMPRESS_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        shutil.rmtree(into, ignore_errors=True)
        raise ApiError(504, "解压超时：%s" % os.path.basename(archive))
    except OSError as exc:
        shutil.rmtree(into, ignore_errors=True)
        raise ApiError(503, "起 zipx 失败：%s" % exc)
    if proc.returncode != 0:
        shutil.rmtree(into, ignore_errors=True)
        message = (proc.stderr or proc.stdout or "").strip()
        raise ApiError(400, message or "zipx 解压失败")
    return into
