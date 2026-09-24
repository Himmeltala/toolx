# @Author: Himmeltala
# @Date: 2026-12-05 02:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 02:00:00
# @FilePath: \lib\exts\idex\typescript-ext\backend\index.py
# @Description: JS / TS 语言服务器的后端定义。


SERVERS = {
    'typescript': {
        'title': 'JS / TS',
        'language': 'typescript',
        'command': ('typescript-language-server', '--stdio'),
        'hint': 'npm i -g typescript typescript-language-server',
        'suffixes': ('.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'),
        'capabilities': {'completion': True, 'formatting': True}
    },
}


def activate(context):
    context["log"]("typescript 语言服务器已注册")


extension = {
    "id": "typescript",
    "apiVersion": 3,
    "contributes": {"lsp.servers": SERVERS},
    "activate": activate,
}
