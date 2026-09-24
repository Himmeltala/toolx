# @Author: Himmeltala
# @Date: 2026-12-05 03:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 03:00:00
# @FilePath: \lib\exts\idex\office-ext\backend\index.py
# @Description: Office 转换扩展的后端：LibreOffice 无头转 PDF 与缓存。

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from office_converter import OFFICE_EXTS, preview_pdf

extension = {
    "id": "office",
    "apiVersion": 3,
    "contributes": {
        "preview.converters": {ext: preview_pdf for ext in sorted(OFFICE_EXTS)},
    },
}
