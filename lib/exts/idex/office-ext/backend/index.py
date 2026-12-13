# @Author: Himmeltala
# @Date: 2026-12-05 03:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 19:42:00
# @FilePath: \lib\exts\idex\office-ext\backend\index.py
# @Description: Office 转换插件的后端：LibreOffice 无头转 PDF 与缓存。

import base64
import sys
from pathlib import Path

from web import ApiError

sys.path.insert(0, str(Path(__file__).resolve().parent))
from office_converter import OFFICE_EXTS, preview_pdf, sheet_csv


def export_sheet_csv(handler, method, query, body):
    """GET 路由：按工作区与相对路径转第一张表；路径校验在 sheet_csv 里。"""
    ws_id = (query.get("ws") or [""])[0]
    ws = handler.store.find(ws_id) if ws_id else None
    if ws is None:
        raise ApiError(404, "没有这个工作区：%s" % ws_id)
    name, data = sheet_csv(ws["root"], (query.get("path") or [""])[0])
    return {
        "name": name,
        "data": base64.b64encode(data).decode("ascii"),
        "size": len(data),
    }


extension = {
    "id": "office",
    "apiVersion": 3,
    "contributes": {
        "preview.converters": {ext: preview_pdf for ext in sorted(OFFICE_EXTS)},
        "routes.read": {"office/sheet-csv": export_sheet_csv},
    },
}
