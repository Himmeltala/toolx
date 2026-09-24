# SQL / XML 格式化

给编辑器补两档格式化：SQL 与 XML。走 `editor.formatters` 贡献点，排在 Prettier 与语言服务器之前。

## 用法

资源管理器里打开 `.sql`、`.xml` 等文件，右键选「格式化文档」：

- SQL：`.sql`、`.ddl`、`.dml`
- XML：`.xml`、`.xsd`、`.xsl`、`.xslt`、`.wsdl`、`.svg`

格式化失败会把原因发到界面提示，不改文件内容。

## 设置

设置弹窗 →「扩展」→「格式化」：

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| SQL 方言 | 通用 SQL | 可选 MySQL、PostgreSQL、SQLite、Oracle PL/SQL、BigQuery、Hive、Spark、Snowflake、DB2 等 |
| 关键字大小写 | 大写 | 大写 / 小写 / 保持原样 |
| 缩进宽度 | 2 | SQL 与 XML 共用，1–8 |
| XML 折叠纯文本内容 | 开 | 单文本子节点的元素排成一行 |

## 实现说明

- `sql-formatter` 与 `xml-formatter` 只在真正格式化时才加载。
- XML 解析失败直接报错，不返回半成品。
