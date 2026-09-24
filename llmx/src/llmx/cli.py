# @Author: Himmeltala
# @Date: 2026-10-29 22:07:46
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\cli.py
# @Description: 

"""命令行入口：参数解析、数据汇总与输出。
"""

from __future__ import annotations

import argparse
import copy
import io
import json
import os
import re
import select
import sys
import termios
import time
from datetime import date, datetime, timedelta

from . import report
from .config import Config, ConfigError, load
from .model import Record
from .pricing import PriceBook
from .snapshot import Snapshot, snapshot_for
from .sources import SOURCE_LABELS, SOURCE_ORDER, SourceError, collect
from .store import Store, StoreError

VERSION = "0.2.0"
COMMANDS = (
    "daily",
    "session",
    "hour",
    "project",
    "api",
    "prices",
    "rebuild",
    "db",
    "web",
)

# --watch 不带秒数时多久刷一次。
WATCH_SECONDS = 5
# 算宽度前先去掉 ANSI 颜色序列。
_ESCAPE = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


class UsageError(Exception):
    """参数写错时抛出，打印消息后以 2 退出。
    """


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="llmx",
        description="统计 Claude Code、opencode、DeepSeek Harness 的 token 用量与费用，按 DeepSeek 峰谷价与 mimo 实时价计费。",
        epilog="不带参数运行且连着终端时打开菜单，也可以显式写 llmx menu。",
    )
    parser.add_argument("--version", action="version", version=f"llmx {VERSION}")
    _add_common(parser, suppress=False)
    _add_watch(parser)

    sub = parser.add_subparsers(dest="command", metavar="命令")
    suppressed = argparse.ArgumentParser(add_help=False)
    _add_common(suppressed, suppress=True)
    for name, text in (
        ("daily", "按天汇总，默认命令"),
        ("session", "按会话汇总"),
        ("hour", "按一天内的小时分布汇总"),
        ("project", "按项目汇总"),
        ("api", "按 API 地址汇总"),
        ("prices", "打印当前价格表"),
        ("rebuild", "清空账本后全量重扫并重建"),
        ("web", "在浏览器里看用量，定时自动刷新"),
    ):
        child = sub.add_parser(name, parents=[suppressed], help=text, description=text)
        if name in ("daily", "session", "hour", "project", "api"):
            _add_watch(child, suppress=True)
        if name == "web":
            _add_web(child)

    db = sub.add_parser("db", help="查看与维护用量账本", description="查看与维护用量账本")
    db.add_argument(
        "action",
        choices=("import", "status"),
        help="import 补录还没入账的请求；status 看账本概况",
    )
    db.add_argument("--json", action="store_true", help="输出 JSON")
    db.add_argument("--config", metavar="路径", help="指定配置文件")
    return parser


def _fold_watch(argv: list[str]) -> list[str]:
    """"--watch 3" 收成 "--watch=3"，"--watch" 后面不是秒数就原样留着。
    """
    out: list[str] = []
    index = 0
    while index < len(argv):
        item = argv[index]
        if item == "--watch" and index + 1 < len(argv):
            nxt = argv[index + 1]
            try:
                float(nxt)
            except ValueError:
                pass
            else:
                out.append(f"--watch={nxt}")
                index += 2
                continue
        out.append(item)
        index += 1
    return out


def _top_values(argv: list[str]) -> dict[str, object]:
    """只按主命令那张选项表解析前缀，取子命令前面的 -s、--days、--watch 等。
    """
    parser = argparse.ArgumentParser(add_help=False)
    _add_common(parser, suppress=False)
    _add_watch(parser)
    try:
        found, _ = parser.parse_known_args(argv)
    except SystemExit:
        return {}
    return {key: value for key, value in vars(found).items() if key != "command"}


def _add_common(parser: argparse.ArgumentParser, suppress: bool) -> None:
    """主命令与子命令共用同一组选项；子命令用 SUPPRESS 避免覆盖主命令的取值。
    """
    defaults = {"default": argparse.SUPPRESS} if suppress else {}
    parser.add_argument(
        "-s",
        "--source",
        action="append",
        metavar="名称",
        help="只看某个来源，可选 claude、opencode、dsh，可重复",
        **defaults,
    )
    parser.add_argument("--since", metavar="YYYY-MM-DD", help="起始日期，含当天", **defaults)
    parser.add_argument("--until", metavar="YYYY-MM-DD", help="结束日期，含当天", **defaults)
    parser.add_argument("--days", type=int, metavar="N", help="最近 N 天，默认 14", **defaults)
    parser.add_argument("--all", action="store_true", help="不限日期", **defaults)
    parser.add_argument("--json", action="store_true", help="输出 JSON", **defaults)
    parser.add_argument("--config", metavar="路径", help="指定配置文件", **defaults)


