# @Author: Himmeltala
# @Date: 2026-12-21 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-21 00:00:00
# @FilePath: \lib\exts\idex\left-dock-layout-ext\backend\index.py
# @Description: 左侧面板布局插件的后端：登记界面布局候选。

extension = {
    "id": "left-dock-layout",
    "apiVersion": 3,
    "contributes": {"settings.choices": {"ui.layout": [("left-dock", "左侧面板")]}},
}
