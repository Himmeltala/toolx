# @Author: Himmeltala
# @Date: 2026-12-05 04:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 04:00:00
# @FilePath: \lib\exts\idex\themes-ext\backend\index.py
# @Description: 主题与配色插件的后端：把界面主题与代码配色候选交给设置登记表。

THEMES = (
    ("github-light", "GitHub Light"),
    ("github-dark", "GitHub Dark"),
    ("one-light", "One Light"),
    ("one-dark", "One Dark"),
    ("dracula", "Dracula"),
)

APP_THEMES = (
    ("github", "GitHub"),
    ("one", "One"),
)

extension = {
    "id": "themes",
    "apiVersion": 3,
    "contributes": {"settings.choices": {"editor.theme": THEMES, "ui.theme": APP_THEMES}},
}
