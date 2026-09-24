# 文件图标

资源管理器的文件与目录图标：按整个文件名、扩展名或目录状态映射 MDI 图标与颜色。

这是内置主题；设置「文件图标主题」还可以选 Material Icon Theme 或 vscode-icons。主题之间互斥，只有选中的那套生效。

## 贡献点

`ui.fileIcons`：每项是 `{ names, extensions, folders, default, resolve }`。

- `names`：按完整文件名匹配，优先于扩展名；目录同名时也先查这里。
- `extensions`：扩展名到 `{ icon, color }` 的映射，`color` 可留空。
- `folders`：目录图标，`open` / `closed` 是通用样子，`names` 按目录名特判（如 `tests`、`node_modules`），命中优先；每项可固定一个图标，也可分 `open` / `closed`。不写就回落内置文件夹图标。
- `default`：都没匹配时用。
- `resolve(name, state)`：要给目录分展开状态之外的逻辑时用，`state` 是 `{ dir, open }`；返空时回落到上面几张表。

多个扩展同时提供时后注册的覆盖同名项；都没给时回落到共享库的图标表。

## 权限

无。
