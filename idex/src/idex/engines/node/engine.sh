#!/usr/bin/env bash
# @Author: Himmeltala
# @Date: 2026-11-26 09:32:16
# @LastEditors: Himmeltala
# @LastEditTime: 2026-11-26 09:32:16
# @FilePath: \idex\src\idex\engines\node\engine.sh
# @Description: Node 引擎的状态文件与目录锁，idex 通过管道发请求。

# Node 引擎：扫描与执行由 node.sh / exec.sh 负责，状态文件与目录锁在这里；idex 通过管道发请求。
# 状态按行存、$FS 分列：bash 读写它不必管 JSON 转义，接口每轮请求现读现拼。
# 状态目录沿用 ~/.cache/nodex/web，旧状态文件不动。
# 脚本怎么找、命令怎么拼，与原来的命令行同源：同一批脚本、同一套参数，引擎与终端跑出来的结果一样。

set -uo pipefail

# 本文件在 <仓库>/idex/src/idex/engines/node/，向上五级是仓库根。
engine_dir=${BASH_SOURCE[0]%/*}
[[ "$engine_dir" == "${BASH_SOURCE[0]}" ]] && engine_dir='.'
engine_dir=$(cd "$engine_dir" && pwd)
readonly engine_dir
repo=$(cd "$engine_dir/../../../../.." && pwd)
readonly repo

# bash-tui 供扫描时的标签去重；共享层都在仓库根的 lib/shell-shared 下。
# shellcheck source=../../../../../lib/shell-shared/commons/tui-path.sh
if ! source "$repo"/lib/shell-shared/commons/tui-path.sh; then
  printf 'idex: 加载 bash-tui 失败，检查 BASH_TUI_DIR、同级检出或安装目录 vendor\n' >&2
  exit 1
fi

# 状态目录仍是 ~/.cache/nodex/web：base.sh 按 SHELL_TOOL 拼 CACHE_DIR，先设 nodex 再改回显示名。
SHELL_TOOL=nodex
# shellcheck source=../../../../../lib/shell-shared/commons/base.sh
source "$repo"/lib/shell-shared/commons/base.sh
SHELL_TOOL=idex
# shellcheck source=../../../../../lib/shell-shared/services/ui-records.sh
source "$repo"/lib/shell-shared/services/ui-records.sh
# shellcheck source=../../../../../lib/shell-shared/services/web-state.sh
source "$repo"/lib/shell-shared/services/web-state.sh

# 缺省值在这里定。停止时先 TERM，这么多秒还没退干净再 KILL。
RV_GRACE=15
# 已结束的运行记录最多留这么多条，多了从最旧的开始丢。
RUN_HISTORY_KEEP=200

readonly WEB_HOME="$CACHE_DIR/web"
readonly WEB_STATE_FILE="$WEB_HOME/state.tsv"
readonly WEB_LOCK_DIR="$WEB_HOME/lock"
# 锁目录里记一个持有者：拿锁的进程没了，这个锁就作废，不用等人来删。
readonly WEB_LOCK_PID="$WEB_LOCK_DIR/pid"
readonly WEB_PEND_FILE="$WEB_HOME/pending"
readonly WEB_LOG_DIR="$WEB_HOME/logs"
# 用户自己加的命令不在 package.json 里，单独存一份，每次扫描后重新挂回服务行。
# 每行：工作区|类型|脚本目录|名称|完整命令。
readonly WEB_CUSTOM_FILE="$WEB_HOME/custom.tsv"

# 状态行首列决定这是什么，读写两侧照这张表：
#   ws  |id|root|added
#   script |rel|ws|name
#   svc |id|ws|type|dir|rel|args|display|cmd|pm
#   run |id|ws|type|tag|dir|rel|display|module|args|cmd|pid|port|status|started|code|err
# run 的 status 取 starting、ready、exited、failed、stopped；pid 是它的会话号，也是进程组号。
readonly WS_KIND='ws' SVC_KIND='svc' SCRIPT_KIND='script' RUN_KIND='run'
readonly RUN_COL_PID=12 RUN_COL_PORT=13 RUN_COL_STATUS=14 RUN_COL_STARTED=15 RUN_COL_CODE=16 RUN_COL_ERR=17
# svc 行共 10 段：类型、服务 id，加下面这 8 个字段。
# 位置见这里，读写两侧都按它取。
readonly SVC_COL_DIR=5 SVC_COL_REL=6 SVC_COL_ARGS=7 SVC_COL_CMD=9 SVC_COL_PM=10
# 共享状态层按这张表判断一行该有几列；键是首列的类型。
declare -A WEB_STATE_WIDTHS=([ws]=4 [script]=4 [svc]=10 [run]=17)

for node_module in "$engine_dir"/node.sh "$engine_dir"/exec.sh; do
  # shellcheck source=/dev/null
  source "$node_module"
done
unset node_module

# 工作区

# 加工作区：往上找最外层声明了工作区的目录；已登记过的同一根只重扫，历史运行记录保留。
web_ws_add() {
  local root id dir=$1
  dir=$(cd "$dir" 2>/dev/null && pwd) || { web_fail "目录不存在：$dir" "$EXIT_USAGE"; return 1; }
  root=$(find_workspace_root "$dir") || { web_fail "$dir 及其上级都没有 package.json，不是 Node 项目" "$EXIT_USAGE"; return 1; }
  id=$(web_ws_id "$root")
  web_lock || { web_fail '状态文件被占用，稍后再试'; return 1; }
  web_state_load
  if web_locate "$WS_KIND" "$id"; then
    web_set 3 "$root" 4 "$(date +%s)"
  else
    STATE_LINES+=("$WS_KIND$FS$id$FS$root$FS$(date +%s)")
  fi
  web_state_save
  web_unlock
  web_ws_scan "$id"
}

# 删掉属于某个工作区的脚本行；它们的第 2 列是相对路径，按工作区 id 删的那支认不出来。
web_drop_ws() {
  local ws=$1 row keep=()
  for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
    case ${row%%"$FS"*} in
      "$SCRIPT_KIND") [[ "$(web_col "$row" 3)" == "$ws" ]] && continue ;;
    esac
    keep+=("$row")
  done
  STATE_LINES=("${keep[@]+"${keep[@]}"}")
}

# 扫描

# 一条服务行：类型、服务 id、工作区、动作、包目录、相对路径、参数、展示路径、展示命令、包管理器。
web_svc_line() {
  # 参数：工作区 id、动作、标签、包目录、相对路径、参数、展示路径、展示命令、包管理器。
  printf '%s\n' "$SVC_KIND$FS$1.$2.$3$FS$1$FS$2$FS$4$FS$5$FS$6$FS$7$FS$8$FS$9"
}

# 现扫一个工作区，结果逐行打到标准输出，不碰状态文件。
web_scan() {
  local id=$1 root=$2
  local rec tag dir rel args display cmdtext name

  prepare_scripts "$root"

  while IFS= read -r rec; do
    IFS="$FS" read -r tag dir rel args display cmdtext <<<"$rec"
    web_svc_line "$id" dev "$tag" "$dir" "$rel" "$args" "$display" "$cmdtext" "$NODE_PM"
  done < <(collect_dev | shell_assign_tags)

  while IFS= read -r rec; do
    IFS="$FS" read -r tag dir rel args display cmdtext <<<"$rec"
    web_svc_line "$id" build "$tag" "$dir" "$rel" "$args" "$display" "$cmdtext" "$NODE_PM"
  done < <(collect_build | shell_assign_tags)

  while IFS= read -r rec; do
    IFS="$FS" read -r tag dir rel args display cmdtext <<<"$rec"
    web_svc_line "$id" script "$tag" "$dir" "$rel" "$args" "$display" "$cmdtext" "$NODE_PM"
  done < <(collect_script | shell_assign_tags)

  while IFS= read -r rec; do
    IFS="$FS" read -r tag dir rel args display cmdtext <<<"$rec"
    web_svc_line "$id" install "$tag" "$dir" "$rel" "$args" "$display" "$cmdtext" "$NODE_PM"
  done < <(collect_install | shell_assign_tags)

  for rel in "${NODE_SCRIPTS[@]}"; do
    name=${SCRIPT_NAME[$rel]}
    printf '%s\n' "$SCRIPT_KIND$FS$rel$FS$id$FS$name"
  done
  return 0
}

# 老状态里存的是包管理器后面的那一截，补成完整命令；新写入的参数本来就是完整命令。
web_legacy_args() {
  local type=$1 pm=$2 args=$3
  case "$type" in
    dev|build)
      if [[ "$args" == 'run '* ]]; then printf '%s\n' "$pm $args"; else printf '%s\n' "$args"; fi
      ;;
    install)
      case "$args" in
        'install'|'install '*|'--filter '*|'workspace '*) printf '%s\n' "$pm $args" ;;
        *) printf '%s\n' "$args" ;;
      esac
      ;;
    *) printf '%s\n' "$args" ;;
  esac
}

# 自定义命令
# 登记表每行：工作区|类型|脚本目录|名称|完整命令；状态里的服务行由它生成，扫描后重新挂回去。

web_custom_append() {
  local ws=$1 type=$2 rel=$3 tag=$4 args=$5
  mkdir -p "$WEB_HOME"
  printf '%s\n' "$ws$FS$type$FS$rel$FS$tag$FS$args" >>"$WEB_CUSTOM_FILE"
}

web_custom_rewrite() {
  local tmp="$WEB_CUSTOM_FILE.tmp"
  if (($#)); then
    printf '%s\n' "$@" >"$tmp"
  else
    : >"$tmp"
  fi
  mv -f "$tmp" "$WEB_CUSTOM_FILE"
}

web_custom_has() {
  local ws=$1 type=$2 tag=$3 line
  [[ -f "$WEB_CUSTOM_FILE" ]] || return 1
  while IFS= read -r line; do
    [[ "$(web_col "$line" 1)" == "$ws" && "$(web_col "$line" 2)" == "$type" && "$(web_col "$line" 4)" == "$tag" ]] &&
      return 0
  done <"$WEB_CUSTOM_FILE"
  return 1
}

web_custom_set_args() {
  local ws=$1 type=$2 tag=$3 args=$4 line rel keep=()
  [[ -f "$WEB_CUSTOM_FILE" ]] || return 0
  while IFS= read -r line; do
    [[ -n "$line" ]] || continue
    if [[ "$(web_col "$line" 1)" == "$ws" && "$(web_col "$line" 2)" == "$type" && "$(web_col "$line" 4)" == "$tag" ]]; then
      rel=$(web_col "$line" 3)
      keep+=("$ws$FS$type$FS$rel$FS$tag$FS$args")
    else
      keep+=("$line")
    fi
  done <"$WEB_CUSTOM_FILE"
  web_custom_rewrite "${keep[@]+"${keep[@]}"}"
}

web_custom_remove() {
  local ws=$1 type=$2 tag=$3 line keep=()
  [[ -f "$WEB_CUSTOM_FILE" ]] || return 0
  while IFS= read -r line; do
    [[ -n "$line" ]] || continue
    [[ "$(web_col "$line" 1)" == "$ws" && "$(web_col "$line" 2)" == "$type" && "$(web_col "$line" 4)" == "$tag" ]] && continue
    keep+=("$line")
  done <"$WEB_CUSTOM_FILE"
  web_custom_rewrite "${keep[@]+"${keep[@]}"}"
}

web_txn_custom_add() {
  local ws=$1 type=$2 rel=$3 tag=$4 args=$5 root dir id line
  case "$type" in
    dev|build|install) ;;
    *) web_fail "命令类型不对：$type" "$EXIT_USAGE"; return 1 ;;
  esac
  [[ -n "$tag" && -n "$args" ]] || { web_fail '名称与命令都要填' "$EXIT_USAGE"; return 1; }
  [[ "$tag" != *"$FS"* && "$tag" != */* ]] ||
    { web_fail '名称里不能有斜杠或分隔符' "$EXIT_USAGE"; return 1; }
  web_locate "$WS_KIND" "$ws" || { web_fail "没有这个工作区：$ws" "$EXIT_USAGE"; return 1; }
  root=$(web_col "$WEB_ROW" 3)
  rel=${rel:-.}
  if [[ "$rel" == '.' ]]; then dir=$root; else dir="$root/$rel"; fi
  [[ -d "$dir" ]] || { web_fail "脚本目录不存在：$rel" "$EXIT_USAGE"; return 1; }
  id="$ws.$type.$tag"
  web_locate "$SVC_KIND" "$id" && { web_fail "已经有同名命令：$tag" "$EXIT_USAGE"; return 1; }
  line="$SVC_KIND$FS$id$FS$ws$FS$type$FS$dir$FS$rel$FS$args$FS$rel$FS$args$FS"
  STATE_LINES+=("$line")
  web_custom_append "$ws" "$type" "$rel" "$tag" "$args"
  return 0
}

