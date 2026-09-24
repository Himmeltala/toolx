# idex 扩展

放在 `lib/exts/idex/<名称>-ext/`，构建时自动收编，不用改 idex 代码。

```
<名称>-ext/
  package.json        名称、版本、说明（版本只写这里）
  README.md           这份文档，扩展面板「文档」展示
  src/index.js        默认导出扩展对象
  backend/index.py    可选：后端贡献点
  tests/              可选：这一插件自己的回归
  node_modules/       本扩展自己的依赖
```

复制 `_template/` 为 `<名称>-ext/`，改 `package.json` 的 name/version/description，再改 `src/index.js` 的 `id`、`name` 与贡献点。

这份 README 就是扩展面板「文档」里展示的内容，写清楚做什么、怎么用、有哪些设置。

约定：

- `id` 全局唯一；重复的会在扩展面板报错并跳过。
- 缺 `README.md` 会列进扩展面板的问题列表。
- `apiVersion` 必须写当前宿主接口版本 3；缺省或不同版本不加载。
- 贡献点见 `extension-api.d.ts` 与 `lib/exts/idex/_template/src/index.js`。
- 安装状态只记在本机；代码随构建提供。