def _add_watch(parser: argparse.ArgumentParser, suppress: bool = False) -> None:
    # 秒数是可选的，写成 "--watch 3"；可选的取值会吞掉紧跟的子命令，
    # 所以 main() 里先把 "--watch" 后面的数字换成 "--watch=N" 再解析。
    extra = {"default": argparse.SUPPRESS} if suppress else {}
    parser.add_argument(
        "--watch",
        nargs="?",
        const=str(WATCH_SECONDS),
        metavar="秒",
        help=f"每 N 秒原地刷新一次，默认 {WATCH_SECONDS} 秒，按 q 或 Ctrl+C 退出",
        **extra,
    )


def _add_web(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--host",
        default="0.0.0.0",
        metavar="地址",
        help="监听地址，默认 0.0.0.0，同网络的机器都能访问；只想本机看用 --host 127.0.0.1",
    )
    parser.add_argument("--port", type=int, default=8000, metavar="端口", help="监听端口，默认 8000")
    parser.add_argument("--open", action="store_true", help="启动后打开默认浏览器")
    parser.add_argument(
        "--allow-write",
        action="store_true",
        help="允许其他机器读写配置、清理会话；默认只有本机能改",
    )


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    argv = list(sys.argv[1:] if argv is None else argv)
    # "--watch 3" 里的 3 收成 "--watch=3"，否则可选的秒数会把紧跟的子命令吞掉。
    argv = _fold_watch(argv)
    args = parser.parse_args(argv)
    command = getattr(args, "command", None) or "daily"
    if command in ("daily", "session", "hour", "project", "api", "prices", "rebuild"):
        # 选项写在子命令前面时（llmx --watch 3 daily），argparse 会把它们记在一张空白的
        # 子命令命名空间上，子命令那份是空的，这里把前面那份补过来。两个都写了时子命令的优先。
        top = _top_values(argv)
        for field, value in top.items():
            if not hasattr(args, field):
                setattr(args, field, value)
    if command not in COMMANDS:
        parser.error(f"未知命令 {command}")

    try:
        config = load(getattr(args, "config", None))
    except ConfigError as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 2

    if command == "prices":
        return _print_prices(config.book, getattr(args, "json", False))
    if command == "db":
        return _db_command(args, config)
    if command == "web":
        return _web_command(args, config)

    try:
        since, until = _range(args, config.book)
    except UsageError as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 2

    if command == "rebuild":
        return _rebuild(args, config, since, until)

    if _watching(args):
        try:
            seconds = _watch_seconds(args)
        except UsageError as exc:
            print(f"llmx: {exc}", file=sys.stderr)
            return 2
        if getattr(args, "json", False):
            print("llmx: --watch 只有表格，不能和 --json 一起用", file=sys.stderr)
            return 2
        return _watch(command, args, config, since, until, seconds)

    return _report_command(command, args, config, since, until)


def _web_command(args: argparse.Namespace, config: Config) -> int:
    from . import web

    try:
        host = web.parse_host(args.host)
        if args.port < 0 or args.port > 65535:
            raise UsageError("--port 取 0 到 65535")
        # stdout 接了管道时地址行会被读走，服务却还开着；--json 就是给脚本起服务用的。
        if not getattr(args, "json", False) and not sys.stdout.isatty():
            raise UsageError("输出没接终端时用 llmx web --json 打出地址，别接管道")
    except UsageError as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 2
    return web.serve(
        config,
        host=host,
        port=args.port,
        open_browser=args.open,
        as_json=getattr(args, "json", False),
        allow_write=getattr(args, "allow_write", False),
    )


def _range_records(config: Config, since: date | None, until: date | None, sources=None):
    """先采集入库，再从账本读出本次范围的记录；出表只认账本，不回退现扫。
    """
    sources = _pick_sources(sources)
    _ingest(config, sources)
    return _stored(config, sources, since, until)


