# @Author: Himmeltala
# @Date: 2026-12-13 20:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:46:00
# @FilePath: \lib\exts\idex\database-ext\tests\test_adapters.py
# @Description: 数据库适配器：注册表、分页上限与连接配置校验。

import datetime
import sys
import unittest
from pathlib import Path
from unittest import mock

BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path[:0] = [str(BACKEND), str(BACKEND / "vendor")]

from adapters import DatabaseError, adapter_for, describe_adapters
from adapters.base import offset_of, page_of
from adapters.mysql import MySQLAdapter


class AdapterTest(unittest.TestCase):

    def test_registry(self):
        self.assertEqual(adapter_for("mysql").kind, "mysql")
        with self.assertRaises(DatabaseError):
            adapter_for("xugu")

    def test_adapter_metadata_drives_the_form(self):
        adapters = describe_adapters()
        self.assertEqual([item["kind"] for item in adapters], ["mysql"])
        mysql = adapters[0]
        self.assertIn("host", [field["key"] for field in mysql["fields"]])
        self.assertEqual(mysql["titleKeys"], ["user", "host", "port", "database"])

    def test_page_and_offset_are_clamped(self):
        self.assertEqual(page_of("999"), 200)
        self.assertEqual(page_of("bad"), 50)
        self.assertEqual(page_of("0"), 1)
        self.assertEqual(offset_of("-5"), 0)
        self.assertEqual(offset_of("bad"), 0)

    def test_missing_user_is_rejected_before_connecting(self):
        with self.assertRaises(DatabaseError) as ctx:
            adapter_for("mysql").test({"host": "127.0.0.1", "user": ""})
        self.assertIn("用户名", ctx.exception.message)

    def test_bad_port_is_rejected(self):
        with self.assertRaises(DatabaseError):
            adapter_for("mysql").test({"host": "127.0.0.1", "user": "root", "port": "x"})

    def test_databases_are_sorted(self):
        adapter = MySQLAdapter()
        with mock.patch.object(adapter, "_query", return_value=(None, [("z",), ("a",)])):
            self.assertEqual(adapter.databases({}), ["a", "z"])

    def test_default_database_limits_the_tree(self):
        adapter = MySQLAdapter()
        with mock.patch.object(adapter, "_query") as query:
            self.assertEqual(adapter.databases({"database": "demo"}), ["demo"])
        query.assert_not_called()

    def test_columns_map_to_plain_fields(self):
        adapter = MySQLAdapter()
        rows = [("id", "int", "NO", "PRI", None, "auto_increment")]
        with mock.patch.object(adapter, "_query", return_value=(None, rows)):
            self.assertEqual(
                adapter.columns({}, "demo", "users"),
                [{
                    "name": "id",
                    "type": "int",
                    "nullable": False,
                    "key": "PRI",
                    "default": None,
                    "extra": "auto_increment",
                }],
            )

    def test_count_returns_total(self):
        adapter = MySQLAdapter()
        with mock.patch.object(adapter, "_query", return_value=(None, [(42,)])):
            self.assertEqual(adapter.count({}, "demo", "items"), 42)

    def test_ddl_returns_create_statement(self):
        adapter = MySQLAdapter()
        rows = [("items", "CREATE TABLE `items` (...)")]
        with mock.patch.object(adapter, "_query", return_value=(None, rows)):
            self.assertIn("CREATE TABLE", adapter.ddl({}, "demo", "items"))

    def test_rows_paginate_and_serialize(self):
        adapter = MySQLAdapter()
        when = datetime.datetime(2026, 12, 13, 20, 30)
        rows = [(1, when, b"ab"), (2, None, "x"), (3, "extra", "y")]
        description = [("id",), ("created",), ("blob",)]
        with mock.patch.object(adapter, "_query", return_value=(description, rows)) as query:
            result = adapter.rows({}, "demo", "users", 2, 4)
        self.assertEqual(result["columns"], ["id", "created", "blob"])
        self.assertTrue(result["hasMore"])
        self.assertEqual(result["rows"], [[1, "2026-12-13 20:30:00", "[binary 2 bytes]"], [2, None, "x"]])
        sql, args = query.call_args[0][1], query.call_args[0][2]
        self.assertIn("LIMIT %s OFFSET %s", sql)
        self.assertEqual(args, (3, 4))


if __name__ == "__main__":
    unittest.main()
