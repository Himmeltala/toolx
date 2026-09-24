#!/usr/bin/env bash

# @Author: Himmeltala
# @Date: 2026-10-29 22:07:46
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\run.sh
# @Description: 

# 在临时 HOME 里造三个来源的假数据，验证采集、去重、峰谷定价与节假日开关。
set -uo pipefail

repo=$(cd "${BASH_SOURCE[0]%/*}/../.." && pwd)
bin="$repo/llmx/bin/llmx"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/llmx-test.XXXXXX")
trap 'rm -rf "$tmp"' EXIT

export HOME="$tmp/home"
mkdir -p "$HOME/.claude/projects/-tmp-demo" "$HOME/.local/share/opencode" "$HOME/.dsh/sessions/-tmp-demo/session-demo"
mkdir -p "$HOME/.config/opencode" "$HOME/.dsh/profiles/web"

fail() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }
ok() { printf 'ok - %s\n' "$*"; }

python3 - "$tmp" <<'PY'
import json, sqlite3, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path

home = Path(sys.argv[1]) / "home"
ms = lambda text: int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)

# Claude Code：同一条回复按内容块写两行，usage 递增，应只算一次。
lines = [
    {"type": "assistant", "timestamp": "2026-10-26T01:00:00.000Z", "sessionId": "sess-claude",
     "cwd": "/tmp/demo", "message": {"id": "msg-a", "model": "deepseek-flash",
     "usage": {"input_tokens": 1000000, "cache_read_input_tokens": 1000000,
               "cache_creation_input_tokens": 0, "output_tokens": 0}}},
    {"type": "assistant", "timestamp": "2026-10-26T01:00:00.300Z", "sessionId": "sess-claude",
     "cwd": "/tmp/demo", "message": {"id": "msg-a", "model": "deepseek-flash",
     "usage": {"input_tokens": 1000000, "cache_read_input_tokens": 1000000,
               "cache_creation_input_tokens": 0, "output_tokens": 1000000}}},
    {"type": "assistant", "timestamp": "2026-10-26T12:00:00.000Z", "sessionId": "sess-claude",
     "cwd": "/tmp/demo", "message": {"id": "msg-b", "model": "deepseek-flash[1m]",
     "usage": {"input_tokens": 1000000, "cache_read_input_tokens": 0,
               "cache_creation_input_tokens": 0, "output_tokens": 1000000}}},
]
path = home / ".claude/projects/-tmp-demo/sess-claude.jsonl"
path.write_text("\n".join(json.dumps(item) for item in lines) + "\n", encoding="utf-8")

# Claude Code 的接口地址取设置文件里的 ANTHROPIC_BASE_URL。
(home / ".claude/settings.json").write_text(
    json.dumps({"env": {"ANTHROPIC_BASE_URL": "http://127.0.0.1:9000"}}), encoding="utf-8"
)

# opencode 的接口地址取 provider 的 options.baseURL。
(home / ".config/opencode/opencode.json").write_text(
    json.dumps({"provider": {"opencode": {"options": {"baseURL": "https://opencode.test/v1"}}}}),
    encoding="utf-8",
)

# DeepSeek Harness 的接口地址取 profile 补丁里的 providers.<id>.baseURL。
(home / ".dsh/profiles/web/cordis.patch.yml").write_text(
    "\n".join(
        [
            "- id: llm-pi-ai",
            "  name: \"@deepseek-ai/dsh-llm-pi-ai\"",
            "  config:",
            "    providers:",
            "      deepseek-official:",
            "        baseURL: \"http://127.0.0.1:9001/v1\"",
            "        models:",
            "          - id: deepseek-flash",
            "",
        ]
    ),
    encoding="utf-8",
)

# opencode：免费模型记 0，计费模型按表算，未知模型只计 token。
db = home / ".local/share/opencode/opencode.db"
con = sqlite3.connect(db)
con.execute("create table session (id text primary key, directory text)")
con.execute("create table message (id text primary key, session_id text, time_created integer, data text)")
con.execute("insert into session values ('ses-oc', '/tmp/demo')")
con.execute("insert into session values ('ses-oc2', '/tmp/demo2')")
def message(mid, session, model, tokens, at, provider="opencode"):
    data = {"role": "assistant", "providerID": provider, "modelID": model, "cost": 0,
            "time": {"created": ms(at)}, "tokens": tokens}
    con.execute("insert into message values (?,?,?,?)", (mid, session, ms(at), json.dumps(data)))
message("m1", "ses-oc", "deepseek-v4.1-flash-free",
        {"input": 1000000, "output": 0, "reasoning": 0, "cache": {"read": 0, "write": 0}},
        "2026-10-27T04:00:00Z")
message("m2", "ses-oc2", "deepseek-flash",
        {"input": 500000, "output": 0, "reasoning": 0, "cache": {"read": 0, "write": 0}},
        "2026-10-27T13:00:00Z")
