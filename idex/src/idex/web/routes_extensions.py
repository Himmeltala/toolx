# @Author: Himmeltala
# @Date: 2026-12-12 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \idex\src\idex\web\routes_extensions.py
# @Description: 扩展的启用状态与设置接口：改完让 LSP 管理器把不用的语言服务器收掉。

from extension_host import EXTENSION_HOST


def set_enabled(handler, body):
    """整体替换启用列表；不是列表就按空处理，等于全部停用。"""
    handler._check_write()
    ids = body.get("ids") if isinstance(body, dict) else None
    result = EXTENSION_HOST.set_enabled(ids if isinstance(ids, list) else None)
    if handler.lsp is not None:
        handler.lsp.prune_servers()
    return result


def set_settings(handler, body):
    """按扩展 id 存设置；传空对象等于清空。"""
    handler._check_write()
    settings = body.get("settings") if isinstance(body, dict) else None
    result = EXTENSION_HOST.set_extension_settings(settings if isinstance(settings, dict) else {})
    if handler.lsp is not None:
        handler.lsp.prune_servers()
    return result
