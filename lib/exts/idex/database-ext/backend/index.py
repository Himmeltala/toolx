# @Author: Himmeltala
# @Date: 2026-12-13 20:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:46:00
# @FilePath: \lib\exts\idex\database-ext\backend\index.py
# @Description: 数据库浏览后端：按适配器连接只读浏览库表列与分页数据。

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# 驱动随插件分发；插件自己的适配器也在 backend 下。
sys.path.insert(0, str(HERE / "vendor"))
sys.path.insert(0, str(HERE))

from web import ApiError

from adapters import DatabaseError, adapter_for, describe_adapters
from adapters.base import offset_of, page_of


def _config(body):
    config = body.get("config")
    if not isinstance(config, dict):
        raise ApiError(400, "缺少连接配置")
    return config


def _text(body, key):
    value = body.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ApiError(400, "缺少 %s" % key)
    return value.strip()


def _run(handler, body, action):
    """写路由统一入口：本机或 allow-write 才能用，适配器错误映射成 HTTP。"""
    handler._check_write()
    config = _config(body)
    adapter = adapter_for(config.get("kind"))
    try:
        return action(adapter, config)
    except DatabaseError as exc:
        raise ApiError(exc.status, exc.message)


def adapters(handler, method, query, body):
    """GET：列出已注册的数据库类型与连接字段，前端据此生成表单。"""
    return {"adapters": describe_adapters()}


def connect(handler, method, query, body):
    return _run(handler, body, lambda adapter, config: adapter.test(config))


def databases(handler, method, query, body):
    return _run(handler, body, lambda adapter, config: {"databases": adapter.databases(config)})


def tables(handler, method, query, body):
    database = _text(body, "database")

    def action(adapter, config):
        return {"tables": adapter.tables(config, database)}

    return _run(handler, body, action)


def columns(handler, method, query, body):
    database = _text(body, "database")
    table = _text(body, "table")

    def action(adapter, config):
        return {"columns": adapter.columns(config, database, table)}

    return _run(handler, body, action)


def count(handler, method, query, body):
    database = _text(body, "database")
    table = _text(body, "table")

    def action(adapter, config):
        return {"total": adapter.count(config, database, table)}

    return _run(handler, body, action)


def ddl(handler, method, query, body):
    database = _text(body, "database")
    table = _text(body, "table")

    def action(adapter, config):
        return {"ddl": adapter.ddl(config, database, table)}

    return _run(handler, body, action)


def rows(handler, method, query, body):
    database = _text(body, "database")
    table = _text(body, "table")
    limit = page_of(body.get("limit"))
    offset = offset_of(body.get("offset"))

    def action(adapter, config):
        return adapter.rows(config, database, table, limit, offset)

    return _run(handler, body, action)


extension = {
    "id": "database",
    "apiVersion": 3,
    "contributes": {
        "routes.read": {
            "database/adapters": adapters,
        },
        "routes.write": {
            "database/connect": connect,
            "database/databases": databases,
            "database/tables": tables,
            "database/columns": columns,
            "database/count": count,
            "database/ddl": ddl,
            "database/rows": rows,
        },
    },
}