message("m3", "ses-oc2", "mystery-model",
        {"input": 1000, "output": 0, "reasoning": 0, "cache": {"read": 0, "write": 0}},
        "2026-10-27T13:00:00Z")
con.commit()
con.close()

# DeepSeek Harness：zstd 压缩的会话日志。
events = [
    {"type": "session", "version": 4, "id": "session-demo", "createdAt": ms("2026-10-28T04:00:00Z"),
     "cwd": "/tmp/demo", "isSeeded": False, "delegationDepth": 0, "agentPreset": "standard"},
    {"type": "request/header", "seq": 0, "time": ms("2026-10-28T04:00:01Z"),
     "data": {"header": {"config": {"provider": "deepseek-official", "model": "deepseek-flash"}}}},
    {"type": "assistant/message", "seq": 1, "time": ms("2026-10-28T04:00:02Z"),
     "data": {"turn": 1, "step": 1, "usage": {"inputTokens": 1000000, "outputTokens": 0,
              "cacheReadTokens": 0, "cacheWriteTokens": 0, "totalTokens": 1000000}}},
]
raw = ("\n".join(json.dumps(item) for item in events) + "\n").encode("utf-8")
subprocess.run(["zstd", "-q", "-f", "-o", str(home / ".dsh/sessions/-tmp-demo/session-demo/session.v4.jsonl.zstd")],
               input=raw, check=True)
PY

[[ -x "$bin" ]] || fail "找不到可执行的 $bin"

output=$("$bin" --all --json) || fail "llmx 退出码非 0"
python3 - "$output" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
rows = payload["rows"]
# 日报按来源、模型分行：同一来源的不同模型各算各的费用。
by_model = {(row["source"], row["model"]): row for row in rows}
claude = by_model[("claude", "deepseek-flash")]
assert claude["requests"] == 2, claude
assert abs(claude["cost_peak"] - 10.04) < 1e-6, claude
assert abs(claude["cost_off"] - 5.0) < 1e-6, claude
assert claude["total_tokens"] == 5_000_000, claude
assert claude["api"] == "http://127.0.0.1:9000", claude

free = by_model[("opencode", "deepseek-v4.1-flash-free")]
assert free["cost"] == 0.0, free

oc_flash = by_model[("opencode", "deepseek-flash")]
assert abs(oc_flash["cost_off"] - 0.5) < 1e-6, oc_flash
assert oc_flash["api"] == "https://opencode.test/v1", oc_flash

# 无价模型单独一行，只有自己留空，不会把同来源的有价模型一起拖成 --。
oc_unknown = by_model[("opencode", "mystery-model")]
assert oc_unknown["cost"] is None and oc_unknown["unpriced"] == 1, oc_unknown

dsh = by_model[("dsh", "deepseek-flash")]
assert abs(dsh["cost_off"] - 1.0) < 1e-6, dsh
assert dsh["api"] == "http://127.0.0.1:9001/v1", dsh
# 合计只累加计得出来的行：claude 15.04 + opencode 0.5 + dsh 1.0。
assert abs(payload["totals"]["cost"] - 16.54) < 1e-6, payload["totals"]
assert payload["totals"]["total_tokens"] == 7_501_000, payload["totals"]
assert payload["unpriced_models"] == ["mystery-model"], payload["unpriced_models"]
print("ok - 按模型分行的峰谷费用")
PY

# 节假日把工作日高峰整段降为空闲价。
cat >"$tmp/holiday.toml" <<'EOF'
[peak]
holidays = ["2026-10-26"]
EOF
output=$("$bin" --all --json --config "$tmp/holiday.toml") || fail "带配置运行失败"
python3 - "$output" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
claude = next(row for row in payload["rows"] if row["source"] == "claude")
assert claude["cost_peak"] == 0, claude
assert abs(claude["cost_off"] - 10.02) < 1e-6, claude
print("ok - 节假日全天按空闲价")
PY

# 无价模型照样出表：它自己那行费用显示 --，同一行的有价模型照常给出金额。
table=$("$bin" --all) || fail "运行失败"
python3 - "$table" <<'PY' || exit 1
import sys
lines = sys.argv[1].splitlines()
row = next(line for line in lines if line.startswith("opencode") and "mystery-model" in line)
assert "--" in row and "¥" not in row, row
priced = next(line for line in lines if line.startswith("opencode") and "deepseek-flash" in line)
assert "¥" in priced, priced
# 表头带接口地址列，地址按各自配置解析。
assert "API 地址" in " ".join(lines[0].split()), lines[0]
assert any(line.startswith("claude") and "http://127.0.0.1:9000" in line for line in lines), lines
assert any(line.startswith("未计价模型") and "mystery-model" in line for line in lines), lines
print("ok - 无价模型单独一行，费用显示 --")
PY
err=$("$bin" --all 2>&1 >/dev/null) || fail "运行失败"
[[ -z "$err" ]] || fail "不该再往 stderr 写提示: $err"
ok 没有多余的 stderr 提示

