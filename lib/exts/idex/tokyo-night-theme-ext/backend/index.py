# @Author: Himmeltala
# @Date: 2026-12-16 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-16 00:00:00
# @FilePath: \lib\exts\idex\tokyo-night-theme-ext\backend\index.py
# @Description: Tokyo Night 主题插件的后端：把界面主题候选交给设置登记表。

extension = {
    "id": "tokyo-night-theme",
    "apiVersion": 3,
    "contributes": {"settings.choices": {"ui.theme": [("tokyo-night", "Tokyo Night")]}},
}
