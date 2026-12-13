# 数据库

Dock 里的数据库连接浏览：连上后看库、表、列与分页数据。首版只接 MySQL，只读，不跑自由 SQL。

## 用法

1. 打开底部 Dock 的「数据库」，点「连接」。弹窗字段由后端适配器声明，换数据库类型不用改前端。
2. 左侧点库展开表；点表后上方切「数据 / 结构 / DDL」。数据页底部可改每页条数，并提供首页 / 上一页 / 下一页 / 末页。
3. 需要换库时点「切换连接」；「断开」清空当前浏览。

弹窗里勾「记住连接与密码」后，配置存本机浏览器 `localStorage` 的 `idex.database.profiles`，不设条数上限；同类型且除密码外字段相同算同一条。刷新页面自动重连最近一条。不勾不保存密码。

## 设置

- 默认每页行数：10–200，默认 50；连接弹窗与数据页可临时改

连接信息由 Dock 弹窗管理，不进设置。密码以明文保存在浏览器 `localStorage`，只连可信数据库。

## 只读与权限

- 后端只执行元数据查询与 `SELECT ... LIMIT/OFFSET`，不接收自由 SQL。
- 接口走 `routes.write`，只允许本机或启动时带 `--allow-write` 的实例。
- 声明权限 `network`：从后端连接数据库。

## 结构

```
backend/
  index.py              路由：adapters（GET）/ connect / databases / tables / columns / count / ddl / rows
  adapters/
    base.py             适配器契约、连接字段声明与分页上限
    mysql.py            MySQL 实现
  vendor/pymysql/       Python 驱动，随插件分发（MIT）
src/
  index.js              dock.views 与设置
  DatabaseView.vue      连接表单、库表树、列与数据（Vuetify 组件）
```

新增数据库：在 `adapters/` 加实现（`fields` / `title_keys` 与方法），在 `adapters/__init__.py` 注册；前端表单和历史标题自动按元数据生成，不用改 `DatabaseView.vue`。后续增加自由查询时，应另开受限查询适配层，不要把 SQL 直接透传给现有浏览接口。
