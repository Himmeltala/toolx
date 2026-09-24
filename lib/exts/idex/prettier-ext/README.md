# Prettier 格式化

用 Prettier 格式化 idex 编辑器里的文档。工作区有 Prettier 配置时由它接管；没有配置时仍走语言服务器。

## 什么时候生效

- 右键编辑器 → 「格式化文档」，或编辑器格式化快捷键。
- 保存文件时按「保存时格式化」先排一遍，默认开；关掉就只在手动触发时格式化。
- 从当前文件所在目录逐级向上找配置：`.prettierrc`、`.prettierrc.json`、`.prettierrc.yaml`、`.prettierrc.yml`、`package.json` 的 `prettier` 字段。
- 默认只有找到配置才接管；可以在设置里关掉「有配置文件才启用」。
- `.prettierrc.js` / `prettier.config.js` 这类 JS 配置浏览器不执行，改回语言服务器。

## 优先级

工作区配置文件 > 本扩展设置 > Prettier 默认值。

## 支持的扩展名

`js` `jsx` `mjs` `cjs` `ts` `tsx` `mts` `cts` `json` `jsonc` `json5` `css` `scss` `less` `md` `markdown` `yaml` `yml` `html` `htm` `vue`

## 设置

设置弹窗 → 「扩展」→「Prettier」。值存在本机服务端，改完立即生效。

| 设置 | 默认 | 对应 Prettier 选项 |
| --- | --- | --- |
| 有配置文件才启用 | 开 | — |
| 保存时格式化 | 开 | — |
| 语句末尾加分号 | 开 | `semi` |
| 优先用单引号 | 关 | `singleQuote` |
| 每行宽度 | 80 | `printWidth` |
| 缩进宽度 | 2 | `tabWidth` |
| 缩进用制表符 | 关 | `useTabs` |
| 尾随逗号 | 全部 | `trailingComma` |
| 对象花括号内留空格 | 开 | `bracketSpacing` |
| 箭头函数单参数括号 | 总是带括号 | `arrowParens` |
| 换行符 | LF | `endOfLine` |

## 权限

- `files`：读工作区的 Prettier 配置文件。

## 实现说明

- Prettier 本体与解析插件按需加载，不占首屏。
- 配置按工作区目录缓存 30 秒。
- 格式化结果是整篇文本，失败时原样报错，不回退语言服务器。