def _ingest(config: Config, sources: list[str]) -> None:
    """采集来源文件并写进账本；账本关闭或写不进去时直接报错，不退回现扫统计。
    """
    if not config.store.enabled:
        raise UsageError("配置里 store.enabled 是 false，统计只读账本；先启用账本再查询")
    _, batches, snapshots = _scan(config, sources)
    _remember(config, batches, snapshots)


def _collect(
    command: str,
    args: argparse.Namespace,
    config: Config,
    since: date | None,
    until: date | None,
) -> dict:
    """一次出表要的全部数据：本次范围的记录、聚合行与合计、未计价模型；--json 与网页共用。
    """
    records = _range_records(config, since, until, getattr(args, "source", None))

    book = config.book
    # 每个原始模型名只解析一次；选项按收窄前的记录算，选了一个模型后别的模型仍留在下拉里。
    names = {}
    projects = set()
    for record in records:
        if record.model not in names:
            names[record.model] = report._model_name(record, book)
        if record.project:
            projects.add(record.project)
    facets = {"models": sorted(set(names.values())), "projects": sorted(projects)}
    records = _narrow_records(
        records,
        getattr(args, "model", None),
        getattr(args, "project", None),
        names,
    )
    unpriced = _unpriced_models(records, book)
    if command == "session":
        rows, total = report.sessions(records, book)
    elif command == "hour":
        rows, total = report.hours(records, book)
    elif command == "project":
        rows, total = report.projects(records, book)
    elif command == "api":
        rows, total = report.api(records, book)
    else:
        rows, total = report.daily(records, book)
    return {
        "command": command,
        "since": since.isoformat() if since else None,
        "until": until.isoformat() if until else None,
        "timezone": str(book.tz),
        "currency": "CNY",
        "unpriced_models": unpriced,
        "facets": facets,
        "rows": rows,
        "totals": total,
    }


def session_detail(
    config: Config,
    source: str,
    session: str,
    since: date | None,
    until: date | None,
) -> dict:
    """一个会话里的每条请求：时间、模型、token 与费用，用来钻取贵在哪一轮。
    """
    book = config.book
    records = _range_records(config, since, until, [source])
    picked = [record for record in records if record.session == session]
    rows = []
    total = report.Bucket()
    for record in picked:
        total.add(record, book)
        usage = record.usage
        cached_inputs = usage.input + usage.cache_read
        cost = book.cost(record.model, usage, record.at)
        rows.append(
            {
                "at": record.at.astimezone(book.tz).strftime("%m-%d %H:%M:%S"),
                "model": report._model_name(record, book),
                "project": record.project,
                "api": record.api,
                "input": usage.input,
                "cache_read": usage.cache_read,
                "cache_write": usage.cache_write,
                "output": usage.output,
                "total_tokens": usage.total,
                "cache_hit": usage.cache_read / cached_inputs if cached_inputs else None,
                "cost": round(cost, 8) if cost is not None else None,
            }
        )
    totals = report._row("", source, total, "", "")
    totals.update(source=source, session=session)
    return {
        "source": source,
        "session": session,
        "since": since.isoformat() if since else None,
        "until": until.isoformat() if until else None,
        "rows": rows,
        "totals": totals,
        "unpriced_models": _unpriced_models(picked, book),
    }


def _report_command(
    command: str,
    args: argparse.Namespace,
    config: Config,
    since: date | None,
    until: date | None,
    out: object | None = None,
) -> int:
    """出一张表。out 给定时写进它，用于 --watch 和网页界面取表格文本，否则直接打印。
    """
    try:
        data = _collect(command, args, config, since, until)
    except UsageError as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 2
    except StoreError as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 1

    if not data["rows"]:
        print("没有找到用量记录。", file=out or sys.stderr)
        return 0
    book = config.book
    rows, total, unpriced = data["rows"], data["totals"], data["unpriced_models"]
    if command == "session":
        text = report.table_sessions(rows, total, unpriced)
    elif command == "hour":
        text = report.table_hours(rows, total, unpriced)
    elif command == "project":
        text = report.table_projects(rows, total, unpriced)
    elif command == "api":
        text = report.table_api(rows, total, unpriced)
    else:
        text = report.table_daily(rows, total, unpriced)

    if getattr(args, "json", False):
        print(json.dumps(data, ensure_ascii=False, indent=2), file=out or sys.stdout)
    else:
        print(text, file=out or sys.stdout)
    return 0