web_custom_add() { web_txn web_txn_custom_add "$@"; }

web_txn_custom_del() {
  local id=$1 row keep=() ws type tag
  web_locate "$SVC_KIND" "$id" || { web_fail "没有这个服务：$id" "$EXIT_USAGE"; return 1; }
  ws=$(web_col "$WEB_ROW" 3)
  type=$(web_col "$WEB_ROW" 4)
  tag=$(web_tag "$WEB_ROW")
  web_custom_has "$ws" "$type" "$tag" || { web_fail '内置命令不能删，只能改' "$EXIT_USAGE"; return 1; }
  for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
    [[ ${row%%"$FS"*} == "$RUN_KIND" && "$(web_col "$row" 2)" == "$id".* ]] || continue
    case "$(web_col "$row" "$RUN_COL_STATUS")" in
      starting|ready) web_fail '命令还在跑，先停掉再删' "$EXIT_USAGE"; return 1 ;;
    esac
  done
  for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
    [[ ${row%%"$FS"*} == "$SVC_KIND" && "$(web_col "$row" 2)" == "$id" ]] && continue
    keep+=("$row")
  done
  STATE_LINES=("${keep[@]+"${keep[@]}"}")
  web_custom_remove "$ws" "$type" "$tag"
  return 0
}

web_custom_del() { web_txn web_txn_custom_del "$@"; }

