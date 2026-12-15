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


if __name__ == "__main__":
    unittest.main()
