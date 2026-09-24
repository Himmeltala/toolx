# @Author: Himmeltala
# @Date: 2026-11-10 23:01:59
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\store.py
# @Description: 

"""用量账本：把采集到的每条请求按天落进 sqlite，统计只从这里出数。

账本只作追加：一行一条请求，主键 (来源, 会话, 去重键) 重复导入不会翻倍。源文件
之后被删掉或删减都不回退账本，记过的请求一直算数；只有 db rebuild 会清账本。
接口地址随请求入库，换了地址之后老记录保留原地址；费用不入账，出表时按当前价格表现算。
"""

from __future__ import annotations

import sqlite3
import time
from collections.abc import Iterable
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from .model import Record, Usage

SCHEMA = (
    """
    CREATE TABLE IF NOT EXISTS request (
        source      TEXT    NOT NULL,
        session     TEXT    NOT NULL,
        project     TEXT    NOT NULL DEFAULT '',
        api         TEXT    NOT NULL DEFAULT '',
        day         TEXT    NOT NULL,
        at          INTEGER NOT NULL,
        provider    TEXT    NOT NULL DEFAULT '',
        model       TEXT    NOT NULL DEFAULT '',
        key         TEXT    NOT NULL,
        input       INTEGER NOT NULL DEFAULT 0,
        cache_read  INTEGER NOT NULL DEFAULT 0,
        cache_write INTEGER NOT NULL DEFAULT 0,
        output      INTEGER NOT NULL DEFAULT 0,
        reasoning   INTEGER NOT NULL DEFAULT 0,
        seen_at     INTEGER NOT NULL,
        PRIMARY KEY (source, session, key)
    )
    """,
    "CREATE INDEX IF NOT EXISTS request_by_day ON request (source, day)",
    # 出表都按时间段取，范围条件落在 at 上。
    "CREATE INDEX IF NOT EXISTS request_by_at ON request (source, at)",
    """
    CREATE TABLE IF NOT EXISTS session_seen (
        source  TEXT    NOT NULL,
        session TEXT    NOT NULL,
        last_at INTEGER NOT NULL,
        PRIMARY KEY (source, session)
    )
    """,
)

# 每条记录都带去重键：同一来源同一会话的同一请求只占一行，重复导入不会翻倍。
_INSERT = """
INSERT OR IGNORE INTO request
    (source, session, project, api, day, at, provider, model, key,
     input, cache_read, cache_write, output, reasoning, seen_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
"""

_TOUCH = """
INSERT INTO session_seen (source, session, last_at) VALUES (?, ?, ?)
ON CONFLICT (source, session) DO UPDATE SET last_at = excluded.last_at
"""


def _migrate(con: sqlite3.Connection) -> None:
    """老账本没有 api 列，补上；已有记录留空，出表时按当前配置回填。
    """
    columns = {row[1] for row in con.execute("pragma table_info(request)")}
    if "api" not in columns:
        con.execute("alter table request add column api text not null default ''")


class StoreError(Exception):
    """账本读不了、写不了时抛出，CLI 会降级成警告。
    """