def _scan(config: Config, sources: list[str]):
    """采集三个来源，返回 (记录, {来源: {会话: [记录]}}, {来源: 快照})。
    """
    records: list[Record] = []
    batches: dict[str, dict[str, list[Record]]] = {}
    snapshots: dict[str, Snapshot] = {}
    for source in sources:
        snapshot = snapshot_for(source, config.store.cache_dir / f"{source}.json")
        snapshots[source] = snapshot
        try:
            found = collect(source, config.paths, snapshot)
        except (SourceError, OSError) as exc:
            print(f"llmx: 跳过 {SOURCE_LABELS[source]}: {exc}", file=sys.stderr)
            found = []
        # 接口地址随请求一起入库：换过地址之后，老记录仍按当时的地址显示。
        for record in found:
            if not record.api:
                record.api = config.api.address(source, record.provider, record.project)
        records.extend(found)
        batches[source] = _by_session(found)
    return records, batches, snapshots


def _by_session(records: list[Record]) -> dict[str, list[Record]]:
    grouped: dict[str, list[Record]] = {}
    for record in records:
        grouped.setdefault(record.session, []).append(record)
    return grouped


def _remember(
    config: Config,
    batches: dict[str, dict[str, list[Record]]],
    snapshots: dict[str, Snapshot],
) -> None:
    """把采集结果写进账本并落盘快照；写不进去就抛错，本轮不出表。

    只重写本轮重新解析过的会话；账本里还没有记录的来源全量补一次，其余会话只推进采集时间。
    """
    if batches:
        try:
            with Store(config.store.db, config.book.tz) as store:
                known = store.sources_with_rows(batches.keys())
                changed: dict[str, dict[str, list[Record]]] = {}
                for source, sessions in batches.items():
                    dirty = set(sessions) if source not in known else snapshots[source].changed
                    picked = {name: records for name, records in sessions.items() if name in dirty}
                    if picked:
                        changed[source] = picked
                if changed:
                    store.insert(changed)
                store.touch(batches)
        except StoreError as exc:
            # 快照先不落盘：下一轮还会把这些会话当成有变化，重新试一次入库。
            raise StoreError(f"写账本失败，已停止出表：{exc}") from exc
    for snapshot in snapshots.values():
        snapshot.save()


def _stored(
    config: Config,
    sources: list[str],
    since: date | None,
    until: date | None,
) -> list[Record]:
    """账本里这个日期范围的记录；读不了就抛错，不用现扫结果顶替。
    """
    tz = config.book.tz
    start = None
    if since:
        start = int(datetime.combine(since, datetime.min.time(), tzinfo=tz).timestamp() * 1000)
    end = None
    if until:
        day_after = datetime.combine(until + timedelta(days=1), datetime.min.time(), tzinfo=tz)
        end = int(day_after.timestamp() * 1000)
    with Store(config.store.db, tz) as store:
        return store.records(sources, start, end)


def _rebuild(
    args: argparse.Namespace,
    config: Config,
    since: date | None,
    until: date | None,
) -> int:
    """清空账本后按当前采集口径全量重扫，改了口径或时区之后用。
    """
    try:
        sources = _pick_sources(getattr(args, "source", None))
    except UsageError as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 2
    if not config.store.enabled:
        print("llmx: 配置里 store.enabled 是 false，账本没在用", file=sys.stderr)
        return 2

    records, batches, snapshots = _scan(config, sources)
    for snapshot in snapshots.values():
        snapshot.save()
    records = [record for record in records if _in_range(record.at, config.book, since, until)]
    try:
        with Store(config.store.db, config.book.tz) as store:
            store.clear(sources)
            added = store.insert(batches)
    except StoreError as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 1

    print(f"账本已重建：{len(records)} 条请求，写入 {added} 行，{config.store.db}")
    return 0


def _db_command(args: argparse.Namespace, config: Config) -> int:
    if not config.store.enabled:
        print("llmx: 配置里 store.enabled 是 false，账本没在用", file=sys.stderr)
        return 2
    try:
        if args.action == "import":
            return _db_import(config, bool(args.json))
        return _db_status(config, bool(args.json))
    except (StoreError, UsageError) as exc:
        print(f"llmx: {exc}", file=sys.stderr)
        return 1


