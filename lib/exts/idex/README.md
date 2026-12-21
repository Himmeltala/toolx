# idex 插件

idex 的插件目录。每个 `<名称>-ext/` 是一个插件，构建期自动收编，运行时按本机安装状态启停。

## 目录结构

```
lib/exts/idex/
  extension-api.d.ts     插件接口类型说明
  _template/             新插件骨架，复制改名后使用
  <名称>-ext/
    package.json         名称、版本、说明（版本与说明只写这里）
    README.md            插件文档，插件面板「文档」按钮展示
    src/index.js         默认导出插件对象
    backend/index.py     可选：后端贡献点
    tests/               可选：这一插件自己的回归
    node_modules/        本插件自己的依赖，不入库
```

## 新建插件

1. 复制 `_template/` 为 `<名称>-ext/`。
2. 改 `package.json` 的 `name`、`version`、`description`。
3. 改 `src/index.js` 的 `id`、`name` 与贡献点。
4. 写 `README.md`：做什么、怎么用、设置项、需要的权限。
5. 在插件目录里 `npm install` 装自己的依赖。
6. 布局插件用前端贡献点 `ui.layouts` 接管整套界面排布，组件拿宿主积木 `blocks` 并按需摆放；后端贡献 `settings.choices` 的 `ui.layout` 候选，用户在设置里切换。
7. 只用宿主提供的贡献点、`services`、Vue/Vuetify 运行环境，以及 `@toolx/web-shared` 的公共组件与工具；不要引 `idex/src`、`idex/web/src` 这类宿主私有实现。依赖写 `package.json`，用包名引用。
8. 后端可引 `lib/py-shared` 的公共运行时（`web`、`pathutil`、`fileio`、`kvstore`、`netutil`），不能引宿主内部 `services/*` 与 `idex/src`；清单见 `idex/docs/插件系统.md`「后端共享运行时」。

校验：`id` 全局唯一；`README.md` 必须存在；`apiVersion` 必须等于 3；`package.json` 必须有 `version`。不合格的插件会被跳过，并记进插件面板。

## 契约与文档

- 字段、贡献点与后端接口：`extension-api.d.ts` 与 `_template/src/index.js`。
- 运行机制、插件标准、界面插槽、设置与通信：`idex/docs/插件系统.md`。