# 用一个工作区的扫描结果替换旧的服务与脚本行；工作区与运行记录原样保留。
web_scan_apply() {
  local id=$1 file=$2 row line sid rel args pm width type _sid _rel _args
  local -a fresh=() keep=() out=()
  local -A saved=()
  [[ -s "$file" ]] && mapfile -t fresh <"$file"
  for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
    if [[ ${row%%"$FS"*} == "$SVC_KIND" ]] && [[ "$(web_col "$row" 3)" == "$id" ]]; then
      _sid=$(web_col "$row" 2)
      _rel=$(web_col "$row" 6)
      _args=$(web_col "$row" 7)
      saved[$_sid]="$_rel$FS$_args"
    fi
  done
  for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
    case ${row%%"$FS"*} in
      "$SVC_KIND"|"$SCRIPT_KIND") [[ "$(web_col "$row" 3)" == "$id" ]] && continue ;;
    esac
    keep+=("$row")
  done
  for line in "${fresh[@]+"${fresh[@]}"}"; do
    if [[ ${line%%"$FS"*} == "$SVC_KIND" ]]; then
      sid=$(web_col "$line" 2)
      if [[ -n "${saved[$sid]+x}" ]]; then
        web_split "$line"
        width=$STATE_WIDTH
        rel=${saved[$sid]%%"$FS"*}
        args=${saved[$sid]#*"$FS"}
        pm=$(web_col "$line" "$SVC_COL_PM")
        type=$(web_col "$line" 4)
        args=$(web_legacy_args "$type" "$pm" "$args")
        line=$(web_row_set "$width" "$line" "$SVC_COL_REL" "$rel" "$SVC_COL_ARGS" "$args" \
          "$SVC_COL_CMD" "$args")
      fi
    fi
    out+=("$line")
  done

  # 自定义命令不在 package.json 里，扫描后按登记表补回来。
  local croot='' cws ctype crel ctag cargs cid cdir cline
  web_locate "$WS_KIND" "$id" && croot=$(web_col "$WEB_ROW" 3)
  if [[ -n "$croot" && -f "$WEB_CUSTOM_FILE" ]]; then
    local -A taken=()
    for line in "${out[@]+"${out[@]}"}"; do
      [[ ${line%%"$FS"*} == "$SVC_KIND" ]] && taken["$(web_col "$line" 2)"]=1
    done
    while IFS= read -r cline; do
      [[ -n "$cline" ]] || continue
      cws=$(web_col "$cline" 1)
      [[ "$cws" == "$id" ]] || continue
      ctype=$(web_col "$cline" 2)
      crel=$(web_col "$cline" 3)
      ctag=$(web_col "$cline" 4)
      cargs=$(web_col "$cline" 5)
      cid="$id.$ctype.$ctag"
      [[ -n "${taken[$cid]+x}" ]] && continue
      if [[ "$crel" == '.' ]]; then cdir=$croot; else cdir="$croot/$crel"; fi
      out+=("$SVC_KIND$FS$cid$FS$id$FS$ctype$FS$cdir$FS$crel$FS$cargs$FS$crel$FS$cargs$FS")
      taken[$cid]=1
    done <"$WEB_CUSTOM_FILE"
  fi

  STATE_LINES=("${keep[@]+"${keep[@]}"}" "${out[@]+"${out[@]}"}")
}


