# @Author: Himmeltala
# @Date: 2026-12-05 02:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 02:00:00
# @FilePath: \lib\exts\idex\python-ext\backend\index.py
# @Description: Python 语言服务器的后端定义。


SERVERS = {
    'python': {
        'title': 'Python',
        'language': 'python',
        'command': ('pyright-langserver', '--stdio'),
        'hint': 'npm i -g pyright',
        'suffixes': ('.py', '.pyi'),
        'capabilities': {'completion': True, 'formatting': False}
    },
}


def activate(context):
    context["log"]("python 语言服务器已注册")


extension = {
    "id": "python",
    "apiVersion": 3,
    "contributes": {"lsp.servers": SERVERS},
    "activate": activate,
}