def _db_import(config: Config, as_json: bool) -> int:
    """把源数据里还没入账的请求补进来，给 SessionEnd 之类的外部钩子调用，不出报表。
    """
    records, batches, snapshots = _scan(config, list(SOURCE_ORDER))
    for snapshot in snapshots.values():
        snapshot.save()
    with Store(config.store.db, config.book.tz) as store:
        added = store.insert(batches)
    if as_json:
        print(
            json.dumps(
                {"action": "import", "records": len(records), "added": added},
                ensure_ascii=False,
                indent=2,
            )
        )
    else:
        print(f"账本补录完成：现扫 {len(records)} 条请求，新增 {added} 行")
    return 0


def _db_status(config: Config, as_json: bool) -> int:
    with Store(config.store.db, config.book.tz) as store:
        stats = store.stats()
    if as_json:
        print(json.dumps(stats, ensure_ascii=False, indent=2))
        return 0
    if not stats["requests"]:
        print(f"账本还是空的：{stats['path']}")
        return 0
    lines = [
        f"账本      {stats['path']}",
        f"请求      {stats['requests']:,} 条，{stats['sessions']} 个会话",
        f"时间范围  {stats['first_at']} 至 {stats['last_at']}",
    ]
    for item in stats["sources"]:
        label = SOURCE_LABELS.get(item["source"], item["source"])
        lines.append(f"  {label}：{item['requests']:,} 条，{item['sessions']} 个会话")
    print("\n".join(lines))
    return 0


def store_health(config: Config) -> dict:
    """账本概况与数据健康：来源最近采集时间、没配价格的模型、库文件大小。
    """
    path = config.store.db
    if not config.store.enabled:
        return {"enabled": False, "path": str(path), "size": 0}
    with Store(path, config.book.tz) as store:
        stats = store.stats()
        models = store.models()
    stats["enabled"] = True
    stats["size"] = path.stat().st_size if path.is_file() else 0
    stats["unpriced_models"] = sorted(
        {config.book.resolve(name) or name for name in models if config.book.price_for(name) is None}
    )
    return stats


def store_import(config: Config) -> dict:
    records, batches, snapshots = _scan(config, list(SOURCE_ORDER))
    for snapshot in snapshots.values():
        snapshot.save()
    with Store(config.store.db, config.book.tz) as store:
        added = store.insert(batches)
    return {"records": len(records), "added": added}


def _watching(args: argparse.Namespace) -> bool:
    return getattr(args, "watch", None) is not None


def _watch_seconds(args: argparse.Namespace) -> float:
    raw = getattr(args, "watch", None)
    try:
        seconds = float(raw if raw is not None else WATCH_SECONDS)
    except (TypeError, ValueError) as exc:
        raise UsageError(f"--watch 的秒数 {raw} 不是数字") from exc
    if seconds < 1:
        raise UsageError("--watch 的秒数至少为 1")
    return seconds


def _split_table(text: str) -> tuple[list[str], list[str], int]:
    """把一张表拆成表头（含分隔行）、数据行、表下说明，数据行不含合计。
    """
    lines = text.splitlines()
    sep = next((index for index, line in enumerate(lines[1:], 1) if line.startswith("---")), None)
    if sep is None:
        return lines, [], 0
    head = lines[: sep + 1]
    body: list[str] = []
    for index in range(sep + 1, len(lines)):
        line = lines[index]
        if not line.strip() or line.startswith("合计"):
            return head, body, index
        body.append(line)
    return head, body, len(lines)


def _view(text: str, cols: int, rows: int, book: PriceBook) -> list[str]:
    """按终端宽高裁表：先砍数据行，只留表头和最近的几行，放不下的宽度从中间丢掉。
    """
    head, body, tail_at = _split_table(text)
    rest = text.splitlines()[tail_at:]
    room = max(rows - len(head) - 1, 1)
    if len(body) + 1 > room:
        shown = max(room - 1, 0)
        lines = head + body[:shown] + [f"… 另有 {len(body) - shown} 行未显示，把终端拉高或缩小日期范围"]
    else:
        lines = head + body
    if tail_at:
        lines += [""] + rest
    if cols > 0:
        need = _columns(head[0])
        if need > cols + 40:
            # 比终端宽出太多，缩排也认不出是哪几列，直接说清楚要多少列。
            lines = [f"终端太窄：表格要 {need} 列，窗口只有 {cols} 列，拉宽窗口或换一张窄表"]
        else:
            lines = [_narrow(line, cols) for line in lines]
    return lines


