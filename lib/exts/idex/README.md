# idex 扩展

idex 的扩展目录。每个 `<名称>-ext/` 是一个插件，构建期自动收编，运行时按本机安装状态启停。

## 目录结构

```
lib/exts/idex/
  extension-api.d.ts     扩展接口类型说明
  _template/             新扩展骨架，复制改名后使用
  <名称>-ext/
    package.json         名称、版本、说明（版本与说明只写这里）
    README.md            插件文档，扩展面板「文档」按钮展示
    src/index.js         默认导出扩展对象
    backend/index.py     可选：后端贡献点
    tests/               可选：这一插件自己的回归
    node_modules/        本插件自己的依赖，不入库
```

## 新建扩展

1. 复制 `_template/` 为 `<名称>-ext/`。
2. 改 `package.json` 的 `name`、`version`、`description`。
3. 改 `src/index.js` 的 `id`、`name` 与贡献点。
4. 写 `README.md`：做什么、怎么用、设置项、需要的权限。
5. 在扩展目录里 `npm install` 装自己的依赖。

校验：`id` 全局唯一；`README.md` 必须存在；`apiVersion` 必须等于 3；`package.json` 必须有 `version`。不合格的插件会被跳过，并记进扩展面板。

## 契约与文档

- 字段、贡献点与后端接口：`extension-api.d.ts` 与 `_template/src/index.js`。
- 运行机制、插件标准、界面插槽、设置与通信：`idex/docs/扩展系统.md`。
- 近期插件与候选：`idex/docs/插件路线图.md`。
