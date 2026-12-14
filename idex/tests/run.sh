#!/usr/bin/env bash
# @Author: Himmeltala
# @Date: 2026-11-26 09:32:16
# @LastEditors: Himmeltala
# @LastEditTime: 2026-11-26 09:32:16
# @FilePath: \idex\tests\run.sh
# @Description: idex 回归：SVN / Git 查询、接口与命令行用法检查。

# idex 回归：临时 SVN / Git 仓库上的查询与接口，加上命令行的用法检查。
set -uo pipefail
repo=$(cd "${BASH_SOURCE[0]%/*}/.." && pwd)
idex="$repo/bin/idex"
fail=0
ok() { printf 'ok - %s\n' "$*"; }
bad() { printf 'FAIL - %s\n' "$*" >&2; fail=1; }

# python 侧：每条用例打一行，失败时把 unittest 的尾巴贴出来。
for suite in test_svn.py test_git.py test_browse_ops.py test_web_state.py test_web_groups.py test_web_metrics.py test_plain_dir.py test_jvm_engine.py test_jvm_store.py test_jvm_runs.py test_node_engine.py test_node_service.py test_node_detect.py test_web_node_routes.py test_web_jvm_routes.py test_web_scan.py test_web_tools.py test_web_tool_detect.py test_web_tool_wiring.py test_browse_compress.py test_office_converter.py test_web_logs.py test_terminal.py test_lsp.py test_extension_host.py test_settings_schema.py test_markdown_docx.py; do
  out=$(python3 -I "$repo/tests/$suite" -v 2>&1)
  rc=$?
  while IFS= read -r line; do
    case "$line" in
      *' ... ok') ok "${line% ... ok}" ;;
      *' ... FAIL'|*' ... ERROR') bad "${line% ... *}" ;;
    esac
  done <<<"$out"
  if ((rc != 0)); then
    printf '%s\n' "$out" | tail -n 20 >&2
    bad "$suite 用例没有全过"
  fi
done

"$idex" --help >/dev/null 2>&1 && ok '--help 正常' || bad '--help 失败'
if "$idex" --no-such-option >/dev/null 2>&1; then
  bad '未知选项没有报错'
else
  code=$?
  ((code == 2)) && ok '未知选项退 2' || bad "未知选项退了 $code"
fi

((fail)) && exit 1
printf '全部通过\n'