# 运行记录

web_log_file() {
  printf '%s/%s/%s.log\n' "$WEB_LOG_DIR" "$1" "$2"
}

# 会话里还有没有活着的 node 这一摊：包管理器退出了，它拉起的 dev 子进程还在也算在跑。
web_session_alive() {
  local sid=$1 line rest
  [[ "$sid" =~ ^[0-9]+$ ]] || return 1
  while IFS= read -r line; do
    rest=${line#"${line%%[![:space:]]*}"}
    [[ "${rest%%[[:space:]]*}" == "$sid" ]] || continue
    case "$line" in
      *node*|*pnpm*|*npm*|*yarn*|*vite*|*next*|*nuxt*|*webpack*|*tsx*|*ts-node*|*bun*) return 0 ;;
    esac
  done < <(ps -e -o sid= -o args= 2>/dev/null)
  return 1
}

web_group_alive() {
  local pgid=${1:-}
  [[ "$pgid" =~ ^[0-9]+$ ]] || return 1
  kill -0 -- "-$pgid" 2>/dev/null
}

# 从日志里找服务端口。Vite、Next、Nuxt、webpack 都会打一行带本机地址的 URL。
# 回退按「port 3000」「Listening on 3000」这类写法认；仓库地址与 HMR 的 websocket 端口不算。
web_detect_port() {
  local file=$1 text line
  [[ -f "$file" ]] || return 1
  text=$(tail -n 80 "$file" 2>/dev/null)
  local re_any='https?://(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|\[::\]):([0-9]{2,5})'
  local re_port='([Pp]ort|PORT)[^0-9]{0,12}([0-9]{2,5})'
  while IFS= read -r line; do
    # HMR 与调试端口是另一回事，别把 ws:// 或 inspector 的地址当成页面端口。
    [[ "$line" == *'ws://'* || "$line" == *'ws://localhost'* ]] && continue
    if [[ "$line" =~ $re_any ]]; then
      printf '%s\n' "${BASH_REMATCH[2]}"
      return 0
    fi
  done <<<"$text"
  while IFS= read -r line; do
    [[ "$line" == *'node --inspect'* ]] && continue
    if [[ "$line" =~ $re_port ]]; then
      printf '%s\n' "${BASH_REMATCH[2]}"
      return 0
    fi
  done <<<"$text"
  return 1
}

