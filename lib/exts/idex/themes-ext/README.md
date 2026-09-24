# 编辑器配色

给 idex 编辑器提供四套配色：GitHub Light、GitHub Dark、One Dark、Dracula。

## 用法

设置 → 编辑器 → 代码配色。选中即预览，保存后沿用。

「跟随界面」与渲染逻辑由 idex 提供，本扩展只给调色板。

## 贡献点

- 前端 `editor.themes`：每项是 `{ id, title, palette }`。
- 后端 `settings.choices`：把四套配色的 id 与名称加到「代码配色」下拉。

调色板字段：`dark`、`bg`、`fg`、`gutterBg`、`gutterFg`、`border`、`selection`、`activeLine`、`activeGutter`、`keyword`、`string`、`number`、`comment`、`function`、`variable`、`type`、`operator`、`link`、`heading`、`invalid`。

## 权限

无。