# 接口地址随请求入库：换了地址，老记录保留原地址，只有新入库的用新地址。
api_home="$tmp/home3"
mkdir -p "$api_home/.claude/projects/-tmp-api"
printf '%s' '{"env": {"ANTHROPIC_BASE_URL": "http://127.0.0.1:9000"}}' >"$api_home/.claude/settings.json"
write_api_session() {
  python3 - "$api_home" "$1" "$2" <<'PY'
import json, sys
from pathlib import Path
home, session, stamp = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
lines = [
    {"type": "assistant", "timestamp": stamp, "sessionId": session,
     "cwd": "/tmp/api", "message": {"id": f"msg-{session}", "model": "deepseek-flash",
     "usage": {"input_tokens": 1000, "cache_read_input_tokens": 0,
               "cache_creation_input_tokens": 0, "output_tokens": 0}}},
]
path = home / ".claude/projects/-tmp-api" / f"{session}.jsonl"
path.write_text("\n".join(json.dumps(item) for item in lines) + "\n", encoding="utf-8")
PY
}
write_api_session sess-old "2026-10-29T01:00:00.000Z"
HOME="$api_home" "$bin" --all --json >/dev/null || fail "接口地址测试首次入库失败"
cat >"$tmp/apis.toml" <<'EOF'
[apis]
anthropic = "http://relay.local/anthropic"
EOF
write_api_session sess-new "2026-10-29T02:00:00.000Z"
output=$(HOME="$api_home" "$bin" --all --json --config "$tmp/apis.toml") || fail "带 [apis] 配置运行失败"
python3 - "$output" "$api_home" <<'PY' || exit 1
import json, sqlite3, sys
from pathlib import Path
rows = json.loads(sys.argv[1])["rows"]
by_api = {row["api"]: row["requests"] for row in rows}
assert by_api.get("http://127.0.0.1:9000") == 1, rows
assert by_api.get("http://relay.local/anthropic") == 1, rows
# 地址确实落在账本里，老记录没被后来的配置改写。
db = Path(sys.argv[2]) / ".cache/llmx/usage.db"
with sqlite3.connect(db) as con:
    stored = dict(con.execute("select session, api from request").fetchall())
assert stored == {
    "sess-old": "http://127.0.0.1:9000",
    "sess-new": "http://relay.local/anthropic",
}, stored
print("ok - 接口地址随请求入库，换配置不改老记录")
PY

# 来源过滤与日期过滤。
output=$("$bin" --all --json -s claude) || fail "来源过滤失败"
python3 - "$output" <<'PY' || exit 1
import json, sys
rows = json.loads(sys.argv[1])["rows"]
assert {row["source"] for row in rows} == {"claude"}, rows
print("ok - 来源过滤")
PY

output=$("$bin" --json --since 2026-10-28 --until 2026-10-28) || fail "日期过滤失败"
python3 - "$output" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
assert [row["date"] for row in payload["rows"]] == ["2026-10-28"], payload["rows"]
print("ok - 日期过滤")
PY

# 价格表 JSON。
output=$("$bin" prices --json) || fail "prices 失败"
python3 - "$output" <<'PY' || exit 1
import json, sys
models = json.loads(sys.argv[1])["models"]
flash = models["deepseek-flash"]
assert flash["off"]["hit"] == 0.02 and flash["peak"]["miss"] == 2.0, flash
print("ok - 价格表")
PY

# 会话表要带来源；顺带验证中文宽度对齐不报错。
session_out=$("$bin" session --all) || fail "session 命令失败"
[[ "$session_out" == *"claude"* ]] || fail "会话表缺少来源列"
ok 会话表带来源
"$bin" hour --all >/dev/null || fail "hour 命令失败"
session_json=$("$bin" session --all --json) || fail "session --json 失败"
python3 - "$session_json" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
rows = payload["rows"]
assert rows, payload
row = next(item for item in rows if item["cost"] is not None)
assert abs(row["cost"] - sum(row[key] for key in (
    "cost_input", "cost_cache_read", "cost_cache_write", "cost_output"))) < 1e-8, row
print("ok - 会话费用构成")
PY
project_out=$("$bin" project --all) || fail "project 命令失败"
[[ "$project_out" == *"项目"* && "$project_out" == *"demo"* ]] || fail "项目表缺少项目列或目录名"
ok session、hour 与 project 命令

# 按 API 汇总：每个地址一组，组内再按来源、模型分行，合计与日报一致。
api_out=$("$bin" api --all) || fail "api 命令失败"
[[ "$api_out" == *"API 地址"* && "$api_out" == *"http://127.0.0.1:9000"* ]] ||
  fail "API 表缺少地址列或地址值"
