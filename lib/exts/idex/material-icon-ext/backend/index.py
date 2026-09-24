# @Author: Himmeltala
# @Date: 2026-12-06 00:40:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-06 00:40:00
# @FilePath: \lib\exts\idex\material-icon-ext\backend\index.py
# @Description: 把 Material 图标主题登记成「文件图标主题」设置的一个候选。

extension = {
    "id": "material",
    "apiVersion": 3,
    "contributes": {"settings.choices": {"ui.icon_theme": [("material", "Material Icon Theme")]}},
}
