# @Author: Himmeltala
# @Date: 2026-10-30 09:54:58
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\lib\llmx-tui.sh
# @Description: 

# llmx 交互界面：选报表、统计范围与来源，再调 Python 出表。
# 报表打印到终端而不是画在界面里，宽表不丢列，退出后还能翻回滚。

# 界面组件来自 bash-tui，路径由仓库根下的 tui-path.sh 定位。
if ! source "${BASH_SOURCE[0]%/*}/../../lib/shell-shared/commons/tui-path.sh"; then
  return 1
fi

# 三个标准流都连着终端才画界面，否则 ui_* 自动退回编号输入。
_llmx_report() {
  local command=$1
  shift
  "${LLMX_PYTHON:-python3}" -m llmx "$command" "$@"
}

_llmx_menu_command() {
  ui_menu_named 'llmx' '看哪一类报表' \
    daily '按日汇总：每天每个来源的每个模型、每个接口一行' \
    session '按会话汇总：每个会话的每个模型、每个接口一行' \
    hour '按小时汇总：各时段中每个模型、每个接口的用量' \
    project '按项目汇总：每个项目的每个模型、每个接口一行' \
    api '按 API 汇总：每个接口地址下每个来源、模型一行' \
    prices '价格表：模型单价与峰谷时段' \
    db '用量账本：存了多少、覆盖到哪天' \
    quit '退出'
}

_llmx_menu_range() {
  ui_menu_named 'llmx · 统计范围' '看哪段时间' \
    today '今天' \
    week '近 7 天' \
    fortnight '近 14 天' \
    month '近 30 天' \
    all '全部历史' \
    custom '自定义起止日期'
}

# 报表出完之后问一次要不要盯着看：一直刷新的话就不再回菜单，看完按 q 退出。
_llmx_menu_live() {
  ui_menu_named 'llmx · 看完了' '就这么看，还是盯着刷新' \
    keep '看完，回主菜单' \
    live '盯着刷新：每 5 秒原地重画一次'
}

_LLMX_RANGE=()
_llmx_custom_range() {
  local since='' until=''
  since=$(ui_input 'llmx · 起始日期' '起始日期，格式 YYYY-MM-DD，留空表示不限' '') || return 1
  until=$(ui_input 'llmx · 结束日期' '结束日期，格式 YYYY-MM-DD，留空表示不限' '') || return 1
  _LLMX_RANGE=(--since "$since" --until "$until")
  return 0
}

_llmx_menu_sources() {
  ui_checklist 'llmx · 来源' '空格勾选，回车确认' \
    claude 'Claude Code' ON \
    opencode 'opencode' ON \
    dsh 'DeepSeek Harness' ON
}

# 一次报表：先选范围再勾来源。取消或没勾来源都回主菜单，返回 1 表示看完选择退出。
_llmx_view() {
  local command=$1 choice=''
  local -a args=()

  choice=$(_llmx_menu_range) || return 0
  case "$choice" in
    today) args=(--days 1) ;;
    week) args=(--days 7) ;;
    fortnight) args=(--days 14) ;;
    month) args=(--days 30) ;;
    all) args=(--all) ;;
    custom)
      _llmx_custom_range || return 0
      args=("${_LLMX_RANGE[@]}")
      ;;
    *) return 0 ;;
  esac

  local out='' rc=0 source=''
  out=$(_llmx_menu_sources) || rc=$?
  if ((rc != 0)); then
    ((rc == TUI_EMPTY)) && printf '没有勾选来源，回到菜单。\n' >&2
    return 0
  fi
  while IFS= read -r source; do
    [[ -n $source ]] && args+=(-s "$source")
  done <<< "$out"

  printf '统计中…\n\n' >&2
  # 第一次照常出表，选"全部历史"时第一屏也还是全量；接着按需原地刷新。
  _llmx_report "$command" "${args[@]}" || return 1

  case "$(_llmx_menu_live)" in
    live) ;;
    *) ui_pause '任意键回到菜单，q 退出' || return 1; return 0 ;;
  esac
  # --all 的整张表放不进一屏，盯着刷新时换成最近 14 天。
  local -a live_args=()
  local seen=0 item=''
  for item in "${args[@]}"; do
    if [[ $item == --all ]]; then
      live_args+=(--days 14)
      seen=1
    else
      live_args+=("$item")
    fi
  done
  ((seen == 0)) && live_args=("${args[@]}")
  printf '\n\n盯着刷新，按 q 退出。\n' >&2
  _llmx_report "$command" "${live_args[@]}" --watch
  return 1
}

# 主菜单取消时按仓库惯例以 3 退出。
readonly LLMX_EXIT_CANCEL=3

# 主循环：报表看完回菜单，只有选退出、看完按 q 或主菜单取消才离开。
llmx_tui() {
  ui_detect
  local choice=''
  while :; do
    choice=$(_llmx_menu_command) || return "$LLMX_EXIT_CANCEL"
    case "$choice" in
      daily | session | hour | project | api) _llmx_view "$choice" || return 0 ;;
      prices) _llmx_report prices; ui_pause '任意键回到菜单，q 退出' || return 0 ;;
      db) _llmx_report db status; ui_pause '任意键回到菜单，q 退出' || return 0 ;;
      quit) return 0 ;;
    esac
  done
}
