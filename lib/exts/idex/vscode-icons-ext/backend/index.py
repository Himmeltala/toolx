# @Author: Himmeltala
# @Date: 2026-12-06 00:40:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-06 00:40:00
# @FilePath: \lib\exts\idex\vscode-icons-ext\backend\index.py
# @Description: 把 vscode-icons 图标主题登记成「文件图标主题」设置的一个候选。

extension = {
    "id": "vscode-icons",
    "apiVersion": 3,
    "contributes": {"settings.choices": {"ui.icon_theme": [("vscode-icons", "vscode-icons")]}},
}
