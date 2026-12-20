# @Author: Himmeltala
# @Date: 2026-12-20 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-20 00:00:00
# @FilePath: \lib\exts\idex\workspace-watch-ext\backend\index.py
# @Description: 工作副本巡检后端：按忽略规则检查全部 Git 与 SVN 工作副本的待提交改动。

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from gitignore_rules import IgnoreRules
from workspace_checks import check_workspaces


def check(handler, method, query, body):
    raw = ""
    if isinstance(query, dict):
        raw = (query.get("ignore") or [""])[0]
    rules = IgnoreRules(raw)
    store = getattr(handler, "store", None)
    workspaces = store.workspaces() if store is not None and hasattr(store, "workspaces") else []
    return check_workspaces(workspaces, rules)


extension = {
    "id": "workspace-watch",
    "apiVersion": 3,
    "contributes": {
        "routes.read": {
            "workspace-watch/check": check,
        }
    },
}
