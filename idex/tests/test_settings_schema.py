#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-06 01:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-06 01:00:00
# @FilePath: \idex\tests\test_settings_schema.py
# @Description: 设置登记表：候选由函数给出的枚举项也要能校验保存值。

import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src" / "idex" / "web"))

from settings_schema import SETTINGS_BY_KEY, Setting, clean_value


class SettingsSchemaTest(unittest.TestCase):
    def test_enum_choices_can_be_callable(self):
        setting = Setting(
            key="demo",
            type="enum",
            default="a",
            label="演示",
            choices=lambda: (("a", "甲"), ("b", "乙")),
        )
        self.assertEqual(clean_value(setting, "b"), "b")
        self.assertEqual(clean_value(setting, "不认识"), "a")
        self.assertEqual(clean_value(setting, None), "a")

    def test_icon_theme_setting_is_registered(self):
        row = SETTINGS_BY_KEY["ui.icon_theme"]
        self.assertEqual(row.type, "enum")
        self.assertEqual(row.default, "icons")
        self.assertTrue(callable(row.choices))

    def test_app_theme_setting_is_registered(self):
        row = SETTINGS_BY_KEY["ui.theme"]
        self.assertEqual(row.type, "enum")
        self.assertEqual(row.default, "idex")
        self.assertTrue(callable(row.choices))
        self.assertNotIn("editor.theme", SETTINGS_BY_KEY)

    def test_app_layout_setting_is_registered(self):
        row = SETTINGS_BY_KEY["ui.layout"]
        self.assertEqual(row.type, "enum")
        self.assertEqual(row.default, "default")
        self.assertTrue(callable(row.choices))
        self.assertEqual(clean_value(row, "default"), "default")
        self.assertEqual(clean_value(row, "不存在"), "default")

    def test_view_settings_are_registered(self):
        expected = {
            "view.preview_max_kb": 512,
            "view.diff_max_kb": 2048,
            "view.wide_line": 2000,
        }
        for key, default in expected.items():
            row = SETTINGS_BY_KEY[key]
            self.assertEqual(row.type, "int")
            self.assertEqual(row.default, default)
            self.assertEqual(row.group, "查看限制")

    def test_watch_settings_are_registered(self):
        expected = {
            "watch.enabled": ("bool", True),
            "watch.interval": ("int", 1000),
            "watch.max_interval": ("int", 5000),
            "watch.ignore": ("dir_list", ["node_modules", "__pycache__", "dist", "build", "target"]),
            "watch.max_entries": ("int", 20000),
            "watch.max_dirs": ("int", 2000),
        }
        for key, (kind, default) in expected.items():
            row = SETTINGS_BY_KEY[key]
            self.assertEqual(row.type, kind)
            self.assertEqual(row.default, default)
            self.assertEqual(row.group, "资源管理器")


if __name__ == "__main__":
    unittest.main()