def _narrow(line: str, cols: int) -> str:
    """从模型和 API 地址那一段中间丢字，两头的关键列保留，免得终端折行打乱重画。
    """
    width = _columns(line)
    if width <= cols:
        return line
    cells = re.split(r"(  +)", line)
    # cells 形如 [单元, 空白, 单元, 空白, ...]，偶数位是列内容。
    body = [index for index in range(0, len(cells), 2) if len(cells[index]) > 24]
    for index in body:
        over = width - cols
        cell = cells[index]
        width_cell = _columns(cell)
        keep_total = max(width_cell - over - 1, 8)
        left = keep_total * 2 // 3
        cells[index] = cell[:left] + "…" + cell[len(cell) - (keep_total - left) :]
        width = _columns("".join(cells))
        if width <= cols:
            break
    result = "".join(cells)
    return result if _columns(result) <= cols else result[: max(cols - 1, 1)] + "…"


def _columns(line: str) -> int:
    """去掉颜色控制再按显示宽度算，免得转义序列被当成字算宽。
    """
    return report.display_width(_ESCAPE.sub("", line))


def _watch(
    command: str,
    args: argparse.Namespace,
    config: Config,
    since: date | None,
    until: date | None,
    seconds: float,
) -> int:
    """原地刷新：表格画在终端上，隔一段时间重画一次，不再每次往下面追一份。
    """
    if not sys.stdout.isatty():
        frames = os.environ.get("LLMX_WATCH_FRAMES", "").strip()
        return _watch_frames(command, args, config, since, until, seconds, frames)

    try:
        saved = termios.tcgetattr(sys.stdin.fileno())
    except (OSError, termios.error):
        saved = None
        print("llmx: 读不了键盘，按 Ctrl+C 退出", file=sys.stderr)
    try:
        if saved is not None:
            raw = copy.deepcopy(saved)
            raw[3] &= ~(termios.ICANON | termios.ECHO)
            raw[6][termios.VMIN] = 0
            raw[6][termios.VTIME] = 0
            termios.tcsetattr(sys.stdin.fileno(), termios.TCSADRAIN, raw)
        sys.stdout.write("\x1b[H")
        sys.stdout.flush()
        return _watch_loop(command, args, config, since, until, seconds, saved is not None)
    except KeyboardInterrupt:
        return 0
    finally:
        if saved is not None:
            termios.tcsetattr(sys.stdin.fileno(), termios.TCSADRAIN, saved)
        sys.stdout.write("\x1b[J\x1b[H\r\n")
        sys.stdout.flush()


def _watch_loop(
    command: str,
    args: argparse.Namespace,
    config: Config,
    since: date | None,
    until: date | None,
    seconds: float,
    keyboard: bool,
) -> int:
    """刷新主循环：到点重扫重画，中间那点空闲用来等按键；按 q 或 Ctrl+C 返回 0。
    """
    drawn: list[str] = []
    next_at = time.monotonic()
    while True:
        now = time.monotonic()
        if now < next_at:
            if keyboard and _pause(min(next_at - now, seconds)):
                return 0
            continue
        next_at = now + seconds
        text = _frame(command, args, config, since, until, seconds)
        try:
            size = os.get_terminal_size(sys.stdout.fileno())
        except OSError:
            size = os.terminal_size((0, 0))
        lines = _view(text, size.columns, size.lines - 1, config.book)
        if lines != drawn:
            drawn = lines
            # 每帧都把光标下面的旧内容清掉再回到左上角，免得上一帧更长的行留在屏幕上。
            sys.stdout.write("\r\n".join(lines) + "\x1b[J\x1b[H")
            sys.stdout.flush()
        if keyboard and _pause(min(next_at - time.monotonic(), seconds)):
            return 0


def _pause(seconds: float) -> bool:
    """等一会儿，期间按到 q 或 Ctrl+C 就返回 True。
    """
    if not sys.stdin.readable():
        if seconds > 0:
            time.sleep(seconds)
        return False
    try:
        ready, _, _ = select.select([sys.stdin], [], [], max(seconds, 0.0))
    except (OSError, ValueError):
        return False
    if not ready:
        return False
    key = os.read(sys.stdin.fileno(), 1)
    return key in (b"q", b"Q", b"\x03")


def _watch_frames(
    command: str,
    args: argparse.Namespace,
    config: Config,
    since: date | None,
    until: date | None,
    seconds: float,
    frames: str,
) -> int:
    """没有终端时为了能测，按 LLMX_WATCH_FRAMES 连出几帧就退出。输出的是整帧文本，不是增量。
    """
    try:
        count = int(frames)
    except ValueError:
        count = 0
    if count < 1:
        print("llmx: --watch 没有终端，用 | cat 之类的管道就用普通输出", file=sys.stderr)
        return 2
    for index in range(count):
        if index:
            time.sleep(seconds)
        print(_frame(command, args, config, since, until, seconds))
    return 0


