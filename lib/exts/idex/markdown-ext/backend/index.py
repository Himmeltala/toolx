# @Author: Himmeltala
# @Date: 2026-12-13 02:10:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 01:54:09
# @FilePath: \lib\exts\idex\markdown-ext\backend\index.py
# @Description: Markdown 导出后端：Mermaid 图片落到临时目录，pandoc 转 Word，LibreOffice 再转 PDF。

import base64
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from web import ApiError

MAX_TEXT = 5 * 1024 * 1024
MAX_IMAGES = 50
MAX_IMAGE = 8 * 1024 * 1024
MAX_TOTAL = 30 * 1024 * 1024
PANDOC_TIMEOUT = 60.0
PDF_TIMEOUT = 90.0

MERMAID_BLOCK = re.compile(r"^[ \t]*```mermaid[^\n]*\n(.*?)^[ \t]*```[ \t]*$", re.S | re.M)
NAME_EXT = re.compile(r"\.(md|markdown|mdown|mkd|docx|pdf)$", re.I)
REFERENCE_DOC = Path(__file__).resolve().parent / "reference.docx"


def pandoc_path():
    """先看环境变量，再按 PATH 与常用安装位置找；没有就明确报错。"""
    candidates = [
        os.environ.get("IDEX_PANDOC", ""),
        shutil.which("pandoc") or "",
        os.path.expanduser("~/.local/bin/pandoc"),
        os.path.expanduser("~/opts/pandoc/pandoc"),
    ]
    for path in candidates:
        if path and os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return ""


def soffice_path():
    candidates = [
        os.environ.get("IDEX_SOFFICE", ""),
        shutil.which("soffice") or "",
        shutil.which("libreoffice") or "",
        "/usr/bin/soffice",
    ]
    for path in candidates:
        if path and os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return ""


def _image_bytes(text):
    if not isinstance(text, str) or not text:
        return b""
    if text.startswith("data:"):
        text = text.split(",", 1)[-1]
    try:
        return base64.b64decode(text, validate=True)
    except (ValueError, TypeError):
        raise ApiError(400, "Mermaid 图片不是合法的 base64")


def replace_mermaid(text, images, directory):
    """把第 n 个 mermaid 围栏换成第 n 张图；没有图的围栏原样保留。"""
    index = 0

    def repl(match):
        nonlocal index
        current = index
        index += 1
        if current >= len(images):
            return match.group(0)
        raw = _image_bytes(images[current])
        if not raw:
            return match.group(0)
        name = "mermaid-%d.png" % (current + 1)
        (Path(directory) / name).write_bytes(raw)
        return "![Mermaid](%s)" % name

    return MERMAID_BLOCK.sub(repl, text)


def _payload(body):
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        raise ApiError(400, "没有可导出的 Markdown 内容")
    if len(text.encode("utf-8")) > MAX_TEXT:
        raise ApiError(413, "Markdown 超过 %d MB，先拆小再导出" % (MAX_TEXT // (1024 * 1024)))
    images = body.get("images")
    if images is None:
        images = []
    if not isinstance(images, list) or len(images) > MAX_IMAGES:
        raise ApiError(400, "Mermaid 图片最多 %d 张" % MAX_IMAGES)
    total = 0
    for item in images:
        raw = _image_bytes(item)
        total += len(raw)
        if len(raw) > MAX_IMAGE:
            raise ApiError(413, "单张 Mermaid 图片超过 %d MB" % (MAX_IMAGE // (1024 * 1024)))
    if total > MAX_TOTAL:
        raise ApiError(413, "Mermaid 图片合计超过 %d MB" % (MAX_TOTAL // (1024 * 1024)))
    return text, images


def _output_name(body, ext):
    raw = re.sub(r'[\\/:*?"<>|\r\n]+', "-", str(body.get("name") or "document")).strip() or "document"
    stem = NAME_EXT.sub("", raw) or "document"
    return stem[-116:] + ext


def _docx(text, images, folder):
    """Markdown + Mermaid 图片 → docx，供 Word 直接下载或再转 PDF。"""
    pandoc = pandoc_path()
    if not pandoc:
        raise ApiError(503, "没装 pandoc；导出需要 pandoc 3.x")
    markdown = replace_mermaid(text, images, folder)
    output = os.path.join(folder, "out.docx")
    command = [pandoc, "-f", "gfm", "-t", "docx", "--output", output]
    if REFERENCE_DOC.is_file():
        command.extend(["--reference-doc", str(REFERENCE_DOC)])
    try:
        result = subprocess.run(
            command,
            input=markdown.encode("utf-8"),
            cwd=folder,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=PANDOC_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        raise ApiError(504, "pandoc 超过 %d 秒没转完" % int(PANDOC_TIMEOUT))
    except OSError as exc:
        raise ApiError(503, "起不了 pandoc：%s" % exc)
    if result.returncode != 0:
        detail = result.stderr.decode("utf-8", "replace").strip()
        raise ApiError(422, (detail or "pandoc 转换失败")[-500:])
    if not os.path.isfile(output):
        raise ApiError(422, "pandoc 没有生成 docx")
    return output


def _pdf(docx, folder):
    """docx 再交给 LibreOffice；与 Word 导出同一份版式，中文字体也一致。"""
    soffice = soffice_path()
    if not soffice:
        raise ApiError(503, "没装 LibreOffice；导出 PDF 需要 soffice")
    profile = Path(folder) / "lo-profile"
    command = [
        soffice,
        "--headless",
        "--norestore",
        "--nolockcheck",
        "-env:UserInstallation=%s" % profile.as_uri(),
        "--convert-to",
        "pdf",
        "--outdir",
        folder,
        docx,
    ]
    try:
        result = subprocess.run(
            command,
            cwd=folder,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=PDF_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        raise ApiError(504, "LibreOffice 超过 %d 秒没转完" % int(PDF_TIMEOUT))
    except OSError as exc:
        raise ApiError(503, "起不了 LibreOffice：%s" % exc)
    output = os.path.join(folder, "out.pdf")
    if result.returncode != 0 or not os.path.isfile(output):
        detail = result.stderr.decode("utf-8", "replace").strip()
        raise ApiError(422, (detail or "LibreOffice 转换失败")[-500:])
    return output


def _respond(name, path):
    data = Path(path).read_bytes()
    return {
        "name": name,
        "data": base64.b64encode(data).decode("ascii"),
        "size": len(data),
    }


def export_docx(handler, method, query, body):
    handler._check_write()
    text, images = _payload(body)
    name = _output_name(body, ".docx")
    with tempfile.TemporaryDirectory(prefix="idex-docx-") as folder:
        return _respond(name, _docx(text, images, folder))


def export_pdf(handler, method, query, body):
    handler._check_write()
    text, images = _payload(body)
    name = _output_name(body, ".pdf")
    with tempfile.TemporaryDirectory(prefix="idex-pdf-") as folder:
        docx = _docx(text, images, folder)
        return _respond(name, _pdf(docx, folder))


extension = {
    "id": "markdown",
    "apiVersion": 3,
    "contributes": {
        "routes.write": {
            "markdown/docx": export_docx,
            "markdown/pdf": export_pdf,
        },
    },
}
