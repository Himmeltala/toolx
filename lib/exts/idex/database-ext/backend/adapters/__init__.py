# @Author: Himmeltala
# @Date: 2026-12-13 20:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:46:00
# @FilePath: \lib\exts\idex\database-ext\backend\adapters\__init__.py
# @Description: 数据库适配器注册表：新增数据库只加实现与注册项，路由不改。

from .base import DatabaseError
from .mysql import MySQLAdapter

ADAPTERS = {
    MySQLAdapter.kind: MySQLAdapter(),
}


def adapter_for(kind):
    adapter = ADAPTERS.get(str(kind or "").strip().lower())
    if adapter is None:
        raise DatabaseError("暂不支持这种数据库：%s" % (kind or "未指定"))
    return adapter


def describe_adapters():
    return [adapter.describe() for _, adapter in sorted(ADAPTERS.items())]
