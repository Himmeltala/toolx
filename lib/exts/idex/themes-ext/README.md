# 主题与配色

给 idex 提供两套整套界面主题：GitHub、One；每套都有白昼与黑夜配色。
同时提供编辑器配色：GitHub Light、GitHub Dark、One Light、One Dark、Dracula。

## 用法

设置 → 编辑器 → 外观 → 界面主题：选整套主题，白昼/黑夜按主题里的对应变体切换。
设置 → 编辑器 → 外观 → 代码配色：单独选编辑器配色；保持「跟随界面」时，使用当前主题变体指定的代码配色。

## 贡献点

- 前端 `ui.themes`：每项是 `{ id, title, light, dark }`，每个变体给 `colors`、`editor`，可再给 `variables`、`vars`、`css`。
- 前端 `editor.themes`：每项是 `{ id, title, palette, build, highlight }`。
- 后端 `settings.choices`：登记 `ui.theme` 与 `editor.theme` 下拉候选。

界面主题颜色字段同 Vuetify 语义色，并扩展 `ready`/`failed`/`modified`/`added`/`deleted`/`unversioned`。
代码调色板字段：`dark`、`bg`、`fg`、`gutterBg`、`gutterFg`、`border`、`selection`、`activeLine`、`activeGutter`、`keyword`、`string`、`number`、`comment`、`function`、`variable`、`type`、`operator`、`link`、`heading`、`invalid`。

## 权限

无。
