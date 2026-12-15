# Tokyo Night 主题

给 idex 提供 Tokyo Night 整套界面主题：白昼用 Day，黑夜用 Night，并同时接管编辑器配色：编辑器底色、语法高亮与代码地图高亮都随主题变体切换。

## 用法

设置 → 编辑器 → 外观 → 界面主题：选择 Tokyo Night，白昼（Day）/黑夜（Night）按主题里的对应变体切换。

## 贡献点

- 前端 `ui.themes`：只贡献一项 `{ id: "tokyo-night", title: "Tokyo Night", light, dark }`，每个变体给 `colors`、`editor`，可再给 `variables`、`vars`、`css`。`editor` 是 `{ build, highlight }`：`build()` 返回 CodeMirror 扩展数组（主题、语法高亮等），`highlight` 供代码地图复用；省略时编辑器跟随界面色变量。
- 后端 `settings.choices`：登记 `ui.theme` 下拉候选 `tokyo-night`。

界面主题颜色字段同 Vuetify 语义色，并扩展 `ready`/`failed`/`modified`/`added`/`deleted`/`unversioned`。
代码调色板字段：`dark`、`bg`、`fg`、`gutterBg`、`gutterFg`、`border`、`selection`、`activeLine`、`activeGutter`、`keyword`、`string`、`number`、`comment`、`function`、`type`、`operator`、`link`、`heading`、`invalid`。

## 权限

无。
