# @Author: Himmeltala
# @Date: 2026-12-13 20:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:46:00
# @FilePath: \lib\exts\idex\database-ext\backend\adapters\mysql.py
# @Description: MySQL 适配器：只读浏览库、表、列与分页数据，查询由元数据拼出。

import datetime
import decimal

import pymysql

from .base import DatabaseAdapter, DatabaseError


def _quote(name):
    """标识符用反引号包起来；名字来自信息库或界面，仍按标识符转义。"""
    text = str(name or "")
    if not text or "\x00" in text:
        raise DatabaseError("非法的表名或库名")
    return "`%s`" % text.replace("`", "``")


def _text(config, key, default=""):
    value = config.get(key, default)
    return str(value if value is not None else default).strip()


def _jsonable(value):
    """驱动返回值转成 JSON：时间与小数转文本，二进制只给长度提示。"""
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, decimal.Decimal):
        return str(value)
    if isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
        return value.isoformat(sep=" ") if isinstance(value, datetime.datetime) else value.isoformat()
    if isinstance(value, (bytes, bytearray)):
        return "[binary %d bytes]" % len(value)
    return str(value)


class MySQLAdapter(DatabaseAdapter):
    kind = "mysql"
    title = "MySQL"
    fields = (
        {"key": "host", "label": "主机", "type": "string", "default": "127.0.0.1", "required": True},
        {"key": "port", "label": "端口", "type": "int", "default": 3306, "minimum": 1, "maximum": 65535},
        {"key": "user", "label": "用户名", "type": "string", "default": "root", "required": True},
        {"key": "password", "label": "密码", "type": "string", "default": "", "secret": True},
        {"key": "database", "label": "默认库", "type": "string", "default": ""},
        {"key": "charset", "label": "字符集", "type": "string", "default": "utf8mb4"},
    )
    title_keys = ("user", "host", "port", "database")

    def _connect(self, config, database=None):
        host = _text(config, "host", "127.0.0.1")
        user = _text(config, "user")
        if not host or not user:
            raise DatabaseError("要填主机和用户名")
        try:
            port = int(config.get("port") or 3306)
        except (TypeError, ValueError):
            raise DatabaseError("端口要是数字")
        if not 1 <= port <= 65535:
            raise DatabaseError("端口超出范围")
        target = database if database is not None else (_text(config, "database") or None)
        try:
            return pymysql.connect(
                host=host,
                port=port,
                user=user,
                password=config.get("password") or "",
                database=target,
                charset=_text(config, "charset", "utf8mb4") or "utf8mb4",
                connect_timeout=5,
                read_timeout=15,
                write_timeout=15,
                autocommit=True,
            )
        except pymysql.MySQLError as exc:
            raise DatabaseError("连接失败：%s" % exc, 502)

    def _query(self, config, sql, args=None, database=None):
        conn = self._connect(config, database)
        try:
            with conn.cursor() as cursor:
                cursor.execute(sql, args or ())
                return cursor.description, cursor.fetchall()
        except pymysql.MySQLError as exc:
            raise DatabaseError("查询失败：%s" % exc, 502)
        finally:
            conn.close()

    def test(self, config):
        _, rows = self._query(config, "SELECT VERSION()")
        version = rows[0][0] if rows else ""
        return {"kind": self.kind, "title": self.title, "version": str(version)}

    def databases(self, config):
        # 填了默认库就只浏览这个库；留空才列出实例全部库。
        default = _text(config, "database")
        if default:
            return [default]
        _, rows = self._query(config, "SHOW DATABASES")
        return sorted(str(row[0]) for row in rows)

    def tables(self, config, database):
        sql = (
            "SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES "
            "WHERE TABLE_SCHEMA = %s ORDER BY TABLE_NAME"
        )
        _, rows = self._query(config, sql, (database,))
        return [
            {"name": str(row[0]), "type": "view" if "VIEW" in str(row[1]).upper() else "table"}
            for row in rows
        ]

    def columns(self, config, database, table):
        sql = (
            "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, COLUMN_DEFAULT, EXTRA "
            "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s "
            "ORDER BY ORDINAL_POSITION"
        )
        _, rows = self._query(config, sql, (database, table))
        return [
            {
                "name": str(row[0]),
                "type": str(row[1]),
                "nullable": str(row[2]).upper() == "YES",
                "key": str(row[3] or ""),
                "default": None if row[4] is None else str(row[4]),
                "extra": str(row[5] or ""),
            }
            for row in rows
        ]

    def count(self, config, database, table):
        _, rows = self._query(
            config,
            "SELECT COUNT(*) FROM %s.%s" % (_quote(database), _quote(table)),
            database=database,
        )
        return int(rows[0][0]) if rows else 0

    def ddl(self, config, database, table):
        _, rows = self._query(
            config,
            "SHOW CREATE TABLE %s.%s" % (_quote(database), _quote(table)),
        )
        if not rows:
            raise DatabaseError("读不到建表语句", 404)
        return str(rows[0][1])

    def rows(self, config, database, table, limit, offset):
        # 多取一条判断还有没有下一页，返回时去掉。
        sql = "SELECT * FROM %s.%s LIMIT %%s OFFSET %%s" % (_quote(database), _quote(table))
        description, rows = self._query(config, sql, (limit + 1, offset), database=database)
        columns = [item[0] for item in (description or [])]
        has_more = len(rows) > limit
        data = [[_jsonable(value) for value in row] for row in rows[:limit]]
        return {"columns": columns, "rows": data, "hasMore": has_more}