api_json=$("$bin" api --all --json) || fail "api --json 失败"
daily_json=$("$bin" --all --json) || fail "日报 --json 失败"
python3 - "$api_json" "$daily_json" <<'PY' || exit 1
import json, sys
api = json.loads(sys.argv[1])
daily = json.loads(sys.argv[2])
rows = api["rows"]
assert api["command"] == "api" and rows, api
assert all(row["api"] for row in rows), rows[0]
keys = [(row["api"], row["source"], row["model"]) for row in rows]
assert len(keys) == len(set(keys)), keys
# 只换分组方式，请求数与 token 总量应与日报完全相同。
for key in ("requests", "total_tokens"):
    assert api["totals"][key] == daily["totals"][key], (key, api["totals"], daily["totals"])
assert abs(api["totals"]["cost"] - daily["totals"]["cost"]) < 1e-8, api["totals"]
print("ok - 按 API 汇总")
PY

# 同一会话用过两个模型时，会话表按模型分成两行。
session_json=$("$bin" session --all --json) || fail "session --json 失败"
python3 - "$session_json" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
rows = payload["rows"]
sess = [row for row in rows if row["session"] == "ses-oc2"]
assert {row["model"] for row in sess} == {"deepseek-flash", "mystery-model"}, sess
# 缓存指标：命中率与节省金额都跟着行与合计一起给出。
assert 0 < payload["totals"]["cache_hit"] <= 1, payload["totals"]
assert payload["totals"]["cache_saved"] > 0, payload["totals"]
assert all("cache_hit" in row and "cache_saved" in row for row in rows), rows[0]
print("ok - 同一会话按模型分行，缓存指标齐全")
PY

# 账本：删掉 Claude 的会话文件后，统计仍从账本出数，数字与删除前一致。
[[ -f "$HOME/.cache/llmx/usage.db" ]] || fail "首次运行没建账本"
rm -f "$HOME/.claude/projects/-tmp-demo/sess-claude.jsonl"
rm -f "$HOME/.cache/llmx/cache/claude.json"
output=$("$bin" --all --json) || fail "删掉会话后运行失败"
python3 - "$output" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
claude = [row for row in payload["rows"] if row["source"] == "claude"]
assert len(claude) == 1, claude
assert claude[0]["date"] == "2026-10-26" and claude[0]["model"] == "deepseek-flash", claude[0]
assert claude[0]["requests"] == 2, claude[0]
# 删除前后数字一致，合计不变。
assert abs(payload["totals"]["cost"] - 16.54) < 1e-6, payload["totals"]
assert payload["totals"]["total_tokens"] == 7_501_000, payload["totals"]
print("ok - 被删会话仍从账本统计")
PY

# 查窄范围不能顺手删掉范围外的账本记录：账本只追加。
"$bin" daily --since 2026-10-27 --until 2026-10-27 >/dev/null || fail "窄范围查询失败"
kept=$("$bin" --all --json) || fail "窄范围查询后全量读取失败"
python3 - "$kept" <<'PY' || exit 1
import json, sys
rows = json.loads(sys.argv[1])["rows"]
claude = [row for row in rows if row["source"] == "claude"]
assert claude and claude[0]["date"] == "2026-10-26", rows
print("ok - 窄范围查询保留范围外的账本记录")
PY

table=$("$bin" --all) || fail "删掉会话后出表失败"
python3 - "$table" <<'PY' || exit 1
import sys
lines = sys.argv[1].splitlines()
assert any(line.startswith("claude") for line in lines), lines[:3]
assert "出处" not in lines[0], lines[0]
print("ok - 表里不再区分来路")
PY

# 账本里的记录也要按日期范围过滤：跨天会话只取范围内的那一天。
mkdir -p "$tmp/home2/.claude/projects/-tmp-span"
python3 - "$tmp/home2" <<'PY'
import json, sys
from pathlib import Path
home = Path(sys.argv[1])
lines = [
    {"type": "assistant", "timestamp": "2026-10-26T01:00:00.000Z", "sessionId": "sess-span",
     "cwd": "/tmp/span", "message": {"id": "span-a", "model": "deepseek-flash",
     "usage": {"input_tokens": 1000000, "cache_read_input_tokens": 0,
               "cache_creation_input_tokens": 0, "output_tokens": 0}}},
    {"type": "assistant", "timestamp": "2026-10-27T05:00:00.000Z", "sessionId": "sess-span",
     "cwd": "/tmp/span", "message": {"id": "span-b", "model": "deepseek-flash",
     "usage": {"input_tokens": 1000000, "cache_read_input_tokens": 0,
               "cache_creation_input_tokens": 0, "output_tokens": 0}}},
]
(home / ".claude/projects/-tmp-span/sess-span.jsonl").write_text(
    "\n".join(json.dumps(item) for item in lines) + "\n", encoding="utf-8")
