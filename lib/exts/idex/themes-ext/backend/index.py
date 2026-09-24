# @Author: Himmeltala
# @Date: 2026-12-05 04:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 04:00:00
# @FilePath: \lib\exts\idex\themes-ext\backend\index.py
# @Description: 编辑器配色扩展的后端：把主题 id 与显示名交给设置登记表。

THEMES = (
    ("github-light", "GitHub Light"),
    ("github-dark", "GitHub Dark"),
    ("one-dark", "One Dark"),
    ("dracula", "Dracula"),
)

extension = {
    "id": "themes",
    "apiVersion": 3,
    "contributes": {"settings.choices": {"editor.theme": THEMES}},
}