# 日志里第一条像样的错误，页面直接展示，省得去翻日志。
web_error_text() {
  local file=$1 line
  [[ -f "$file" ]] || return 0
  while IFS= read -r line; do
    case "$line" in
      *ERR_PNPM_*|*ERR!*|*'npm error'*|*'yarn error'*|*'error Command failed'*|*'Error:'*|*'error TS'*)
        line=${line#"${line%%[![:space:]]*}"}
        printf '%s\n' "${line:0:300}"
        return 0
        ;;
    esac
  done <"$file"
  return 0
}

web_exit_code() {
  local code
  code=$(<"$1.code") 2>/dev/null || return 0
  code=${code//[^0-9-]/}
  printf '%s\n' "$code"
}

# 进程没了才算结束；还活着就只做一件事：starting 且日志里出现了端口，就标成 ready。
web_advance() {
  local rid=$1 ws=$2 pid=$3 status=$4 file port code err waited=0
  file=$(web_log_file "$ws" "$rid")
  if web_session_alive "$pid"; then
    if [[ "$status" == 'starting' ]] && port=$(web_detect_port "$file"); then
      web_set "$RUN_COL_PORT" "$port" "$RUN_COL_STATUS" ready
      return 0
    fi
    return 1
  fi

  while ((waited < 20)) && [[ ! -f "$file.code" ]]; do
    sleep 0.1
    waited=$((waited + 1))
  done
  code=$(web_exit_code "$file")
  err=$(web_error_text "$file")
  if [[ -n "$code" ]]; then
    web_set "$RUN_COL_PID" '' "$RUN_COL_CODE" "$code" "$RUN_COL_ERR" "$err"
    if [[ "$code" == '0' ]]; then
      web_set "$RUN_COL_STATUS" exited
    else
      web_set "$RUN_COL_STATUS" failed
    fi
  else
    web_set "$RUN_COL_PID" '' "$RUN_COL_STATUS" stopped
  fi
  return 0
}

# 收拾一遍在跑的记录，页面每隔两秒调一次。
web_poll() {
  local ws=$1 row idx status changed=0
  local -a finished=()
  web_lock || return
  web_state_load
  idx=0
  # 直接读 web_split 切好的 FRAG：一条记录套几个 $(web_col ...) 就等于几次 fork，
  # 历史越长越慢；轮询走的是内建，多了几十条记录也不明显。
  for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
    WEB_AT=$idx
    idx=$((idx + 1))
    [[ ${row%%"$FS"*} == "$RUN_KIND" ]] || continue
    web_split "$row"
    status=${FRAG[RUN_COL_STATUS - 1]}
    case "$status" in
      starting|ready) ;;
      *) finished+=("$WEB_AT") ;;
    esac
    if [[ -n "$ws" ]] && [[ "${FRAG[2]}" != "$ws" ]]; then
      continue
    fi
    case "$status" in
      starting|ready) ;;
      *) continue ;;
    esac
    web_advance "${FRAG[1]}" "${FRAG[2]}" "${FRAG[RUN_COL_PID - 1]}" "$status" && changed=1
  done
  # 已结束的 run 行只留最近这么多条，状态文件不跟着构建次数无限长。
  if (( ${#finished[@]} > RUN_HISTORY_KEEP )); then
    local -A drop=()
    local excess=$(( ${#finished[@]} - RUN_HISTORY_KEEP )) i keep=()
    for ((i = 0; i < excess; i++)); do drop[${finished[i]}]=1; done
    idx=0
    for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
      [[ -n "${drop[$idx]:-}" ]] || keep+=("$row")
      idx=$((idx + 1))
    done
    STATE_LINES=("${keep[@]}")
    changed=1
  fi
  ((changed)) && web_state_save
  web_unlock
}

# 停一个服务：整组发 TERM，给优雅退出留时间，超时再 KILL。进程早就没了就什么都不做。
web_stop_group() {
  local pgid=${1:-} waited=0
  [[ "$pgid" =~ ^[0-9]+$ ]] || return 0
  kill -TERM -- "-$pgid" 2>/dev/null || return 0
  while ((waited < RV_GRACE * 10)); do
    web_group_alive "$pgid" || return 0
    sleep 0.1
    waited=$((waited + 1))
  done
  kill -KILL -- "-$pgid" 2>/dev/null
  return 0
}

# 启动

# 页面改过参数就按页面给的走，否则用服务行里存着的。
web_launch_args() {
  local base=$1 extra=$2
  if [[ -n "$extra" ]]; then
    printf '%s %s\n' "$base" "$extra"
  else
    printf '%s\n' "$base"
  fi
}

# 一条 run 行：run|id|ws|type|tag|dir|rel|display|module|args|cmd|pid|port|status|started|code|err
web_run_line() {
  local svc=$1 id=$2 pid=$3 args=$4 cmd=$5
  local ws type tag dir rel display
  ws=$(web_col "$svc" 3)
  type=$(web_col "$svc" 4)
  tag=$(web_tag "$svc")
  dir=$(web_col "$svc" 5)
  rel=$(web_col "$svc" 6)
  display=$(web_col "$svc" 8)

  local starting_state='starting'
  local now
  now=$(date +%s)
  local out="$RUN_KIND$FS$id$FS$ws$FS$type$FS$tag$FS$dir$FS$rel$FS$display$FS$rel$FS$args$FS$cmd$FS$pid$FS"
  printf '%s\n' "$out$FS$starting_state$FS$now$FS$FS"
}

web_pend_save() {
  local gen
  gen=$(date +%s%N)
  printf '%s\n%s\n' "$1" "$2" >"$WEB_PEND_FILE" || return 1
  printf '%s\n' "$gen"
}

web_pend_load() {
  [[ -s "$WEB_PEND_FILE" ]] || return 1
  { IFS= read -r PEND_RUN && IFS= read -r PEND_LINE; } <"$WEB_PEND_FILE" || rm -f "$WEB_PEND_FILE"
  rm -f "$WEB_PEND_FILE"
  [[ -n "$PEND_LINE" ]]
}

# 启动的第一半：拼参数，把运行号、执行目录、参数、预排好的一行交回 python。
web_reserve() {
  local id=$1 extra=${2:-} svc dir base args pm type runid line gen
  web_lock || return
  web_state_load
  if ! web_locate "$SVC_KIND" "$id"; then
    web_unlock
    printf '%s: 没有这个服务：%s\n' "$SHELL_TOOL" "$id" >&2
    return 1
  fi
  svc=$WEB_ROW
  web_unlock

  type=$(web_col "$svc" 4)
  dir=$(web_col "$svc" "$SVC_COL_DIR")
  base=$(web_col "$svc" "$SVC_COL_ARGS")
  pm=$(web_col "$svc" "$SVC_COL_PM")
  # 升级前的旧参数只有包管理器后面的一截，启动时也补一次，等下次扫描写回状态。
  base=$(web_legacy_args "$type" "$pm" "$base")
  args=$(web_launch_args "$base" "$extra") || return
  runid="$id.$(date +%s%N)"
  line=$(web_run_line "$svc" "$runid" '' "$args" "$args")

  gen=$(web_pend_save "$runid" "$line") || return
  printf '%s\n' "ok$FS$runid$FS$dir$FS$args$FS$line$FS$gen"
  return 0
}

# 启动的第二半：python 起好进程送回会话号，这里把会话号填进预排行再落盘。
web_launched() {
  local sid=$1 gen=$2 line out='' i v
  web_pend_load || { printf '%s: 这次启动已作废\n' "$SHELL_TOOL" >&2; return 1; }
  web_split "$PEND_LINE"
  for ((i = 1; i <= STATE_WIDTH; i++)); do
    v=${FRAG[i - 1]}
    [[ $i == "$RUN_COL_PID" ]] && v=$sid
    ((i > 1)) && out+="$FS"
    out+="$v"
  done
  line=$out
  web_lock || return
  web_state_load
  web_drop "$PEND_RUN"
  STATE_LINES+=("$line")
  web_state_save
  web_unlock
}

web_stop() {
  local id=$1 row pid=''
  web_lock || return
  web_state_load
  for row in "${STATE_LINES[@]+"${STATE_LINES[@]}"}"; do
    [[ -n "$row" ]] || continue
    [[ ${row%%"$FS"*} == "$RUN_KIND" ]] || continue
    [[ "$(web_col "$row" 2)" == "$id" ]] || continue
    case "$(web_col "$row" "$RUN_COL_STATUS")" in
      starting|ready) pid=$(web_col "$row" "$RUN_COL_PID") ;;
      *) continue ;;
    esac
  done
  web_unlock
  [[ -n "$pid" ]] || { web_fail '这个服务没有在跑' "$EXIT_USAGE"; return; }

  web_stop_group "$pid"

  web_lock || return
  web_state_load
  web_locate "$RUN_KIND" "$id" && web_set "$RUN_COL_PID" '' "$RUN_COL_STATUS" stopped
  web_state_save
  web_unlock
}

web_txn_svc_set() {
  local id=$1 args=$2 ws type tag
  web_locate "$SVC_KIND" "$id" || return 1
  ws=$(web_col "$WEB_ROW" 3)
  type=$(web_col "$WEB_ROW" 4)
  tag=$(web_tag "$WEB_ROW")
  web_set "$SVC_COL_ARGS" "$args" "$SVC_COL_CMD" "$args"
  # 自定义命令的真身在登记表里，改完要同步过去，否则下次扫描又变回旧命令。
  if web_custom_has "$ws" "$type" "$tag"; then
    web_custom_set_args "$ws" "$type" "$tag" "$args"
  fi
  return 0
}

web_update() {
  local id=$1 args=$2
  web_txn web_txn_svc_set "$id" "$args"
}

# 引擎：接住 python 递过来的请求流，一条请求一行。
web_engine() {
  local line req op out rc _id _extra
  if ! IFS= read -r line <&0 || [[ "$line" != "hello$FS"* ]]; then
    web_fail '控制通道握手不对，网页服务与引擎版本不一致'
    return
  fi
  while IFS= read -r line <&0; do
    [[ "$line" == "reqfrom$FS"* ]] || continue
    req=${line#*"$FS"}
    op=$(web_col "$req" 1)
    out=''
    rc=0
    case "$op" in
      tick) ;;
      add) web_ws_add "$(web_col "$req" 2)" || rc=$? ;;
      remove) web_ws_remove "$(web_col "$req" 2)" web_drop_ws || rc=$? ;;
      scan) web_ws_scan "$(web_col "$req" 2)" || rc=$? ;;
      reserve)
        _id=$(web_col "$req" 2)
        _extra=$(web_col "$req" 3)
        out=$(web_reserve "$_id" "$_extra") || rc=$?
        ;;
      launched) web_launched "$(web_col "$req" 2)" "$(web_col "$req" 3)" || rc=$? ;;
      stop) web_stop "$(web_col "$req" 2)" || rc=$? ;;
      update) web_update "$(web_col "$req" 2)" "$(web_col "$req" 3)" || rc=$? ;;
      addcmd)
        web_custom_add "$(web_col "$req" 2)" "$(web_col "$req" 3)" "$(web_col "$req" 4)" \
          "$(web_col "$req" 5)" "$(web_col "$req" 6)" || rc=$?
        ;;
      delcmd) web_custom_del "$(web_col "$req" 2)" || rc=$? ;;
      *) web_fail "网页请求不认识：$op" "$EXIT_USAGE" || rc=$? ;;
    esac
    # 只有心跳要收拾在跑的记录；别的请求顺带跑一遍等于每条都多花二十毫秒。
    [[ "$op" == tick ]] && web_poll ''
    if ((rc)); then
      printf 'fail\n'
      continue
    fi
    printf 'ok\n'
    [[ "$out" == "ok$FS"* ]] && printf '%s\n' "${out#ok$FS}"
  done
  return 0
}

# 服务 id 形如 <工作区>.<类型>.<标签>；标签里可能还有点和斜杠，所以标签取第三段起。
web_tag() {
  local id
  id=$(web_col "$1" 2)
  printf '%s\n' "${id#*.*.}"
}

main() {
  local root
  if [[ "${1:-}" == '--detect' ]]; then
    root=$(find_workspace_root "${2:-}") || die "${2:-} 及其上级都没有 package.json，不是 Node 项目" 4
    printf '%s\n' "$root"
    exit 0
  fi
  case "${1:-}" in
    --engine) web_engine ;;
    -h|--help)
      printf '用法: engine.sh --engine | --detect <目录>\n\nidex 的 Node 引擎，由服务端以 --engine 常驻启动，通过管道收发请求；--detect 只读探测工作区根。\n'
      ;;
    *)
      printf 'idex: 未知参数：%s；见 engine.sh --help\n' "${1:-}" >&2
      return "$EXIT_USAGE"
      ;;
  esac
}

# 被测试或别的脚本 source 时只加载函数；直接执行本文件才进入引擎循环。
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