PY
HOME="$tmp/home2" "$bin" --all >/dev/null || fail "跨天会话首次入账失败"
rm -f "$tmp/home2/.claude/projects/-tmp-span/sess-span.jsonl"
rm -f "$tmp/home2/.cache/llmx/cache/claude.json"
# 只查 10-27；账本里 10-26 那条也必须被范围挡掉。
span=$(HOME="$tmp/home2" "$bin" hour --since 2026-10-27 --until 2026-10-27 --json) ||
  fail "跨天范围查询失败"
python3 - "$span" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
rows = payload["rows"]
assert rows and sum(row["requests"] for row in rows) == 1, payload
assert [row["hour"] for row in rows] == [13], rows
print("ok - 账本记录按日期范围过滤")
PY

# 同一份数据再跑两遍，账本不会重复累加。
first=$("$bin" --all --json) || fail "第二次运行失败"
second=$("$bin" --all --json) || fail "第三次运行失败"
[[ "$first" == "$second" ]] || fail "多次运行数字不一致"
ok 重复运行数字稳定

# 增量入库：账本里某个来源的记录被清掉后，即使会话文件没变，也要按来源补回来。
python3 - "$HOME/.cache/llmx/usage.db" <<'PY' || exit 1
import sqlite3, sys
con = sqlite3.connect(sys.argv[1])
con.execute("delete from request where source = 'opencode'")
con.commit()
PY
seeded=$("$bin" --all --json) || fail "账本缺来源后运行失败"
python3 - "$seeded" "$HOME/.cache/llmx/usage.db" <<'PY' || exit 1
import json, sqlite3, sys
payload = json.loads(sys.argv[1])
assert [row for row in payload["rows"] if row["source"] == "opencode"], payload["rows"]
con = sqlite3.connect(sys.argv[2])
assert con.execute("select count(*) from request where source = 'opencode'").fetchone()[0] > 0
print("ok - 账本缺来源时按来源补入库")
PY

# llmx db status 能看到账本内容，db import 重复导入不翻倍。
status=$("$bin" db status) || fail "db status 失败"
[[ "$status" == *"请求"* ]] || fail "db status 输出不对: $status"
ok db status

before=$("$bin" --all --json) || fail "导入前运行失败"
import_out=$("$bin" db import --json) || fail "db import 失败"
after=$("$bin" --all --json) || fail "导入后运行失败"
[[ "$before" == "$after" ]] || fail "db import 后数字变了"
python3 - "$import_out" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
assert payload["records"] >= payload["added"] >= 0, payload
print("ok - db import 不重复计入")
PY

# 会话文件变短（被重写）时账本只追加，记过的请求照样算数。
python3 - "$HOME" <<'PY' || exit 1
import json, sys
from pathlib import Path
home = Path(sys.argv[1])
path = home / ".claude/projects/-tmp-demo/sess-claude.jsonl"
lines = [
    {"type": "assistant", "timestamp": "2026-10-26T01:00:00.000Z", "sessionId": "sess-claude",
     "cwd": "/tmp/demo", "message": {"id": "msg-a", "model": "deepseek-flash",
     "usage": {"input_tokens": 1000000, "cache_read_input_tokens": 1000000,
               "cache_creation_input_tokens": 0, "output_tokens": 1000000}}},
]
path.write_text("\n".join(json.dumps(item) for item in lines) + "\n", encoding="utf-8")
PY
output=$("$bin" --all --json) || fail "会话变短后运行失败"
python3 - "$output" <<'PY' || exit 1
import json, sys
payload = json.loads(sys.argv[1])
claude = [row for row in payload["rows"] if row["source"] == "claude"]
assert len(claude) == 1 and claude[0]["requests"] == 2, claude
assert payload["totals"]["total_tokens"] == 7_501_000, payload["totals"]
assert abs(payload["totals"]["cost"] - 16.54) < 1e-6, payload["totals"]
print("ok - 会话变短不影响已记账的统计")
PY

# mimo 只有实时推理价，不分峰谷：两档同价，金额按 miss 价算。
output=$("$bin" prices --json) || fail "prices 失败"
python3 - "$output" <<'PY' || exit 1
import json, sys
models = json.loads(sys.argv[1])["models"]
flash = models["mimo-v2.6-flash"]
assert flash["off"] == flash["peak"] == {"hit": 0.02, "miss": 1.0, "output": 2.0}, flash
assert models["mimo-v2.6-pro"]["peak"]["miss"] == 3.0, models["mimo-v2.6-pro"]
assert models["mimo-v2.6-pro-ultraspeed"]["off"]["output"] == 60.0
print("ok - mimo 实时价")
PY

# opencode 的配置文件允许注释，剥注释后再解析。
PYTHONPATH="$repo/llmx/src" python3 - <<'PY' || exit 1
import json
from llmx.api import _strip_jsonc