def _frame(
    command: str,
    args: argparse.Namespace,
    config: Config,
    since: date | None,
    until: date | None,
    seconds: float,
) -> str:
    """一次刷新：重新现扫、导入账本、出表，并带上这次刷新的时间。
    """
    buffer = io.StringIO()
    _report_command(command, args, config, since, until, buffer)
    stamp = datetime.now(config.book.tz).strftime("%Y-%m-%d %H:%M:%S")
    note = f"刷新于 {stamp}，每 {seconds:g} 秒一次，按 q 或 Ctrl+C 退出"
    text = buffer.getvalue().rstrip()
    return f"{text}\n\n{note}" if text else note


def _pick_sources(values: list[str] | None) -> list[str]:
    if not values:
        return list(SOURCE_ORDER)
    picked: list[str] = []
    for value in values:
        for item in value.split(","):
            name = item.strip().lower()
            if not name:
                continue
            if name not in SOURCE_ORDER:
                raise UsageError(f"未知来源 {name}，可选 {'、'.join(SOURCE_ORDER)}")
            if name not in picked:
                picked.append(name)
    return picked or list(SOURCE_ORDER)


def _range(args, book: PriceBook) -> tuple[date | None, date | None]:
    since = _day(getattr(args, "since", None))
    until = _day(getattr(args, "until", None))
    today = datetime.now(book.tz).date()

    if getattr(args, "all", False):
        if _watching(args):
            # 全量摊到终端里放不下，看全量就再跑一次 llmx --all 翻屏看。
            raise UsageError("--all 配合 --watch 会把整张表塞进一屏，去掉 --all 或改成 --days N")
        return since, until
    days = getattr(args, "days", None)
    if days is not None:
        if days < 1:
            raise UsageError("--days 至少为 1")
        return today - timedelta(days=days - 1), today
    if since is None and until is None:
        return today - timedelta(days=13), today
    return since, until


def _day(text: str | None) -> date | None:
    if not text:
        return None
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise UsageError(f"日期 {text} 不是 YYYY-MM-DD") from exc


def _narrow_records(records, models=None, projects=None, names=None):
    """按模型与项目收窄；模型用 names（原始名到显示名）匹配，和页面下拉的选项一致。
    """
    model_set = set(models or ())
    project_set = set(projects or ())
    return [
        record
        for record in records
        if (not model_set or (names or {}).get(record.model) in model_set)
        and (not project_set or record.project in project_set)
    ]


def _in_range(at: datetime, book: PriceBook, since: date | None, until: date | None) -> bool:
    day = at.astimezone(book.tz).date()
    if since is not None and day < since:
        return False
    if until is not None and day > until:
        return False
    return True


def _unpriced_models(records, book: PriceBook) -> list[str]:
    """表里查不到价格的模型名，按字母序去重，用来在表下说明 -- 的含义。
    """
    return sorted(
        {
            book.resolve(record.model) or "未知"
            for record in records
            if book.price_for(record.model) is None
        }
    )


def _price_data(book: PriceBook) -> dict:
    """价格表的 JSON 形态，--json 与网页界面共用。
    """
    models = {}
    for name, price in sorted(book.models.items()):
        if price.free:
            models[name] = {"free": True}
        else:
            models[name] = {
                "free": False,
                "off": {"hit": price.off.hit, "miss": price.off.miss, "output": price.off.output},
                "peak": {"hit": price.peak.hit, "miss": price.peak.miss, "output": price.peak.output},
            }
    return {
        "currency": "CNY",
        "unit": "per_million_tokens",
        "timezone": str(book.tz),
        "peak_windows": [
            f"{start.strftime('%H:%M')}-{end.strftime('%H:%M')}" for start, end in book.windows
        ],
        "weekdays": sorted(book.weekdays),
        "holidays": [day.isoformat() for day in sorted(book.holidays)],
        "models": models,
    }


def _print_prices(book: PriceBook, as_json: bool) -> int:
    if not as_json:
        print(report.table_prices(book))
        return 0
    print(json.dumps(_price_data(book), ensure_ascii=False, indent=2))
    return 0
