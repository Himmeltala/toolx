#!/usr/bin/env python3
# @Author: Himmeltala
# @Date: 2026-12-06 01:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-22 23:14:17
# @FilePath: \idex\tests\test_settings_schema.py
# @Description: 设置登记表：候选由函数给出的枚举项也要能校验保存值。

import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src" / "idex" / "web"))

from settings_schema import SETTINGS, SETTINGS_BY_KEY, Setting, clean_value


class SettingsSchemaTest(unittest.TestCase):
    def test_system_groups_use_matching_key_namespaces(self):
        groups = {}
        for row in SETTINGS:
            groups.setdefault(row.group, set()).add(row.key.split(".")[0])
        self.assertEqual(list(groups), ["界面", "编辑器", "终端", "顶栏", "资源管理器", "圆盘", "快捷键"])
        self.assertEqual(groups["界面"], {"ui"})
        self.assertEqual(groups["编辑器"], {"editor"})
        self.assertEqual(groups["终端"], {"terminal"})
        self.assertEqual(groups["顶栏"], {"header"})
        self.assertEqual(groups["资源管理器"], {"explorer"})
        self.assertEqual(groups["圆盘"], {"wheel"})
        self.assertEqual(groups["快捷键"], {"shortcuts"})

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

    def test_wheel_settings_are_registered(self):
        slots = SETTINGS_BY_KEY["wheel.slots"]
        self.assertEqual(slots.type, "int")
        self.assertEqual(slots.default, 8)
        self.assertEqual((slots.minimum, slots.maximum), (6, 10))
        self.assertEqual(slots.group, "圆盘")
        self.assertEqual(clean_value(slots, 20), 10)
        self.assertEqual(clean_value(slots, 2), 6)
        row = SETTINGS_BY_KEY["wheel.items"]
        self.assertEqual(row.type, "json")
        self.assertEqual(row.default, [])
        self.assertEqual(row.group, "圆盘")
        self.assertEqual(row.renderer, "wheel")
        self.assertEqual(
            clean_value(row, [" view:terminal ", "view:terminal", "", "x" * 81, "action:quickOpen"]),
            ["view:terminal", "action:quickOpen"],
        )

    def test_view_settings_are_registered(self):
        expected = {
            "explorer.view.preview_max_kb": 512,
            "explorer.view.diff_max_kb": 2048,
            "explorer.view.wide_line": 2000,
        }
        for key, default in expected.items():
            row = SETTINGS_BY_KEY[key]
            self.assertEqual(row.type, "int")
            self.assertEqual(row.default, default)
            self.assertEqual(row.group, "资源管理器")
            self.assertEqual(row.section, "查看限制")

    def test_watch_settings_are_registered(self):
        expected = {
            "explorer.watch.enabled": ("bool", True),
            "explorer.watch.interval": ("int", 1000),
            "explorer.watch.max_interval": ("int", 5000),
            "explorer.watch.ignore": ("dir_list", ["node_modules", "__pycache__", "dist", "build", "target"]),
            "explorer.watch.max_entries": ("int", 20000),
            "explorer.watch.max_dirs": ("int", 2000),
        }
        for key, (kind, default) in expected.items():
            row = SETTINGS_BY_KEY[key]
            self.assertEqual(row.type, kind)
            self.assertEqual(row.default, default)
            self.assertEqual(row.group, "资源管理器")
            self.assertEqual(row.section, "文件变动")


if __name__ == "__main__":
    unittest.main()
