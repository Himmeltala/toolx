#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-13 02:10:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 01:54:09
# @FilePath: \idex\tests\test_markdown_docx.py
# @Description: Markdown 导出后端：Mermaid 围栏与图片按顺序对应，缺图保留源码。

import base64
import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
WEB = HERE.parent / "src" / "idex" / "web"
BACKEND = REPO / "lib" / "exts" / "idex" / "markdown-ext" / "backend" / "index.py"
sys.path.insert(0, str(WEB))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))

spec = importlib.util.spec_from_file_location("markdown_docx_backend", BACKEND)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n").decode("ascii")


class MarkdownDocxTest(unittest.TestCase):
    def test_replaces_mermaid_blocks_in_order(self):
        text = (
            "开头\n\n```mermaid\ngraph TD\nA-->B\n```\n\n"
            "中间\n\n```mermaid\nsequenceDiagram\nA->>B: hi\n```\n结束\n"
        )
        with tempfile.TemporaryDirectory() as folder:
            out = module.replace_mermaid(text, [PNG, PNG], folder)
            self.assertIn("![Mermaid](mermaid-1.png)", out)
            self.assertIn("![Mermaid](mermaid-2.png)", out)
            self.assertNotIn("```mermaid", out)
            self.assertTrue((Path(folder) / "mermaid-1.png").is_file())
            self.assertTrue((Path(folder) / "mermaid-2.png").is_file())

    def test_missing_image_keeps_source(self):
        text = "```mermaid\ngraph TD\nA-->B\n```\n\n```mermaid\ngraph TD\nC-->D\n```\n"
        with tempfile.TemporaryDirectory() as folder:
            out = module.replace_mermaid(text, [None, PNG], folder)
            self.assertIn("```mermaid\ngraph TD\nA-->B\n```", out)
            self.assertIn("![Mermaid](mermaid-2.png)", out)

    def test_bad_base64_is_rejected(self):
        with self.assertRaises(module.ApiError):
            module.replace_mermaid("```mermaid\nx\n```", ["%%%"], tempfile.gettempdir())

    @unittest.skipUnless(module.pandoc_path() and module.soffice_path(), "需要 pandoc 与 LibreOffice")
    def test_exports_pdf(self):
        class Handler:
            def _check_write(self):
                pass

        out = module.export_pdf(Handler(), "POST", {}, {"text": "# 标题\n\n正文\n", "name": "示例.md"})
        self.assertEqual(out["name"], "示例.pdf")
        self.assertTrue(base64.b64decode(out["data"]).startswith(b"%PDF"))


if __name__ == "__main__":
    unittest.main()
