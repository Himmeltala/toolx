# @Author: Himmeltala
# @Date: 2026-11-14 20:30:17
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\py-shared\commons\fileio.py
# @Description: 文件读写小件：文本与 JSON、原子替换、预览与换行保留。

import json
import os
import stat
import tempfile
from pathlib import Path


class PreviewError(Exception):
    """预览读不了；kind 是 too_large、binary 或 encoding，调用方换成自己的回话。"""

    def __init__(self, kind, size=0, max_bytes=0, encoding="utf-8"):
        Exception.__init__(self, kind)
        self.kind = kind
        self.size = size
        self.max_bytes = max_bytes
        self.encoding = encoding


def read_text(path, encoding="utf-8", errors=None, default=None):
    """读文本；文件不在、读不了或按这个编码解不开时返回 default。"""
    try:
        if errors is None:
            return Path(path).read_text(encoding=encoding)
        return Path(path).read_text(encoding=encoding, errors=errors)
    except (OSError, UnicodeDecodeError):
        return default


def read_json(path, default=None):
    """读 JSON；文件不在、读不了或不是合法 JSON 时返回 default。"""
    text = read_text(path, default=None)
    if text is None:
        return default
    try:
        return json.loads(text)
    except ValueError:
        return default


def _write_target(path):
    """写入目标：符号链接写到它指向的文件，别把链接本身换掉。"""
    path = Path(path)
    if path.is_symlink():
        try:
            return path.resolve(strict=True)
        except OSError:
            return path
    return path


def copy_file_metadata(source, target):
    """尽量把源文件的权限与属主复制到目标文件；没有权限或不支持时忽略。"""
    try:
        info = os.stat(source)
    except OSError:
        return
    if not stat.S_ISREG(info.st_mode):
        return
    try:
        os.chmod(target, stat.S_IMODE(info.st_mode))
    except OSError:
        pass
    try:
        os.chown(target, info.st_uid, info.st_gid)
    except (AttributeError, OSError):
        pass


def atomic_write_text(path, text, on_error=None, encoding="utf-8"):
    """同目录写临时文件再 os.replace，读者看不到半截内容。

    出错时交给 on_error；没给就继续往上抛。返回是否写成功。
    """
    path = _write_target(path)
    tmp = path.with_name(path.name + ".tmp")
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(str(tmp), "w", encoding=encoding, newline="") as handle:
            handle.write(text)
        copy_file_metadata(path, tmp)
        os.replace(str(tmp), str(path))
        return True
    except OSError as exc:
        if on_error is None:
            raise
        on_error(exc)
        return False


def write_json(path, payload, indent=2, ensure_ascii=False, on_error=None):
    """按给定的缩进与转义方式写 JSON，落盘走原子替换。"""
    text = json.dumps(payload, ensure_ascii=ensure_ascii, indent=indent)
    return atomic_write_text(path, text, on_error=on_error)


def read_text_preview(path, max_bytes=512 * 1024, encoding="utf-8"):
    """读一份给页面预览的文本：超过大小上限、含 NUL 或不是 UTF-8 时抛 PreviewError。"""
    path = Path(path)
    size = path.stat().st_size
    if size > max_bytes:
        raise PreviewError("too_large", size=size, max_bytes=max_bytes, encoding=encoding)
    data = path.read_bytes()
    if b"\x00" in data:
        raise PreviewError("binary", size=size, max_bytes=max_bytes, encoding=encoding)
    try:
        return data.decode(encoding)
    except UnicodeDecodeError:
        raise PreviewError("encoding", size=size, max_bytes=max_bytes, encoding=encoding)


def write_text_preserve_newlines(path, text, old=None, encoding="utf-8"):
    """按文本原来的换行风格写回，同目录临时文件收全后再替换。

    给了 old（旧文件字节）就不再重读；返回写出的字节数。
    原来文件的权限与属主尽量保留；符号链接写回它指向的文件。
    """
    target = _write_target(path)
    if old is None:
        old = target.read_bytes()
    crlf = b"\r\n" in old
    body = text.replace("\r\n", "\n").replace("\r", "\n")
    if crlf:
        body = body.replace("\n", "\r\n")
    raw = body.encode(encoding)

    fd, tmp = tempfile.mkstemp(prefix="." + target.name + ".", suffix=".tmp", dir=str(target.parent))
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(raw)
        copy_file_metadata(target, tmp)
        os.replace(tmp, target)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return len(raw)


def write_stream_atomic(path, stream, length, overwrite=False, chunk_size=64 * 1024):
    """从流读满 length 字节，同目录临时文件收全后原子落位；返回写入字节数。

    不覆盖时用硬链接落位，目标已存在会抛 FileExistsError；
    读不够时抛 EOFError，目标文件保持原样。
    """
    if length <= 0:
        raise ValueError("写入长度必须大于 0")
    target = _write_target(path)
    fd, tmp = tempfile.mkstemp(prefix="." + target.name + ".", suffix=".tmp", dir=str(target.parent))
    total = 0
    try:
        with os.fdopen(fd, "wb") as handle:
            remain = length
            while remain > 0:
                chunk = stream.read(min(chunk_size, remain))
                if not chunk:
                    raise EOFError("只收到 %d/%d 字节" % (total, length))
                handle.write(chunk)
                total += len(chunk)
                remain -= len(chunk)
        if overwrite:
            copy_file_metadata(target, tmp)
            os.replace(tmp, target)
        else:
            try:
                os.link(tmp, target)
            except FileExistsError:
                raise
            except OSError:
                if os.path.lexists(target):
                    raise FileExistsError(str(target))
                os.replace(tmp, target)
            else:
                os.unlink(tmp)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return total