text = '{\n // 行注释\n "a": "// 不是注释", /* 块注释 */\n "b": 1\n}'
assert json.loads(_strip_jsonc(text)) == {"a": "// 不是注释", "b": 1}
print("ok - 剥离 JSONC 注释")
PY

# 直连计价函数：高峰与空闲时段金额相同，输入按 miss 价。
PYTHONPATH="$repo/llmx/src" python3 - <<'PY' || exit 1
from datetime import datetime, timezone
from llmx.model import Usage
from llmx.pricing import PriceBook

book = PriceBook()
usage = Usage(input=1_000_000)
peak = datetime(2026, 11, 5, 3, 0, tzinfo=timezone.utc)   # 北京 11:00，高峰
off = datetime(2026, 11, 5, 13, 0, tzinfo=timezone.utc)    # 北京 21:00，空闲
assert abs(book.cost("mimo-v2.6-flash", usage, peak) - 1.0) < 1e-9
assert book.cost("mimo-v2.6-flash", usage, off) == book.cost("mimo-v2.6-flash", usage, peak)
assert abs(book.cost("mimo-v2.6-pro", usage, peak) - 3.0) < 1e-9
assert abs(book.cost("mimo-v2.6-pro-ultraspeed", usage, peak) - 30.0) < 1e-9
print("ok - mimo 不分峰谷")
PY

# 菜单在非终端下退回编号输入：全历史、只勾 claude 与 dsh，看完选回主菜单，然后退出。
printf '1\n5\n1 3\n1\n8\n' | "$bin" menu >"$tmp/menu.out" 2>"$tmp/menu.err" || fail "菜单退出码非 0"
grep -q '^claude' "$tmp/menu.out" || fail "菜单输出缺少 claude"
grep -q '^dsh' "$tmp/menu.out" || fail "菜单输出缺少 dsh"
grep -q '^opencode' "$tmp/menu.out" && fail "菜单没有排除 opencode"
ok 菜单按来源过滤

# --watch 原地刷新：没有终端时按 LLMX_WATCH_FRAMES 连出几帧，每帧都是整张表。
LLMX_WATCH_FRAMES=2 "$bin" daily --days 90 --watch 1 >"$tmp/watch.out" 2>"$tmp/watch.err" ||
  fail "--watch 退出码非 0"
[[ $(grep -c '^来源' "$tmp/watch.out") -eq 2 ]] || fail "--watch 没有连出两帧"
grep -q '每 1 秒一次' "$tmp/watch.out" || fail "--watch 帧尾没有刷新时间"
grep -q '^合计' "$tmp/watch.out" || fail "--watch 帧里没有合计"
ok --watch 连出整帧

LLMX_WATCH_FRAMES=1 "$bin" --watch 3 --days 90 daily >"$tmp/watch2.out" 2>&1 ||
  fail "--watch 写在子命令前面时不认"
grep -q '每 3 秒一次' "$tmp/watch2.out" || fail "子命令前面的秒数没生效"
ok --watch 写在子命令前面

"$bin" daily --watch 0 >/dev/null 2>"$tmp/watch3.err" && fail "--watch 0 没有报错"
grep -q '秒数至少为 1' "$tmp/watch3.err" || fail "--watch 0 的提示不对"
"$bin" daily --all --watch >/dev/null 2>"$tmp/watch4.err" && fail "--all 配 --watch 没有报错"
grep -q '去掉 --all' "$tmp/watch4.err" || fail "--all 配 --watch 的提示不对"
ok --watch 拦住写错的参数

# 网页界面：写错的参数要拦住；默认绑所有网卡，本机地址总要给出来。
"$bin" web >/dev/null 2>&1 && fail "接管道时没报错"
"$bin" web --port 70000 >/dev/null 2>"$tmp/web1.err" && fail "--port 越界没报错"
grep -q '0 到 65535' "$tmp/web1.err" || fail "--port 的提示不对: $(cat "$tmp/web1.err")"
"$bin" web --host example.com >/dev/null 2>&1 && fail "非 IP 的主机名没报错"
ok web 拦住写错的参数

# 起一个真服务，拿到的数据要和 llmx --json 完全一样。
"$bin" web --json --port 0 >"$tmp/web.json" 2>"$tmp/web.err" &
web_pid=$!
for _ in $(seq 50); do
  grep -q '"url"' "$tmp/web.json" 2>/dev/null && break
  sleep 0.1
done
if ! grep -q '"url"' "$tmp/web.json" 2>/dev/null; then
  kill "$web_pid" 2>/dev/null
  fail "web 没有打出地址: $(cat "$tmp/web.err")"
fi
"$bin" --days 90 --json >"$tmp/web-cli.json" || fail "取命令行基准失败"
if ! python3 - "$tmp/web.json" "$tmp/web-cli.json" <<'PY'
import json, re, sys
from urllib.error import HTTPError
from urllib.request import urlopen

web = json.load(open(sys.argv[1]))
base = web["url"].rstrip("/")
cli = json.load(open(sys.argv[2]))

