#!/usr/bin/env bash

# @Author: Himmeltala
# @Date: 2026-10-29 09:25:17
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \gradlex\lib\gradlex-core.sh
# @Description: 

# gradlex 加载器：按顺序 source gradlex/ 下的模块与 commands 下的命令，cli 放最后，加命令不必改本文件。
# 直接执行本文件等价于 gradlex 命令，便于调试。

set -uo pipefail

# 不用 $(dirname ...) 以免派生进程：带斜杠取最后一段之前，不带斜杠取当前目录。
gradlex_dir=${BASH_SOURCE[0]%/*}
[[ "$gradlex_dir" == "${BASH_SOURCE[0]}" ]] && gradlex_dir='.'
readonly gradlex_dir

# shellcheck source=../../lib/shell-shared/commons/tui-path.sh
if ! source "$gradlex_dir"/../../lib/shell-shared/commons/tui-path.sh; then
  printf 'gradlex: 加载 bash-tui 失败，检查 BASH_TUI_DIR、同级检出或安装目录 vendor\n' >&2
  exit 1
fi

# 共享层：base 约定先设 SHELL_TOOL，再加载记录界面、命令注册表与机器接口。
SHELL_TOOL=gradlex
# shellcheck source=../../lib/shell-shared/commons/base.sh
source "$gradlex_dir"/../../lib/shell-shared/commons/base.sh
# shellcheck source=../../lib/shell-shared/services/ui-records.sh
source "$gradlex_dir"/../../lib/shell-shared/services/ui-records.sh
# shellcheck source=../../lib/shell-shared/services/command-table.sh
source "$gradlex_dir"/../../lib/shell-shared/services/command-table.sh
# shellcheck source=../../lib/shell-shared/services/machine.sh
source "$gradlex_dir"/../../lib/shell-shared/services/machine.sh

for gradlex_module in \
  "$gradlex_dir"/gradlex/scan.sh \
  "$gradlex_dir"/gradlex/exec.sh \
  "$gradlex_dir"/gradlex/machine.sh
do
  source "$gradlex_module"
done

for gradlex_command in "$gradlex_dir"/gradlex/commands/*.sh; do
  [[ -f "$gradlex_command" ]] || continue
  source "$gradlex_command"
done

source "$gradlex_dir"/gradlex/cli.sh
unset gradlex_module gradlex_command

# 被入口 source 进来时只加载函数与注册表；直接执行本文件会运行主流程。
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
