#!/usr/bin/env bash
# @Author: Himmeltala
# @Date: 2026-12-05 03:10:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 03:10:00
# @FilePath: \install\tests\run.sh
# @Description: 安装脚本的回归：契约一致性与共享片段的行为。

set -uo pipefail
here=$(cd "${BASH_SOURCE[0]%/*}" && pwd)
python3 -I "$here/test_contract.py"