# 默认绑所有网卡，局域网里能打开；同时要给出本机地址。
assert web["host"] == "0.0.0.0", web
assert web["local"].startswith("http://127.0.0.1:"), web
assert base.endswith(":%d" % web["port"]), web


def get(path):
    with urlopen(base + path, timeout=60) as res:
        return res, res.read()


res, raw = get("/")
assert res.status == 200 and "text/html" in res.headers["Content-Type"], res.headers
assert "<title>llmx</title>" in raw.decode("utf-8"), raw[:200]
assert res.headers["Cache-Control"] == "no-cache", res.headers
# 页面是 vite 打包出来的；从首页里取出实际引用的地址再逐个取一遍。
assets = re.findall(r'(?:src|href)="\.(/assets/[^"]+)"', raw.decode("utf-8"))
assert len(assets) >= 2, assets
for path in assets:
    res, _ = get(path)
    assert res.status == 200, (path, res.status)
    assert res.headers["Cache-Control"] == "no-cache", (path, res.headers)
    kind = "javascript" if path.endswith(".js") else "text/css"
    assert kind in res.headers["Content-Type"], (path, res.headers)

# 前端是单页应用，深链接与不存在的非接口路径都回首页，由页面自己按地址栏还原视图。
for path in ("/?command=hour&range=all", "/nope"):
    res, page_html = get(path)
    assert res.status == 200 and '<div id="app">' in page_html.decode("utf-8"), path

# 不能顺着 ../ 读到源码目录里去。
res, page_html = get("/../pyproject.toml")
assert res.status == 200 and '<div id="app">' in page_html.decode("utf-8"), res.headers

res, raw = get("/api/usage?command=daily&days=90")
assert res.headers["Cache-Control"] == "no-store", res.headers
page = json.loads(raw)
assert page["command"] == "daily", page
assert page["rows"] == cli["rows"], (page["rows"], cli["rows"])
assert page["totals"] == cli["totals"], page["totals"]
# 页面不再下发没人用的采集时间与账本路径。
assert "now" not in page and "store" not in page, page

page = json.loads(get("/api/usage?command=session&days=90&source=dsh")[1])
assert page["command"] == "session" and page["rows"], page
assert {row["source"] for row in page["rows"]} == {"dsh"}, page["rows"]
row = next(item for item in page["rows"] if item["cost"] is not None)
assert abs(row["cost"] - sum(row[key] for key in (
    "cost_input", "cost_cache_read", "cost_cache_write", "cost_output"))) < 1e-8, row

page = json.loads(get("/api/usage?command=hour&days=90")[1])
assert page["command"] == "hour" and page["rows"], page

page = json.loads(get("/api/usage?command=project&days=90")[1])
assert page["command"] == "project" and page["rows"], page
assert {row["project"] for row in page["rows"]} >= {"demo"}, page["rows"]

page = json.loads(get("/api/usage?command=api&days=90")[1])
assert page["command"] == "api" and page["rows"], page
assert {row["api"] for row in page["rows"]} == {
    "http://127.0.0.1:9000", "https://opencode.test/v1", "http://127.0.0.1:9001/v1"
}, page["rows"]

price = json.loads(get("/api/prices")[1])
assert price["models"]["deepseek-flash"]["off"]["hit"] == 0.02, price

# 全部历史：all=1 不要再回落到默认 14 天。
page = json.loads(get("/api/usage?command=daily&all=1")[1])
assert page["since"] is None and page["until"] is None, page
assert page["rows"], page

for path, status in (("/api/usage?command=bogus", 400), ("/api/usage?command=daily&days=x", 400), ("/api/nope", 404)):
    try:
        get(path)
    except HTTPError as exc:
        assert exc.code == status, (path, exc.code)
        assert "error" in json.loads(exc.read()), path
    else:
        raise AssertionError(f"{path} 应该返回 {status}")
print("ok - 网页接口与 llmx --json 同源")
PY
then
  kill "$web_pid" 2>/dev/null
  fail "网页接口检查没通过"
fi
kill "$web_pid" 2>/dev/null
wait "$web_pid" 2>/dev/null

# 改了设置文件里的 ANTHROPIC_BASE_URL，已入库记录的接口地址不会被改写。
"$bin" web --json --port 0 >"$tmp/web-reload.json" 2>"$tmp/web-reload.err" &
web_pid=$!
for _ in $(seq 50); do
  grep -q '"url"' "$tmp/web-reload.json" 2>/dev/null && break
  sleep 0.1
done
if ! grep -q '"url"' "$tmp/web-reload.json" 2>/dev/null; then
  kill "$web_pid" 2>/dev/null
  fail "web 没有打出地址: $(cat "$tmp/web-reload.err")"
fi
if ! python3 - "$tmp/web-reload.json" "$HOME" <<'PY'
import json, sys
from pathlib import Path
from urllib.request import urlopen

