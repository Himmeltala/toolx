# @Author: Himmeltala
# @Date: 2026-12-16 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-16 00:00:00
# @FilePath: \lib\exts\idex\one-theme-ext\backend\index.py
# @Description: One 主题插件的后端：把界面主题候选交给设置登记表。

extension = {
    "id": "one-theme",
    "apiVersion": 3,
    "contributes": {"settings.choices": {"ui.theme": [("one", "One")]}},
}