class Store:
    """账本句柄，按需建库，用完关掉。
    """

    def __init__(self, path: Path, tz: ZoneInfo) -> None:
        self.path = path
        self.tz = tz
        self._con: sqlite3.Connection | None = None

    def __enter__(self) -> Store:
        try:
            if str(self.path) != ":memory:":
                self.path.parent.mkdir(parents=True, exist_ok=True)
            con = sqlite3.connect(str(self.path), timeout=5)
            # 网页每轮写入与命令行的读并行时，WAL 不会让两边互相等锁。
            con.execute("pragma journal_mode=wal")
            for statement in SCHEMA:
                con.execute(statement)
            _migrate(con)
            con.commit()
        except (OSError, sqlite3.Error) as exc:
            raise StoreError(f"打不开账本 {self.path}: {exc}") from exc
        self._con = con
        return self

    def __exit__(self, *exc_info: object) -> None:
        self.close()

    def close(self) -> None:
        if self._con is not None:
            self._con.close()
            self._con = None

    @property
    def con(self) -> sqlite3.Connection:
        if self._con is None:
            raise StoreError("账本没打开")
        return self._con

    def insert(self, batches: dict[str, dict[str, list[Record]]]) -> int:
        """把采集结果写进账本，返回实际新增的行数。

        batches 形如 {来源: {会话: [记录, ...]}}。只追加：源文件删减后本轮条数变少，
        账本里已有的行照样留着，统计不回退。
        """
        now = int(time.time() * 1000)
        rows = []
        touched = []
        for source, sessions in batches.items():
            for session, records in sessions.items():
                good = [record for record in records if getattr(record, "key", "")]
                for record in good:
                    rows.append(
                        (
                            source,
                            session,
                            record.project,
                            record.api,
                            record.at.astimezone(self.tz).date().isoformat(),
                            int(record.at.timestamp() * 1000),
                            record.provider,
                            record.model,
                            record.key,
                            record.usage.input,
                            record.usage.cache_read,
                            record.usage.cache_write,
                            record.usage.output,
                            record.usage.reasoning,
                            now,
                        )
                    )
                touched.append((source, session, now))
        try:
            before = self.con.total_changes
            with self.con:
                self.con.executemany(_INSERT, rows)
                self.con.executemany(_TOUCH, touched)
            return self.con.total_changes - before
        except sqlite3.Error as exc:
            raise StoreError(f"写账本失败: {exc}") from exc

    def sources_with_rows(self, sources: Iterable[str]) -> set[str]:
        """账本里已经有请求行的来源；一个来源一条都没有时，这一轮要全量补一次。
        """
        wanted = tuple(sources)
        if not wanted:
            return set()
        marks = ",".join("?" * len(wanted))
        try:
            rows = self.con.execute(
                f"select distinct source from request where source in ({marks})",
                wanted,
            ).fetchall()
        except sqlite3.Error as exc:
            raise StoreError(f"读账本失败: {exc}") from exc
        return {str(row[0]) for row in rows}

    def touch(self, batches: dict[str, dict[str, list[Record]]]) -> None:
        """只更新会话的最后采集时间，不重写请求行；没有变化的会话也照常记一次。
        """
        now = int(time.time() * 1000)
        items = [
            (source, session, now)
            for source, sessions in batches.items()
            for session in sessions
        ]
        if not items:
            return
        try:
            with self.con:
                self.con.executemany(_TOUCH, items)
        except sqlite3.Error as exc:
            raise StoreError(f"写账本失败: {exc}") from exc

    def records(
        self,
        sources: Iterable[str],
        start: int | None = None,
        end: int | None = None,
    ) -> list[Record]:
        """账本里的请求，折算成 Record；start 与 end 是毫秒时间戳，前闭后开。
        """
        wanted = tuple(sources)
        if not wanted:
            return []
        marks = ",".join("?" * len(wanted))
        where = [f"source in ({marks})"]
        params: list[object] = list(wanted)
        if start is not None:
            where.append("at >= ?")
            params.append(int(start))
        if end is not None:
            where.append("at < ?")
            params.append(int(end))
        try:
            rows = self.con.execute(
                "select source, session, project, api, at, provider, model, key,"
                " input, cache_read, cache_write, output, reasoning"
                " from request where " + " and ".join(where) + " order by at",
                params,
            ).fetchall()
        except sqlite3.Error as exc:
            raise StoreError(f"读账本失败: {exc}") from exc
        return [
            Record(
                source=str(row[0]),
                session=str(row[1]),
                at=datetime.fromtimestamp(int(row[4]) / 1000, tz=timezone.utc),
                model=str(row[6]),
                provider=str(row[5]),
                project=str(row[2]),
                api=str(row[3]),
                usage=Usage(
                    input=int(row[8]),
                    cache_read=int(row[9]),
                    cache_write=int(row[10]),
                    output=int(row[11]),
                    reasoning=int(row[12]),
                ),
                key=str(row[7]),
            )
            for row in rows
        ]

    def clear(self, sources: Iterable[str] | None = None) -> None:
        """清空账本，sources 为空时全部清掉，rebuild 用。
        """
        wanted = tuple(sources or ())
        try:
            with self.con:
                if wanted:
                    marks = ",".join("?" * len(wanted))
                    self.con.execute(f"delete from request where source in ({marks})", wanted)
                    self.con.execute(f"delete from session_seen where source in ({marks})", wanted)
                else:
                    self.con.execute("delete from request")
                    self.con.execute("delete from session_seen")
        except sqlite3.Error as exc:
            raise StoreError(f"写账本失败: {exc}") from exc

    def stats(self) -> dict:
        try:
            rows, sessions = self.con.execute(
                "select count(*), count(distinct source || '/' || session) from request"
            ).fetchone()
            newest = self.con.execute("select max(seen_at) from request").fetchone()[0]
            by_source = self.con.execute(
                "select source, count(*), count(distinct session), max(seen_at)"
                " from request group by source order by source"
            ).fetchall()
            span = self.con.execute("select min(at), max(at) from request").fetchone()
        except sqlite3.Error as exc:
            raise StoreError(f"读账本失败: {exc}") from exc
        return {
            "path": str(self.path),
            "requests": int(rows),
            "sessions": int(sessions),
            "first_at": _iso(span[0]),
            "last_at": _iso(span[1]),
            "seen_at": int(newest) if newest is not None else None,
            "sources": [
                {
                    "source": str(row[0]),
                    "requests": int(row[1]),
                    "sessions": int(row[2]),
                    "seen_at": int(row[3]) if row[3] is not None else None,
                }
                for row in by_source
            ],
        }

    def models(self) -> list[str]:
        """账本里出现过的模型名，用来看还有哪些没配价格。
        """
        try:
            rows = self.con.execute("select distinct model from request").fetchall()
        except sqlite3.Error as exc:
            raise StoreError(f"读账本失败: {exc}") from exc
        return sorted(str(row[0]) for row in rows if row[0])


def _iso(ms: object) -> str | None:
    if not isinstance(ms, (int, float)):
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat(timespec="seconds")