web = json.load(open(sys.argv[1]))
home = Path(sys.argv[2])
base = web["url"].rstrip("/")

def claude_api():
    with urlopen(base + "/api/usage?command=daily&days=90", timeout=60) as res:
        rows = json.loads(res.read())["rows"]
    return next(row["api"] for row in rows if row["source"] == "claude")

assert claude_api() == "http://127.0.0.1:9000", claude_api()
(home / ".claude/settings.json").write_text(
    json.dumps({"env": {"ANTHROPIC_BASE_URL": "http://127.0.0.1:9002"}}), encoding="utf-8")
# 接口地址随请求入库，改配置不会改写已经入库的记录。
assert claude_api() == "http://127.0.0.1:9000", claude_api()
(home / ".claude/settings.json").write_text(
    json.dumps({"env": {"ANTHROPIC_BASE_URL": "http://127.0.0.1:9000"}}), encoding="utf-8")
print("ok - 改接口配置不改写已入库的地址")
PY
then
  kill "$web_pid" 2>/dev/null
  fail "网页改写了已入库的接口地址"
fi
kill "$web_pid" 2>/dev/null
wait "$web_pid" 2>/dev/null

# 网页走 SSE：连上先推一条，之后按间隔推；接口地址按入库时的那份，不随设置文件变。
"$bin" web --json --port 0 >"$tmp/web-sse.json" 2>"$tmp/web-sse.err" &
web_pid=$!
for _ in $(seq 50); do
  grep -q '"url"' "$tmp/web-sse.json" 2>/dev/null && break
  sleep 0.1
done
if ! grep -q '"url"' "$tmp/web-sse.json" 2>/dev/null; then
  kill "$web_pid" 2>/dev/null
  fail "web 没有打出地址: $(cat "$tmp/web-sse.err")"
fi
if ! python3 - "$tmp/web-sse.json" "$HOME" <<'PY'
import json, sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

web = json.load(open(sys.argv[1]))
home = Path(sys.argv[2])
base = web["url"].rstrip("/")

def read_usage(stream):
    event, data = None, []
    while True:
        line = stream.readline().decode("utf-8")
        assert line, "流提前结束"
        line = line.rstrip("\r\n")
        if not line:
            if event == "usage":
                return json.loads("\n".join(data))
            event, data = None, []
        elif line.startswith("event: "):
            event = line[7:]
        elif line.startswith("data: "):
            data.append(line[6:])

res = urlopen(base + "/api/usage/stream?command=daily&days=90&every=1", timeout=60)
assert "text/event-stream" in res.headers["Content-Type"], res.headers
first = read_usage(res)
claude = next(row for row in first["rows"] if row["source"] == "claude")
assert claude["api"] == "http://127.0.0.1:9000", claude

(home / ".claude/settings.json").write_text(
    json.dumps({"env": {"ANTHROPIC_BASE_URL": "http://127.0.0.1:9003"}}), encoding="utf-8")
# 数据没变时流上不再重发同一份；改配置后重新取一次，老记录仍保留入库时的地址。
second = json.loads(urlopen(base + "/api/usage?command=daily&days=90", timeout=60).read())
claude = next(row for row in second["rows"] if row["source"] == "claude")
assert claude["api"] == "http://127.0.0.1:9000", claude
res.close()
(home / ".claude/settings.json").write_text(
    json.dumps({"env": {"ANTHROPIC_BASE_URL": "http://127.0.0.1:9000"}}), encoding="utf-8")

for path, status in (("/api/usage/stream?command=bogus", 400), ("/api/usage/stream?every=0", 400)):
    try:
        urlopen(base + path, timeout=60)
    except HTTPError as exc:
        assert exc.code == status, (path, exc.code)
        assert "error" in json.loads(exc.read()), path
    else:
        raise AssertionError(f"{path} 应该返回 {status}")
print("ok - 网页 SSE 推送")
PY
then
  kill "$web_pid" 2>/dev/null
  fail "网页 SSE 检查没通过"
fi
kill "$web_pid" 2>/dev/null
wait "$web_pid" 2>/dev/null

# 主菜单回车取消，退出码是 3。
printf '' | "$bin" menu >/dev/null 2>&1
[[ $? -eq 3 ]] || fail "取消菜单的退出码不是 3"
ok 取消菜单返回 3

for test_file in "$repo"/llmx/tests/test_*.py; do
  python3 "$test_file" >/dev/null 2>&1 || fail "单元测试 $(basename "$test_file") 未通过"
done
ok 单元测试

if grep -q 'ui_pause' "$repo/llmx/lib/llmx-tui.sh" &&
  ! grep -q 'IFS= read -r key' "$repo/llmx/lib/llmx-tui.sh"; then
  ok 'llmx 用 bash-tui 的暂停'
else
  fail 'llmx 仍自行处理按键'
fi

printf '\n全部通过\n'
