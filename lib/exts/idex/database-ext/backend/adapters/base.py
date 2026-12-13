# @Author: Himmeltala
# @Date: 2026-12-13 20:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:46:00
# @FilePath: \lib\exts\idex\database-ext\backend\adapters\base.py
# @Description: 数据库适配器契约：连接、库表列与分页读取；不依赖宿主错误类型。

DEFAULT_PAGE = 50
MAX_PAGE = 200
MAX_OFFSET = 1000000


class DatabaseError(Exception):
    """适配器可预期的失败；status 对应 HTTP 状态码。"""

    def __init__(self, message, status=400):
        Exception.__init__(self, message)
        self.message = message
        self.status = status


def page_of(value, default=DEFAULT_PAGE, maximum=MAX_PAGE):
    try:
        number = int(value)
    except (TypeError, ValueError):
        return default
    return max(1, min(maximum, number))


def offset_of(value):
    try:
        number = int(value)
    except (TypeError, ValueError):
        return 0
    return max(0, min(MAX_OFFSET, number))


class DatabaseAdapter:
    """一种数据库的全部能力。新增数据库时实现同样几个方法并注册。"""

    kind = ""
    title = ""
    # 连接表单字段与最近连接标题用的键都由适配器声明，前端不写死数据库类型。
    fields = ()
    title_keys = ()

    def describe(self):
        return {
            "kind": self.kind,
            "title": self.title,
            "fields": [dict(item) for item in self.fields],
            "titleKeys": list(self.title_keys),
        }

    def test(self, config):
        """连一次并返回 {version}；连不上抛 DatabaseError。"""
        raise NotImplementedError

    def databases(self, config):
        """返回库名列表。"""
        raise NotImplementedError

    def tables(self, config, database):
        """返回 [{name, type}]，type 为 table / view。"""
        raise NotImplementedError

    def columns(self, config, database, table):
        """返回 [{name, type, nullable, key, default, extra}]。"""
        raise NotImplementedError

    def rows(self, config, database, table, limit, offset):
        """返回 {columns, rows, hasMore}；rows 是二维数组。"""
        raise NotImplementedError

    def count(self, config, database, table):
        """返回表的总行数。"""
        raise NotImplementedError

    def ddl(self, config, database, table):
        """返回建表语句文本。"""
        raise NotImplementedError
